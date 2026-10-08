import "server-only";

import { createHmac } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/database/db";
import { analyticsDailyAggregates, analyticsDailyIdentities, cities, marketplaceContent, menuItems, restaurants } from "@/database/schema";
import { analyticsClientEventSchema, normalizeSearchQuery, type AnalyticsClientEvent } from "@/lib/analytics/events";
import { discoveryTagsFromSearch } from "@/lib/discovery/taxonomy";

const MAX_BATCH_EVENTS = 20;
const RAW_QUERY_RETENTION_DAYS = 30;

function dayInKarachi(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

export function hashAnalyticsIdentity(value: string): string {
  const secret = process.env.ANALYTICS_HASH_SECRET ?? process.env.JWT_SECRET;
  if (!secret || secret.length < 32) throw new Error("Analytics requires ANALYTICS_HASH_SECRET or a 32-character JWT_SECRET.");
  return createHmac("sha256", secret).update(`eats-analytics:v1:${value}`).digest("hex");
}

function getDeviceClass(userAgent: string): "mobile" | "desktop" | "tablet" | "other" {
  if (/bot|crawler|spider|headless|monitoring|uptime/i.test(userAgent)) return "other";
  if (/ipad|tablet|kindle|silk/i.test(userAgent)) return "tablet";
  if (/mobile|iphone|ipod|android/i.test(userAgent)) return "mobile";
  if (/windows|macintosh|linux|cros/i.test(userAgent)) return "desktop";
  return "other";
}

function metadataFor(event: AnalyticsClientEvent): Record<string, string | number | boolean> {
  const utm = Object.fromEntries([["utmSource", event.utmSource], ["utmMedium", event.utmMedium], ["utmCampaign", event.utmCampaign]].filter((entry): entry is [string, string] => typeof entry[1] === "string"));
  switch (event.type) {
    case "search_performed": {
      return { ...utm, resultCount: event.resultCount };
    }
    case "checkout_started": return event.orderType ? { ...utm, orderType: event.orderType } : utm;
    case "social_clicked": return { ...utm, network: event.network };
    case "engagement_summary": return { ...utm, engagedSeconds: Math.min(event.engagedSeconds, 1800) };
    default: return utm;
  }
}

export function isAnalyticsBot(userAgent: string, headers: Headers): boolean {
  return /bot|crawler|spider|headless|preview|monitoring|uptime|lighthouse/i.test(userAgent)
    || headers.has("next-router-prefetch")
    || /prefetch/i.test(headers.get("purpose") ?? "")
    || /prefetch/i.test(headers.get("sec-purpose") ?? "");
}

export async function ingestAnalyticsBatch(input: unknown, userAgent: string) {
  const parsedBatch = z.object({ events: z.array(analyticsClientEventSchema).min(1).max(MAX_BATCH_EVENTS) }).safeParse(input);
  if (!parsedBatch.success) return { accepted: 0, rejected: "invalid_batch" as const };
  const events = parsedBatch.data.events;
  // A client flush represents one browser visitor and one browsing session.
  // Reject mixed identities so a single public request cannot multiply durable
  // daily identity rows by supplying a different UUID on every event.
  if (new Set(events.map((event) => event.visitorId)).size !== 1 || new Set(events.map((event) => event.sessionId)).size !== 1) {
    return { accepted: 0, rejected: "mixed_batch_identity" as const };
  }
  const deviceClass = getDeviceClass(userAgent);
  if (deviceClass === "other" && /bot|crawler|spider|headless/i.test(userAgent)) return { accepted: 0, rejected: "automated_client" as const };

  const citySlugs = [...new Set(events.map((event) => event.citySlug))];
  const restaurantIds = [...new Set(events.flatMap((event) => "restaurantId" in event && event.restaurantId ? [event.restaurantId] : []))];
  const itemIds = [...new Set(events.flatMap((event) => "itemId" in event ? [event.itemId] : []))];
  const campaignIds = [...new Set(events.flatMap((event) => event.campaignId ? [event.campaignId] : []))];
  const [validCities, validRestaurants, validItems, validCampaigns] = await Promise.all([
    db.select({ slug: cities.slug }).from(cities).where(and(inArray(cities.slug, citySlugs), eq(cities.isActive, true))),
    restaurantIds.length ? db.select({ id: restaurants.id, citySlug: restaurants.citySlug }).from(restaurants).where(and(inArray(restaurants.id, restaurantIds), eq(restaurants.isActive, true))) : Promise.resolve([]),
    itemIds.length ? db.select({ id: menuItems.id, restaurantId: menuItems.restaurantId }).from(menuItems).where(and(inArray(menuItems.id, itemIds), eq(menuItems.isAvailable, true), eq(menuItems.isArchived, false))) : Promise.resolve([]),
    campaignIds.length ? db.select({ id: marketplaceContent.id, citySlug: marketplaceContent.citySlug }).from(marketplaceContent).where(and(inArray(marketplaceContent.id, campaignIds), eq(marketplaceContent.status, "published"))) : Promise.resolve([]),
  ]);
  const citySet = new Set(validCities.map((row) => row.slug));
  const restaurantCity = new Map(validRestaurants.map((row) => [row.id, row.citySlug]));
  const itemRestaurant = new Map(validItems.map((row) => [row.id, row.restaurantId]));
  const campaignsById = new Map(validCampaigns.map((row) => [row.id, row.citySlug]));
  const seenEventIds = new Set<string>();
  const validEvents = events.filter((event) => {
    if (seenEventIds.has(event.eventId)) return false;
    seenEventIds.add(event.eventId);
    if (!citySet.has(event.citySlug)) return false;
    if ("restaurantId" in event && event.restaurantId && restaurantCity.get(event.restaurantId) !== event.citySlug) return false;
    if ("itemId" in event && itemRestaurant.get(event.itemId) !== event.restaurantId) return false;
    if (event.campaignId && !(campaignsById.get(event.campaignId) === null || campaignsById.get(event.campaignId) === event.citySlug)) return false;
    return true;
  });
  if (!validEvents.length) return { accepted: 0, rejected: "unavailable_context" as const };

  const occurredAt = new Date();
  await db.transaction(async (tx) => {
    const aggregateGroups = new Map<string, typeof analyticsDailyAggregates.$inferInsert>();
    const identityGroups = new Map<string, typeof analyticsDailyIdentities.$inferInsert>();
    const day = dayInKarachi(occurredAt);
    for (const event of validEvents) {
      const metadata = metadataFor(event);
      const restaurantId = "restaurantId" in event ? event.restaurantId ?? "" : "";
      const itemId = "itemId" in event ? event.itemId : "";
      const campaignId = event.campaignId ?? "";
      const normalizedQuery = event.type === "search_performed" ? normalizeSearchQuery(event.query) : null;
      const searchTerm = normalizedQuery
        ? discoveryTagsFromSearch(normalizedQuery).sort().reduce((value, tag) => {
            const next = value ? `${value},${tag}` : tag;
            return next.length <= 80 ? next : value;
          }, "")
        : "";
      const key = [day, event.citySlug, restaurantId, itemId, campaignId, searchTerm, event.type, event.source, deviceClass].join("|");
      const existing = aggregateGroups.get(key);
      const engagedSeconds = event.type === "engagement_summary" && typeof metadata.engagedSeconds === "number" ? metadata.engagedSeconds : 0;
      const zeroResultCount = event.type === "search_performed" && metadata.resultCount === 0 ? 1 : 0;
      if (existing) {
        existing.eventCount = (existing.eventCount ?? 0) + 1;
        existing.zeroResultCount = (existing.zeroResultCount ?? 0) + zeroResultCount;
        existing.engagedSeconds = (existing.engagedSeconds ?? 0) + engagedSeconds;
      } else {
        aggregateGroups.set(key, { day, citySlug: event.citySlug, restaurantId, itemId, campaignId, searchTerm, type: event.type, source: event.source, deviceClass, eventCount: 1, zeroResultCount, engagedSeconds });
      }

      const visitorHash = hashAnalyticsIdentity(event.visitorId);
      const sessionHash = hashAnalyticsIdentity(event.sessionId);
      const scopes = [
        { citySlug: "", restaurantId: "" },
        { citySlug: event.citySlug, restaurantId: "" },
        ...(restaurantId ? [{ citySlug: event.citySlug, restaurantId }] : []),
      ];
      for (const scope of scopes) {
        for (const [identityType, identityHash] of [["visitor", visitorHash], ["session", sessionHash]] as const) {
          const identity = { day, ...scope, identityType, source: event.source, identityHash };
          identityGroups.set([day, scope.citySlug, scope.restaurantId, identityType, event.source, identityHash].join("|"), identity);
        }
      }
    }
    if (aggregateGroups.size) await tx.insert(analyticsDailyAggregates).values([...aggregateGroups.values()]).onConflictDoUpdate({
        target: [analyticsDailyAggregates.day, analyticsDailyAggregates.citySlug, analyticsDailyAggregates.restaurantId, analyticsDailyAggregates.itemId, analyticsDailyAggregates.campaignId, analyticsDailyAggregates.searchTerm, analyticsDailyAggregates.type, analyticsDailyAggregates.source, analyticsDailyAggregates.deviceClass],
        set: {
          eventCount: sql`${analyticsDailyAggregates.eventCount} + excluded.event_count`,
          zeroResultCount: sql`${analyticsDailyAggregates.zeroResultCount} + excluded.zero_result_count`,
          engagedSeconds: sql`${analyticsDailyAggregates.engagedSeconds} + excluded.engaged_seconds`,
        },
      });
    if (identityGroups.size) await tx.insert(analyticsDailyIdentities).values([...identityGroups.values()]).onConflictDoNothing();
  });
  return { accepted: validEvents.length, rejected: validEvents.length === events.length ? null : "invalid_context" as const };
}

export const analyticsRetention = { rawEventDays: 90, rawSearchDays: RAW_QUERY_RETENTION_DAYS, identityDays: 400, aggregateDays: 400 } as const;

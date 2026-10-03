import "server-only";

import { createHmac } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/database/db";
import { analyticsDailyAggregates, analyticsDailyIdentities, analyticsEvents, analyticsVisitors, cities, marketplaceContent, menuItems, restaurants } from "@/database/schema";
import { analyticsClientEventSchema, normalizeSearchQuery, type AnalyticsClientEvent } from "@/lib/analytics/events";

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
      const query = normalizeSearchQuery(event.query);
      return query ? { ...utm, query, resultCount: event.resultCount } : utm;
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
  const validEvents = events.filter((event) => {
    if (!citySet.has(event.citySlug)) return false;
    if ("restaurantId" in event && event.restaurantId && restaurantCity.get(event.restaurantId) !== event.citySlug) return false;
    if ("itemId" in event && itemRestaurant.get(event.itemId) !== event.restaurantId) return false;
    if (event.campaignId && !(campaignsById.get(event.campaignId) === null || campaignsById.get(event.campaignId) === event.citySlug)) return false;
    return true;
  });
  if (!validEvents.length) return { accepted: 0, rejected: "unavailable_context" as const };

  const occurredAt = new Date();
  const rows = validEvents.map((event) => {
    const metadata = metadataFor(event);
    return {
      eventId: event.eventId,
      type: event.type,
      occurredAt,
      visitorHash: hashAnalyticsIdentity(event.visitorId),
      sessionHash: hashAnalyticsIdentity(event.sessionId),
      citySlug: event.citySlug,
      restaurantId: "restaurantId" in event ? event.restaurantId ?? null : null,
      itemId: "itemId" in event ? event.itemId : null,
      campaignId: event.campaignId ?? null,
      source: event.source,
      deviceClass,
      metadata,
      isDevelopment: false,
    };
  });

  await db.transaction(async (tx) => {
    const inserted = await tx.insert(analyticsEvents).values(rows).onConflictDoNothing().returning();
    if (!inserted.length) return;
    const aggregateGroups = new Map<string, typeof analyticsDailyAggregates.$inferInsert>();
    for (const row of inserted) {
      const searchTerm = row.type === "search_performed" && typeof row.metadata.query === "string" ? row.metadata.query : "";
      const key = [dayInKarachi(row.occurredAt), row.citySlug, row.restaurantId ?? "", row.itemId ?? "", row.campaignId ?? "", searchTerm, row.type, row.source, row.deviceClass].join("|");
      const existing = aggregateGroups.get(key);
      const engagedSeconds = row.type === "engagement_summary" && typeof row.metadata.engagedSeconds === "number" ? row.metadata.engagedSeconds : 0;
      const zeroResultCount = row.type === "search_performed" && row.metadata.resultCount === 0 ? 1 : 0;
      if (existing) {
        existing.eventCount = (existing.eventCount ?? 0) + 1;
        existing.zeroResultCount = (existing.zeroResultCount ?? 0) + zeroResultCount;
        existing.engagedSeconds = (existing.engagedSeconds ?? 0) + engagedSeconds;
      } else {
        aggregateGroups.set(key, { day: dayInKarachi(row.occurredAt), citySlug: row.citySlug, restaurantId: row.restaurantId ?? "", itemId: row.itemId ?? "", campaignId: row.campaignId ?? "", searchTerm, type: row.type, source: row.source, deviceClass: row.deviceClass, eventCount: 1, zeroResultCount, engagedSeconds });
      }
    }
    await tx.insert(analyticsDailyAggregates).values([...aggregateGroups.values()]).onConflictDoUpdate({
      target: [analyticsDailyAggregates.day, analyticsDailyAggregates.citySlug, analyticsDailyAggregates.restaurantId, analyticsDailyAggregates.itemId, analyticsDailyAggregates.campaignId, analyticsDailyAggregates.searchTerm, analyticsDailyAggregates.type, analyticsDailyAggregates.source, analyticsDailyAggregates.deviceClass],
      set: {
        eventCount: sql`${analyticsDailyAggregates.eventCount} + excluded.event_count`,
        zeroResultCount: sql`${analyticsDailyAggregates.zeroResultCount} + excluded.zero_result_count`,
        engagedSeconds: sql`${analyticsDailyAggregates.engagedSeconds} + excluded.engaged_seconds`,
      },
    });
    const day = dayInKarachi(occurredAt);
    const identities = inserted.flatMap((row) => {
      const scopes = [
        { citySlug: "", restaurantId: "" },
        { citySlug: row.citySlug, restaurantId: "" },
        ...(row.restaurantId ? [{ citySlug: row.citySlug, restaurantId: row.restaurantId }] : []),
      ];
      return scopes.flatMap((scope) => [
        ...(row.visitorHash ? [{ day, ...scope, identityType: "visitor", source: row.source, identityHash: row.visitorHash }] : []),
        ...(row.sessionHash ? [{ day, ...scope, identityType: "session", source: row.source, identityHash: row.sessionHash }] : []),
      ]);
    });
    if (identities.length) await tx.insert(analyticsDailyIdentities).values(identities).onConflictDoNothing();
    const visitorRows = [...new Map(inserted.filter((row) => row.visitorHash).map((row) => [row.visitorHash!, { visitorHash: row.visitorHash!, firstSeenAt: row.occurredAt, lastSeenAt: row.occurredAt }])).values()];
    if (visitorRows.length) await tx.insert(analyticsVisitors).values(visitorRows).onConflictDoUpdate({
      target: analyticsVisitors.visitorHash,
      set: { firstSeenAt: sql`least(${analyticsVisitors.firstSeenAt}, excluded.first_seen_at)`, lastSeenAt: sql`greatest(${analyticsVisitors.lastSeenAt}, excluded.last_seen_at)` },
    });
    await tx.update(analyticsEvents).set({ aggregatedAt: occurredAt }).where(inArray(analyticsEvents.eventId, inserted.map((row) => row.eventId)));
  });
  return { accepted: validEvents.length, rejected: validEvents.length === events.length ? null : "invalid_context" as const };
}

export const analyticsRetention = { rawEventDays: 90, rawSearchDays: RAW_QUERY_RETENTION_DAYS, identityDays: 400, aggregateDays: 400 } as const;

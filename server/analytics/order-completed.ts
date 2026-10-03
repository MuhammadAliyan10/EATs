import "server-only";

import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/database/db";
import { analyticsDailyAggregates, analyticsDailyIdentities, analyticsEvents, analyticsVisitors, marketplaceContent } from "@/database/schema";
import { hashAnalyticsIdentity } from "@/server/analytics/ingest";
import type { AnalyticsClientEvent } from "@/lib/analytics/events";

function businessDay(date: Date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

export async function recordAuthoritativeOrderAnalytics(input: {
  orderId: string; restaurantId: string; citySlug: string; visitorId: string; sessionId: string; source: AnalyticsClientEvent["source"]; campaignId?: string; occurredAt: Date;
}) {
  const visitorHash = hashAnalyticsIdentity(input.visitorId);
  const sessionHash = hashAnalyticsIdentity(input.sessionId);
  const day = businessDay(input.occurredAt);
  const eventId = randomUUID();
  const [campaign] = input.campaignId ? await db.select({ id: marketplaceContent.id }).from(marketplaceContent).where(and(eq(marketplaceContent.id, input.campaignId), eq(marketplaceContent.status, "published"), sql`(${marketplaceContent.citySlug} = ${input.citySlug} or ${marketplaceContent.citySlug} is null)`, sql`(${marketplaceContent.startsAt} is null or ${marketplaceContent.startsAt} <= ${input.occurredAt})`, sql`(${marketplaceContent.endsAt} is null or ${marketplaceContent.endsAt} > ${input.occurredAt})`)).limit(1) : [];
  await db.transaction(async (tx) => {
    const inserted = await tx.insert(analyticsEvents).values({
      eventId, type: "order_completed", occurredAt: input.occurredAt, visitorHash, sessionHash,
      citySlug: input.citySlug, restaurantId: input.restaurantId, orderId: input.orderId, campaignId: campaign?.id ?? null,
      source: input.source, deviceClass: "other", metadata: {}, isDevelopment: false,
    }).onConflictDoNothing().returning({ eventId: analyticsEvents.eventId });
    if (!inserted.length) return;
    await tx.insert(analyticsDailyAggregates).values({ day, citySlug: input.citySlug, restaurantId: input.restaurantId, itemId: "", campaignId: campaign?.id ?? "", searchTerm: "", type: "order_completed", source: input.source, deviceClass: "other", eventCount: 1, engagedSeconds: 0 }).onConflictDoUpdate({
      target: [analyticsDailyAggregates.day, analyticsDailyAggregates.citySlug, analyticsDailyAggregates.restaurantId, analyticsDailyAggregates.itemId, analyticsDailyAggregates.campaignId, analyticsDailyAggregates.searchTerm, analyticsDailyAggregates.type, analyticsDailyAggregates.source, analyticsDailyAggregates.deviceClass],
      set: { eventCount: sql`${analyticsDailyAggregates.eventCount} + 1` },
    });
    const scopes = [{ citySlug: "", restaurantId: "" }, { citySlug: input.citySlug, restaurantId: "" }, { citySlug: input.citySlug, restaurantId: input.restaurantId }];
    await tx.insert(analyticsDailyIdentities).values(scopes.flatMap((scope) => [
      { day, ...scope, identityType: "visitor", source: input.source, identityHash: visitorHash },
      { day, ...scope, identityType: "session", source: input.source, identityHash: sessionHash },
    ])).onConflictDoNothing();
    await tx.insert(analyticsVisitors).values({ visitorHash, firstSeenAt: input.occurredAt, lastSeenAt: input.occurredAt }).onConflictDoUpdate({
      target: analyticsVisitors.visitorHash,
      set: { lastSeenAt: sql`greatest(${analyticsVisitors.lastSeenAt}, excluded.last_seen_at)` },
    });
    await tx.update(analyticsEvents).set({ aggregatedAt: input.occurredAt }).where(eq(analyticsEvents.eventId, eventId));
  });
}

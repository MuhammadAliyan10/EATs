import "server-only";

import { and, eq, lt } from "drizzle-orm";
import { db } from "@/database/db";
import { analyticsDailyAggregates, analyticsDailyIdentities, analyticsEvents, analyticsVisitors } from "@/database/schema";

export async function purgeExpiredAnalytics(now = new Date()) {
  const dayOffset = (days: number) => {
    const date = new Date(now);
    date.setUTCDate(date.getUTCDate() - days);
    return date.toISOString().slice(0, 10);
  };
  const rawCutoff = new Date(now); rawCutoff.setUTCDate(rawCutoff.getUTCDate() - 90);
  const searchCutoff = new Date(now); searchCutoff.setUTCDate(searchCutoff.getUTCDate() - 30);
  const visitorCutoff = new Date(now); visitorCutoff.setUTCDate(visitorCutoff.getUTCDate() - 400);
  const [queries, raw, identities, aggregates, visitors] = await db.transaction(async (tx) => Promise.all([
    tx.delete(analyticsEvents).where(and(eq(analyticsEvents.type, "search_performed"), lt(analyticsEvents.occurredAt, searchCutoff))).returning({ id: analyticsEvents.eventId }),
    tx.delete(analyticsEvents).where(lt(analyticsEvents.occurredAt, rawCutoff)).returning({ id: analyticsEvents.eventId }),
    tx.delete(analyticsDailyIdentities).where(lt(analyticsDailyIdentities.day, dayOffset(400))).returning({ id: analyticsDailyIdentities.id }),
    tx.delete(analyticsDailyAggregates).where(lt(analyticsDailyAggregates.day, dayOffset(400))).returning({ day: analyticsDailyAggregates.day }),
    tx.delete(analyticsVisitors).where(lt(analyticsVisitors.lastSeenAt, visitorCutoff)).returning({ visitorHash: analyticsVisitors.visitorHash }),
  ]));
  // Search query aggregates are deleted with their text after 30 days.
  const oldSearchRows = await db.delete(analyticsDailyAggregates).where(and(eq(analyticsDailyAggregates.type, "search_performed"), lt(analyticsDailyAggregates.day, dayOffset(30)))).returning({ day: analyticsDailyAggregates.day });
  return { rawSearchRows: queries.length, rawEventRows: raw.length, identityRows: identities.length, aggregateRows: aggregates.length, visitorRows: visitors.length, searchAggregateRows: oldSearchRows.length };
}

import "server-only";

import { and, eq, lt, sql, type SQL } from "drizzle-orm";
import { db } from "@/database/db";
import {
  analyticsDailyAggregates,
  analyticsDailyIdentities,
  analyticsEvents,
  analyticsVisitors,
  customerAccountMerges,
  customerOtpChallenges,
  customerPreferenceSignals,
} from "@/database/schema";

const DELETE_BATCH_SIZE = 500;
const MAX_BATCHES_PER_TABLE = 10;

// Identifiers are static code-owned SQL fragments; predicates and limits remain bound parameters.
const retentionTables = {
  analyticsEvents: sql.raw('"analytics_events"'),
  analyticsDailyIdentities: sql.raw('"analytics_daily_identities"'),
  analyticsDailyAggregates: sql.raw('"analytics_daily_aggregates"'),
  analyticsVisitors: sql.raw('"analytics_visitors"'),
  customerOtpChallenges: sql.raw('"customer_otp_challenges"'),
  customerAccountMerges: sql.raw('"customer_account_merges"'),
  customerPreferenceSignals: sql.raw('"customer_preference_signals"'),
} as const;

async function deleteExpiredInBatches(table: (typeof retentionTables)[keyof typeof retentionTables], predicate: SQL): Promise<number> {
  let deleted = 0;
  for (let batch = 0; batch < MAX_BATCHES_PER_TABLE; batch += 1) {
    const result = await db.execute(sql`
      WITH doomed AS (
        SELECT ctid FROM ${table}
        WHERE ${predicate}
        LIMIT ${DELETE_BATCH_SIZE}
      )
      DELETE FROM ${table} AS target
      USING doomed
      WHERE target.ctid = doomed.ctid
      RETURNING 1
    `);
    const count = result.rows.length;
    deleted += count;
    if (count < DELETE_BATCH_SIZE) break;
  }
  return deleted;
}

export async function purgeExpiredAnalytics(now = new Date()) {
  const dayOffset = (days: number) => {
    const date = new Date(now);
    date.setUTCDate(date.getUTCDate() - days);
    return date.toISOString().slice(0, 10);
  };
  const timestampOffset = (days: number) => {
    const date = new Date(now);
    date.setUTCDate(date.getUTCDate() - days);
    return date;
  };
  const rawCutoff = timestampOffset(90);
  const searchCutoff = timestampOffset(30);
  const visitorCutoff = timestampOffset(400);
  const anonymousMergeCutoff = timestampOffset(400);
  const otpCutoff = timestampOffset(7);
  const preferenceCutoff = timestampOffset(365);
  // Delete overlapping search/raw ranges serially so two cleanup workers do not
  // contend for the same event tuples in separate concurrent statements.
  const queries = await deleteExpiredInBatches(retentionTables.analyticsEvents, and(eq(analyticsEvents.type, "search_performed"), lt(analyticsEvents.occurredAt, searchCutoff))!);
  const raw = await deleteExpiredInBatches(retentionTables.analyticsEvents, lt(analyticsEvents.occurredAt, rawCutoff));
  const oldSearchRows = await deleteExpiredInBatches(retentionTables.analyticsDailyAggregates, and(eq(analyticsDailyAggregates.type, "search_performed"), lt(analyticsDailyAggregates.day, dayOffset(30)))!);
  const [identities, aggregates, visitors, otpChallenges, anonymousMerges, preferenceSignals] = await Promise.all([
    deleteExpiredInBatches(retentionTables.analyticsDailyIdentities, lt(analyticsDailyIdentities.day, dayOffset(400))),
    deleteExpiredInBatches(retentionTables.analyticsDailyAggregates, lt(analyticsDailyAggregates.day, dayOffset(400))),
    deleteExpiredInBatches(retentionTables.analyticsVisitors, lt(analyticsVisitors.lastSeenAt, visitorCutoff)),
    deleteExpiredInBatches(retentionTables.customerOtpChallenges, lt(customerOtpChallenges.createdAt, otpCutoff)),
    deleteExpiredInBatches(retentionTables.customerAccountMerges, lt(customerAccountMerges.mergedAt, anonymousMergeCutoff)),
    deleteExpiredInBatches(retentionTables.customerPreferenceSignals, lt(customerPreferenceSignals.lastSignalAt, preferenceCutoff)),
  ]);
  return {
    rawSearchRows: queries,
    rawEventRows: raw,
    identityRows: identities,
    aggregateRows: aggregates,
    visitorRows: visitors,
    searchAggregateRows: oldSearchRows,
    otpChallenges,
    anonymousMergeKeys: anonymousMerges,
    expiredPreferenceSignals: preferenceSignals,
    batchSize: DELETE_BATCH_SIZE,
    maxBatchesPerTable: MAX_BATCHES_PER_TABLE,
  };
}

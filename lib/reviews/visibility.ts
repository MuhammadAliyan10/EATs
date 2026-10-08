import { sql, type SQLWrapper } from "drizzle-orm";
import { db } from "@/database/db";

const readinessTtlMs = 30_000;
let readinessCache: { ready: boolean; expiresAt: number } | null = null;
let readinessCheck: Promise<boolean> | null = null;

/**
 * Moderation ships on its own migration chain. Until that migration is applied,
 * no review can have a moderation state, so public reads remain usable without
 * referencing the missing table. Cache the catalog probe briefly per process.
 */
async function moderationStorageReady(): Promise<boolean> {
  if (readinessCache && readinessCache.expiresAt > Date.now()) return readinessCache.ready;
  if (readinessCheck) return readinessCheck;
  readinessCheck = (async () => {
    try {
      const result = await db.execute(sql`SELECT to_regclass('public.review_moderation_states') IS NOT NULL AS available`);
      const available = Boolean((result.rows[0] as { available?: boolean } | undefined)?.available);
      readinessCache = { ready: available, expiresAt: Date.now() + readinessTtlMs };
      return available;
    } catch {
      // The actual consumer query will surface a database outage. This probe
      // itself should never be the reason a storefront fails to render.
      readinessCache = { ready: false, expiresAt: Date.now() + 5_000 };
      return false;
    } finally {
      readinessCheck = null;
    }
  })();
  return readinessCheck;
}

/** A hidden verified review stays in the audit trail but never affects public surfaces. */
export async function isPubliclyVisibleReview(reviewId: SQLWrapper) {
  if (!await moderationStorageReady()) return sql`true`;
  return sql`NOT EXISTS (
    SELECT 1 FROM review_moderation_states moderation_state
    WHERE moderation_state.review_id = ${reviewId}
      AND moderation_state.visibility = 'hidden'
  )`;
}

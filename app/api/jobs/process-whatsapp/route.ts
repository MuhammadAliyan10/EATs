import { NextRequest, NextResponse } from "next/server";
import { verifySignatureAppRouter } from "@upstash/qstash/nextjs";
import { db } from "@/database/db";
import { whatsappMessages, whatsappSessions } from "@/database/schema";
import { and, eq, lt, or, sql, isNull } from "drizzle-orm";
import { processWhatsAppMessage } from "@/lib/whatsapp/processor";
import { STORE_CONSTANTS } from "@/lib/constants";
import { z } from "zod";
import { readLimitedBody } from "@/lib/http/read-limited-body";

// Vercel function timeout — WhatsApp processing can take 10-30s (DB + Meta API calls)
export const maxDuration = 60;
export const runtime = "nodejs";
const jobSchema = z.object({
  phone: z.string().regex(/^\d{6,20}$/),
  message: z.record(z.string(), z.unknown()),
  contact: z.unknown().nullable(),
  restaurantId: z.literal("default"),
  messageId: z.string().min(1).max(100),
}).strict();
const MAX_JOB_BODY_BYTES = 128 * 1024;

/** Helper — releases the conversation lock unconditionally. */
async function releaseLock(restaurantId: string, phone: string): Promise<void> {
  await db
    .update(whatsappSessions)
    .set({ lockedAt: null })
    .where(
      sql`${whatsappSessions.restaurantId} = ${restaurantId}
          AND ${whatsappSessions.phone} = ${phone}`
    );
}

async function handler(req: NextRequest) {
  if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return new NextResponse("Unsupported media type", { status: 415 });
  }
  const body = await readLimitedBody(req, MAX_JOB_BODY_BYTES);
  if (!body.ok) return new NextResponse("Invalid payload", { status: body.reason === "too-large" ? 413 : 400 });
  let rawPayload: unknown;
  try { rawPayload = JSON.parse(body.text) as unknown; } catch { return new NextResponse("Invalid JSON", { status: 400 }); }
  const parsed = jobSchema.safeParse(rawPayload);
  if (!parsed.success) return new NextResponse("Invalid payload", { status: 400 });
  const { phone, message, contact, restaurantId, messageId } = parsed.data;

  const now = new Date();
  const claimed = await db.update(whatsappMessages)
    .set({ lastAttemptAt: now, attemptCount: sql`${whatsappMessages.attemptCount} + 1` })
    .where(and(
      eq(whatsappMessages.whatsappMessageId, messageId),
      eq(whatsappMessages.restaurantId, restaurantId),
      eq(whatsappMessages.status, "pending"),
      lt(whatsappMessages.attemptCount, 5),
      or(isNull(whatsappMessages.lastAttemptAt), lt(whatsappMessages.lastAttemptAt, new Date(now.getTime() - 90_000))),
    ))
    .returning({ id: whatsappMessages.id });
  if (!claimed.length) {
    const record = await db.query.whatsappMessages.findFirst({
      where: and(eq(whatsappMessages.whatsappMessageId, messageId), eq(whatsappMessages.restaurantId, restaurantId)),
      columns: { status: true, attemptCount: true, lastAttemptAt: true },
    });
    const retryLeaseExpired = !record?.lastAttemptAt
      || record.lastAttemptAt < new Date(now.getTime() - 90_000);
    if (record?.status === "pending" && record.attemptCount >= 5 && retryLeaseExpired) {
      await db.update(whatsappMessages).set({ status: "failed" }).where(and(
        eq(whatsappMessages.whatsappMessageId, messageId),
        eq(whatsappMessages.restaurantId, restaurantId),
        eq(whatsappMessages.status, "pending"),
        lt(whatsappMessages.attemptCount, 6),
        or(isNull(whatsappMessages.lastAttemptAt), lt(whatsappMessages.lastAttemptAt, new Date(now.getTime() - 90_000))),
      ));
      return new NextResponse("Retry limit reached", { status: 200 });
    }
    if (record?.status === "pending") return new NextResponse("Message is already being processed", { status: 409 });
    return record?.status === "processed" || record?.status === "failed"
      ? new NextResponse("OK", { status: 200 })
      : new NextResponse("Message is already being processed", { status: 409 });
  }

  // The 90 s lease exceeds this worker's 60 s platform timeout to avoid concurrent processing.
  const lockExpiry = new Date(now.getTime() - 90_000);

  // ─── Step 1: Try to acquire the lock on an EXISTING session ──────────────
  // The UPDATE only matches rows whose lock is NULL or expired, so it is
  // inherently atomic at the DB level.
  const lockAcquired = await db
    .update(whatsappSessions)
    .set({ lockedAt: now })
    .where(
      sql`${whatsappSessions.restaurantId} = ${restaurantId}
          AND ${whatsappSessions.phone} = ${phone}
          AND (${whatsappSessions.lockedAt} IS NULL
               OR ${whatsappSessions.lockedAt} < ${lockExpiry})`
    )
    .returning({ id: whatsappSessions.id });

  if (lockAcquired.length === 0) {
    // The UPDATE matched 0 rows — either:
    //   (a) Session exists and is held by another worker  →  requeue
    //   (b) Session doesn't exist yet (brand-new user)    →  upsert + race-win check below

    const sessionExists = await db.query.whatsappSessions.findFirst({
      where: sql`${whatsappSessions.restaurantId} = ${restaurantId}
                 AND ${whatsappSessions.phone} = ${phone}`,
    });

    if (sessionExists) {
      // Case (a) — actively locked by another worker; let QStash retry with backoff.
      console.log("[QStash Worker] Conversation is locked; requeuing.");
      return new NextResponse("Conversation Locked - Retry Later", { status: 409 });
    }

    // ─── Step 2: New user — INSERT with lock held, guarding the race ─────
    // ON CONFLICT DO NOTHING ensures only one concurrent worker wins.
    // The unique constraint is (restaurantId, phone) — see schema.
    await db
      .insert(whatsappSessions)
      .values({
        restaurantId,
        tenantRestaurantId: STORE_CONSTANTS.RESTAURANT_ID,
        phone,
        state: "language_selection",
        cart: [],
        tempData: {},
        language: "en",
        lockedAt: now,
      })
      .onConflictDoNothing();

    // Verify we actually won the race by confirming our exact lockedAt timestamp
    // was persisted. If another worker beat us here, wonRace will be null.
    const wonRace = await db.query.whatsappSessions.findFirst({
      where: sql`${whatsappSessions.restaurantId} = ${restaurantId}
                 AND ${whatsappSessions.phone} = ${phone}
                 AND ${whatsappSessions.lockedAt} = ${now}`,
    });

    if (!wonRace) {
      // Another worker beat us — let QStash retry this message.
      console.log("[QStash Worker] Lost new-session race; requeuing.");
      return new NextResponse("Conversation Locked - Retry Later", { status: 409 });
    }
  }

  // ─── Step 3: Process the message (lock is held) ──────────────────────────
  try {
    await processWhatsAppMessage(phone, message, contact);
  } catch {
    console.error("[QStash Worker] Error processing message.");
    // Always release the lock on failure so subsequent retries aren't blocked.
    try { await releaseLock(restaurantId, phone); } catch { console.error("[QStash Worker] Could not release the conversation lock after failure."); }
    // 500 causes QStash to retry with exponential backoff.
    return new NextResponse("Processing Error", { status: 500 });
  }

  // ─── Step 4: Release lock on success ─────────────────────────────────────
  const processed = await db.update(whatsappMessages)
    .set({ status: "processed", processedAt: new Date() })
    .where(and(eq(whatsappMessages.id, claimed[0].id), eq(whatsappMessages.status, "pending")))
    .returning({ id: whatsappMessages.id });
  if (!processed.length) return new NextResponse("Could not finalize webhook event", { status: 503 });
  try { await releaseLock(restaurantId, phone); } catch { console.error("[QStash Worker] Could not release a completed conversation lock."); }

  return new NextResponse("OK", { status: 200 });
}

// verifySignatureAppRouter ensures only Upstash can call this public endpoint
export const POST = verifySignatureAppRouter(handler);

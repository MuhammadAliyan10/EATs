import { NextResponse } from "next/server";
import { verifySignatureAppRouter } from "@upstash/qstash/nextjs";
import { db } from "@/database/db";
import { outboundMessages } from "@/database/schema";
import { and, eq, inArray, isNotNull, lte, or, sql } from "drizzle-orm";
import { sendWhatsAppMessage } from "@/lib/whatsapp/client";
import { dispatchOutbox } from "@/server/services/dispatch-outbox";

// Four bounded provider calls keep the worst-case 12s HTTP timeout within the function budget.
export const maxDuration = 60;
export const runtime = "nodejs";
const BATCH_SIZE = 4;

async function handler() {
  const now = new Date();

  // Claim rows under row locks so concurrent/retried invocations cannot send
  // the same message. A stale `sending` lease is reclaimed on the next run.
  const messagesToProcess = await db.transaction(async (tx) => {
    const rows = await tx.select().from(outboundMessages).where(and(
      isNotNull(outboundMessages.restaurantId),
      or(
        eq(outboundMessages.status, "pending"),
        and(eq(outboundMessages.status, "retry"), lte(outboundMessages.nextRetryAt, now)),
        and(eq(outboundMessages.status, "sending"), lte(outboundMessages.updatedAt, new Date(now.getTime() - 10 * 60_000))),
      ),
    )).orderBy(outboundMessages.createdAt, outboundMessages.id).limit(BATCH_SIZE).for("update", { skipLocked: true });
    if (rows.length) {
      await tx.update(outboundMessages).set({ status: "sending", updatedAt: now })
        .where(inArray(outboundMessages.id, rows.map((row) => row.id)));
    }
    return rows;
  });

  if (messagesToProcess.length === 0) {
    return new NextResponse("No messages to process", { status: 200 });
  }


  // Process messages
  for (const msg of messagesToProcess) {
    try {
      // Simulate WhatsApp API Call
      // We bypass sendWhatsAppText here and directly use sendWhatsAppMessage so we can extract Meta's message ID if needed
      // Actually sendWhatsAppMessage returns a boolean currently, let's just use it
      if (!msg.restaurantId || typeof msg.payload !== "object" || msg.payload === null || Array.isArray(msg.payload)) {
        throw new Error("Invalid tenant or message payload");
      }
      const restaurantId = msg.restaurantId;
      const payload = Object.fromEntries(Object.entries(msg.payload));
      const success = await sendWhatsAppMessage(msg.phone, payload, restaurantId);
      
      if (success) {
        await db.update(outboundMessages)
          .set({ status: "sent", updatedAt: new Date() })
          .where(and(eq(outboundMessages.id, msg.id), eq(outboundMessages.restaurantId, restaurantId)));
      } else {
        throw new Error("WhatsApp API returned false");
      }
    } catch (error: unknown) {
      const attempts = msg.attempts + 1;
      const details = error && typeof error === "object" ? error as { name?: unknown; status?: unknown; message?: unknown } : {};
      const providerStatus = typeof details.status === "number" ? details.status : null;
      const retryable = details.name !== "ProviderConfigurationError" &&
        (providerStatus === null || providerStatus === 429 || providerStatus >= 500);
      const nextStatus: "retry" | "failed" = retryable && attempts < 5 ? "retry" : "failed";
      const nextRetryAt = nextStatus === "retry"
        ? new Date(Date.now() + Math.min(60 * 60_000, 30_000 * (2 ** (attempts - 1))))
        : null;

      await db.update(outboundMessages)
        .set({ 
          status: nextStatus, 
          attempts,
          lastError: error instanceof Error ? error.message.slice(0, 2_000) : "Unknown error",
          nextRetryAt: nextStatus === "retry" ? nextRetryAt : null,
          updatedAt: new Date()
        })
        .where(and(eq(outboundMessages.id, msg.id), eq(outboundMessages.restaurantId, msg.restaurantId!)));
    }
  }

  // Continue only when eligible work remains; the oldest row ID coalesces
  // concurrent workers without scheduling empty periodic invocations.
  const [pending] = await db.select({ id: outboundMessages.id, restaurantId: outboundMessages.restaurantId })
    .from(outboundMessages)
    .where(and(
      isNotNull(outboundMessages.restaurantId),
      or(
        eq(outboundMessages.status, "pending"),
        and(eq(outboundMessages.status, "retry"), lte(outboundMessages.nextRetryAt, new Date())),
      ),
    ))
    .orderBy(outboundMessages.createdAt, outboundMessages.id)
    .limit(1);
  if (pending?.restaurantId) {
    try {
      await dispatchOutbox(pending.restaurantId, pending.id);
    } catch (error) {
      console.error("Outbox backlog remains queued; continuation dispatch failed.", error);
    }
  }
  const [retry] = await db.select({
    id: outboundMessages.id,
    restaurantId: outboundMessages.restaurantId,
    attempts: outboundMessages.attempts,
    nextRetryAt: outboundMessages.nextRetryAt,
  }).from(outboundMessages).where(and(
    isNotNull(outboundMessages.restaurantId),
    eq(outboundMessages.status, "retry"),
    sql`${outboundMessages.nextRetryAt} > ${new Date()}`,
  )).orderBy(outboundMessages.nextRetryAt, outboundMessages.id).limit(1);
  if (retry?.restaurantId && retry.nextRetryAt) {
    try {
      const delaySeconds = Math.max(1, Math.ceil((retry.nextRetryAt.getTime() - Date.now()) / 1000));
      await dispatchOutbox(retry.restaurantId, `retry-${retry.id}-${retry.attempts}-${retry.nextRetryAt.getTime()}`, delaySeconds);
    } catch (error) {
      console.error("Retryable outbox work remains queued; delayed continuation dispatch failed.", error);
    }
  }

  return new NextResponse("Processed", { status: 200 });
}

export const POST = verifySignatureAppRouter(handler);

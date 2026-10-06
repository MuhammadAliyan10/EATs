"use server";

import { and, count, desc, eq, isNotNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/database/db";
import { activityLog, outboundMessages, restaurants } from "@/database/schema";
import { getSession } from "@/lib/auth/session";
import { safeMessageError } from "@/lib/super-admin/outbox";
import { dispatchOutbox } from "@/server/services/dispatch-outbox";

const PAGE_SIZE = 25;
const MAX_ATTEMPTS = 5;

async function requireSuperAdmin() {
  const session = await getSession();
  if (!session || session.role !== "super-admin") throw new Error("Unauthorized");
  return session;
}

export async function getFailedMessages(pageInput = 1) {
  await requireSuperAdmin();
  const page = z.number().int().min(1).max(100_000).parse(pageInput);
  const where = eq(outboundMessages.status, "failed");
  const [rows, totalRows] = await Promise.all([
    db.select({ id: outboundMessages.id, phone: outboundMessages.phone, payload: outboundMessages.payload, attempts: outboundMessages.attempts, lastError: outboundMessages.lastError, createdAt: outboundMessages.createdAt, restaurantName: restaurants.name })
      .from(outboundMessages).leftJoin(restaurants, eq(restaurants.id, outboundMessages.restaurantId))
      .where(where).orderBy(desc(outboundMessages.createdAt), desc(outboundMessages.id)).limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE),
    db.select({ total: count() }).from(outboundMessages).where(where),
  ]);
  return {
    rows: rows.map((row) => {
      const payload = row.payload && typeof row.payload === "object" && !Array.isArray(row.payload) ? row.payload as Record<string, unknown> : {};
      const kind = typeof payload.type === "string" ? payload.type.slice(0, 32) : "Message";
      return { id: row.id, destination: `•••• ${row.phone.replace(/\D/g, "").slice(-4) || "????"}`, kind, attempts: row.attempts, lastError: safeMessageError(row.lastError), createdAt: row.createdAt.toISOString(), restaurantName: row.restaurantName ?? "Deleted restaurant", canRetry: row.attempts < MAX_ATTEMPTS };
    }), total: totalRows[0]?.total ?? 0, page, pageSize: PAGE_SIZE,
  };
}

export async function retryFailedMessage(messageId: string) {
  const actor = await requireSuperAdmin();
  const id = z.string().uuid().parse(messageId);
  const [row] = await db.transaction(async (tx) => {
    const [current] = await tx.select({ id: outboundMessages.id, restaurantId: outboundMessages.restaurantId, attempts: outboundMessages.attempts, status: outboundMessages.status })
      .from(outboundMessages).where(eq(outboundMessages.id, id)).for("update");
    if (!current || current.status !== "failed") throw new Error("This message is no longer in a retryable failed state.");
    if (!current.restaurantId || current.attempts >= MAX_ATTEMPTS) throw new Error("This message has reached its retry limit or is no longer attached to a restaurant.");
    const now = new Date();
    const [updated] = await tx.update(outboundMessages).set({ status: "pending", lastError: null, nextRetryAt: null, updatedAt: now })
      .where(and(eq(outboundMessages.id, id), eq(outboundMessages.status, "failed"), isNotNull(outboundMessages.restaurantId)))
      .returning({ id: outboundMessages.id, restaurantId: outboundMessages.restaurantId, attempts: outboundMessages.attempts });
    if (!updated?.restaurantId) throw new Error("This message was already changed. Refresh and try again.");
    await tx.insert(activityLog).values({ userId: null, action: "platform.outbox.manual_retry_requested", targetType: "outbound_message", targetId: id, metadata: { actorPlatformAdminId: actor.id, restaurantId: updated.restaurantId, attempts: updated.attempts } });
    return [updated];
  });
  if (!row?.restaurantId) throw new Error("Message retry could not be queued.");
  try {
    await dispatchOutbox(row.restaurantId, `manual-retry-${row.id}-${row.attempts}`);
  } catch (error) {
    await db.update(outboundMessages).set({ status: "failed", lastError: "Retry could not be queued. Please retry from the dashboard.", updatedAt: new Date() })
      .where(and(eq(outboundMessages.id, row.id), eq(outboundMessages.status, "pending")));
    throw new Error(error instanceof Error ? "The message was not queued. Check the outbox dispatcher configuration and try again." : "The message was not queued.");
  }
  revalidatePath("/super-admin/operations/failed-message-delivery");
  revalidatePath("/super-admin");
  return { success: true };
}

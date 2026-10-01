"use server";

import { db } from "@/database/db";
import { orders, outboundMessages, users } from "@/database/schema";
import { requireManagerPermission } from "@/lib/auth/session";
import { and, desc, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { consumeAdminAttempt } from "@/lib/auth/rate-limit";
import { dispatchOutbox } from "@/server/services/dispatch-outbox";

const paginationSchema = z.object({ page: z.coerce.number().int().min(1).max(1_000_000).default(1), limit: z.coerce.number().int().min(1).max(100).default(20) });
const broadcastSchema = z.object({ text: z.string().trim().min(1).max(4_096), mediaUrl: z.string().url().optional(), channel: z.enum(["whatsapp", "sms"]).default("whatsapp") }).strict();
const MAX_BROADCAST_RECIPIENTS = 10_000;

function normalizePhone(phone: string | null): string | null {
  if (!phone) return null;
  const normalized = phone.replace(/\D/g, "");
  return normalized.length >= 10 && normalized.length <= 15 ? normalized : null;
}

export type OutboxMessage = { id: string; phone: string; status: string; attempts: number; lastError: string | null; createdAt: Date | null; nextRetryAt: Date | null };

export async function getOutboxMessages(page = 1, limit = 20) {
  const session = await requireManagerPermission("whatsapp", "read");
  if (!session.restaurantId) throw new Error("No restaurant context");
  const parsed = paginationSchema.safeParse({ page, limit });
  if (!parsed.success) return { success: false, error: "Invalid pagination." } as const;
  try {
    const tenantFilter = eq(outboundMessages.restaurantId, session.restaurantId);
    const [total] = await db.select({ count: sql<number>`count(*)::int` }).from(outboundMessages).where(tenantFilter);
    const messages = await db.select({ id: outboundMessages.id, phone: outboundMessages.phone, status: outboundMessages.status, attempts: outboundMessages.attempts, lastError: outboundMessages.lastError, createdAt: outboundMessages.createdAt, nextRetryAt: outboundMessages.nextRetryAt })
      .from(outboundMessages).where(tenantFilter).orderBy(desc(outboundMessages.createdAt)).limit(parsed.data.limit).offset((parsed.data.page - 1) * parsed.data.limit);
    const totalCount = Number(total.count);
    return { success: true, data: { messages, pagination: { total: totalCount, pageCount: Math.ceil(totalCount / parsed.data.limit), currentPage: parsed.data.page, perPage: parsed.data.limit } } } as const;
  } catch {
    console.error("Failed to fetch outbox messages.");
    return { success: false, error: "Failed to fetch outbox messages." } as const;
  }
}

export async function retryMessage(messageId: string) {
  const session = await requireManagerPermission("whatsapp", "update");
  if (!session.restaurantId) throw new Error("No restaurant context");
  const parsed = z.string().uuid().safeParse(messageId);
  if (!parsed.success) return { success: false, error: "Invalid message." } as const;
  try {
    const [updated] = await db.update(outboundMessages).set({ status: "pending", attempts: 0, lastError: null, nextRetryAt: null, updatedAt: new Date() })
      .where(and(eq(outboundMessages.id, parsed.data), eq(outboundMessages.restaurantId, session.restaurantId))).returning({ id: outboundMessages.id });
    if (!updated) return { success: false, error: "Message not found." } as const;
    revalidatePath("/admin/outbox");
    return { success: true } as const;
  } catch {
    console.error("Failed to retry an outbox message.");
    return { success: false, error: "Failed to retry message." } as const;
  }
}

export async function queueBroadcast(input: unknown) {
  const session = await requireManagerPermission("whatsapp", "create");
  if (!session.restaurantId) throw new Error("No restaurant context");
  const parsed = broadcastSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid broadcast." } as const;
  if (parsed.data.channel !== "whatsapp") return { success: false, error: "SMS broadcasts are not configured." } as const;
  if (!(await consumeAdminAttempt("broadcast", session.restaurantId, session.id, 5, 60 * 60 * 1_000))) {
    return { success: false, error: "Broadcast limit reached. Try again later." } as const;
  }
  try {
    const [customers, guestOrders] = await Promise.all([
      db.select({ phone: users.phone }).from(users).where(and(eq(users.restaurantId, session.restaurantId), eq(users.role, "customer"))).limit(MAX_BROADCAST_RECIPIENTS + 1),
      db.selectDistinct({ phone: orders.customerPhone }).from(orders).where(eq(orders.restaurantId, session.restaurantId)).limit(MAX_BROADCAST_RECIPIENTS + 1),
    ]);
    const phones = new Set<string>();
    for (const row of [...customers, ...guestOrders]) { const phone = normalizePhone(row.phone); if (phone) phones.add(phone); if (phones.size > MAX_BROADCAST_RECIPIENTS) break; }
    if (phones.size > MAX_BROADCAST_RECIPIENTS) return { success: false, error: `Broadcast audience exceeds the ${MAX_BROADCAST_RECIPIENTS.toLocaleString()} recipient safety limit.` } as const;
    const targetPhones = [...phones];
    if (!targetPhones.length) return { success: false, error: "No target customers found." } as const;
    const now = new Date();
    for (let index = 0; index < targetPhones.length; index += 500) {
      await db.insert(outboundMessages).values(targetPhones.slice(index, index + 500).map((phone) => ({ restaurantId: session.restaurantId, phone, payload: { type: "text", text: { body: parsed.data.text } }, status: "pending" as const, createdAt: now })));
    }
    let dispatchWarning: string | undefined;
    try {
      await dispatchOutbox(session.restaurantId);
    } catch (error) {
      console.error("Broadcast was persisted but its dispatcher could not be triggered.", error);
      dispatchWarning = "Messages were queued, but sending could not be started. Check QStash configuration.";
    }
    revalidatePath("/admin/outbox");
    return { success: true, count: targetPhones.length, dispatchWarning } as const;
  } catch {
    console.error("Failed to queue broadcast messages.");
    return { success: false, error: "Failed to queue broadcast messages." } as const;
  }
}

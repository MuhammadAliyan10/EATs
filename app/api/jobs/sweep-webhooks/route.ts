import { NextResponse } from "next/server";
import { verifySignatureAppRouter } from "@upstash/qstash/nextjs";
import { db } from "@/database/db";
import { whatsappMessages } from "@/database/schema";
import { eq, and, lte, lt, isNotNull } from "drizzle-orm";
import { Client } from "@upstash/qstash";

const qstashClient = new Client({ token: process.env.QSTASH_TOKEN || "" });

async function handler() {
  const twoMinutesAgo = new Date(Date.now() - 2 * 60 * 1000);
  
  // Find messages that have been stuck in 'pending' for > 2 minutes and haven't exceeded 5 attempts
  const stuckMessages = await db.query.whatsappMessages.findMany({
    where: and(
      eq(whatsappMessages.status, "pending"),
      isNotNull(whatsappMessages.whatsappMessageId),
      lte(whatsappMessages.createdAt, twoMinutesAgo),
      lt(whatsappMessages.attemptCount, 5)
    ),
    orderBy: (messages, { asc }) => [asc(messages.createdAt), asc(messages.id)],
    limit: 50,
  });

  if (stuckMessages.length === 0) {
    return new NextResponse("No stuck messages found", { status: 200 });
  }

  const configuredBaseUrl = process.env.NEXT_PUBLIC_APP_URL || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : process.env.NODE_ENV === "production" ? undefined : "http://localhost:3000");
  if (!configuredBaseUrl) throw new Error("Public application URL is not configured.");
  const parsedBaseUrl = new URL(configuredBaseUrl);
  if (parsedBaseUrl.protocol !== "https:" && parsedBaseUrl.hostname !== "localhost") throw new Error("Public application URL must use HTTPS.");

  let recoveredCount = 0;

  for (const msg of stuckMessages) {
    try {
      const newAttemptCount = msg.attemptCount + 1;
      
      // We publish using a unique deduplication ID for this attempt to prevent runaway queues
      await qstashClient.publishJSON({
        url: new URL("/api/jobs/process-whatsapp", parsedBaseUrl).toString(),
        body: {
          phone: msg.phone,
          message: msg.payload, // payload was originally the 'message' object
          contact: null, // we might not have it saved explicitly, but processor handles it
          restaurantId: msg.restaurantId,
          messageId: msg.whatsappMessageId,
        },
        deduplicationId: `msg_${msg.whatsappMessageId}_attempt_${newAttemptCount}`,
      });

      await db.update(whatsappMessages)
        .set({ attemptCount: newAttemptCount })
        .where(eq(whatsappMessages.id, msg.id));
      
      recoveredCount++;
    } catch {
      console.error("[Webhook Sweeper] Failed to republish inbound message.");
      
      // If we failed to publish, just increment attempt count so we don't retry forever
      const newAttemptCount = msg.attemptCount + 1;
      const nextStatus: "failed" | "pending" = newAttemptCount >= 5 ? "failed" : "pending";
      
      await db.update(whatsappMessages)
        .set({ 
          attemptCount: newAttemptCount, 
          lastAttemptAt: new Date(),
          status: nextStatus
        })
        .where(eq(whatsappMessages.id, msg.id));
    }
  }

  return new NextResponse(`Recovered ${recoveredCount} messages`, { status: 200 });
}

export const POST = verifySignatureAppRouter(handler);

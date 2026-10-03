import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { db } from "@/database/db";
import { whatsappMessages } from "@/database/schema";
import { Client } from "@upstash/qstash";
import { z } from "zod";
import { readLimitedBody } from "@/lib/http/read-limited-body";

const qstashClient = new Client({ token: process.env.QSTASH_TOKEN || "" });

const VERIFY_TOKEN = process.env.WHATSAPP_VERIFY_TOKEN;
const APP_SECRET = process.env.WHATSAPP_APP_SECRET;
const WHATSAPP_PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID;
const WHATSAPP_SESSION_KEY = "default";
const MAX_WEBHOOK_BYTES = 128 * 1024;

// Webhook Verification (GET)
export async function GET(req: NextRequest) {
  const searchParams = req.nextUrl.searchParams;
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  if (!VERIFY_TOKEN) return new NextResponse("Webhook verification is not configured", { status: 503 });

  if (mode === "subscribe" && token === VERIFY_TOKEN) {
    return new NextResponse(challenge, { status: 200 });
  }

  return new NextResponse("Forbidden", { status: 403 });
}

// Webhook Reception (POST)
export async function POST(req: NextRequest) {
  if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return new NextResponse("Unsupported media type", { status: 415 });
  }
  const bodyResult = await readLimitedBody(req, MAX_WEBHOOK_BYTES);
  if (!bodyResult.ok) return new NextResponse(bodyResult.reason === "too-large" ? "Payload too large" : "Unreadable request body", { status: bodyResult.reason === "too-large" ? 413 : 400 });
  const rawBody = bodyResult.text;
  const signature = req.headers.get("x-hub-signature-256");

  if (!APP_SECRET || !signature) {
    return new NextResponse("Webhook authentication is not configured", { status: 503 });
  }
  {
    const expectedSignature = Buffer.from(`sha256=${crypto
      .createHmac("sha256", APP_SECRET)
      .update(rawBody, "utf8")
      .digest("hex")}`);
    const suppliedSignature = Buffer.from(signature);
    if (suppliedSignature.length !== expectedSignature.length || !crypto.timingSafeEqual(suppliedSignature, expectedSignature)) {
      console.error("[WhatsApp Webhook] Invalid signature");
      return new NextResponse("Invalid signature", { status: 401 });
    }
  }

  let rawPayload: unknown;
  try {
    rawPayload = JSON.parse(rawBody);
  } catch {
    return new NextResponse("Invalid JSON", { status: 400 });
  }
  const webhookSchema = z.object({
    object: z.literal("whatsapp_business_account"),
    entry: z.array(z.object({
      changes: z.array(z.object({ value: z.object({
        messages: z.array(z.object({ from: z.string().regex(/^\d{6,20}$/), id: z.string().min(1).max(100) }).passthrough()).max(100).optional(),
        contacts: z.array(z.unknown()).max(100).optional(),
        metadata: z.object({ phone_number_id: z.string().min(1).max(256) }).passthrough().optional(),
      }).passthrough() }).passthrough()).max(20),
    }).passthrough()).max(20),
  }).passthrough();
  const parsedBody = webhookSchema.safeParse(rawPayload);
  if (!parsedBody.success) return new NextResponse("Invalid webhook payload", { status: 400 });
  const body = parsedBody.data;
  const incomingMessages = body.entry.flatMap((entry) => entry.changes.filter((change) => (change.value.messages?.length ?? 0) > 0));
  if (incomingMessages.length && !WHATSAPP_PHONE_NUMBER_ID) return new NextResponse("Webhook business number is not configured", { status: 503 });
  if (incomingMessages.some((change) => change.value.metadata?.phone_number_id !== WHATSAPP_PHONE_NUMBER_ID)) {
    return new NextResponse("Unknown WhatsApp business number", { status: 403 });
  }

  // Handle WhatsApp messages
  if (body.object === "whatsapp_business_account") {
    for (const entry of body.entry) {
      for (const change of entry.changes) {
        if (change.value.messages) {
          for (const [messageIndex, message] of change.value.messages.entries()) {
          const contact = change.value.contacts?.[messageIndex] ?? null;
          const phone = message.from;
          const messageId = message.id;
          const restaurantId = WHATSAPP_SESSION_KEY;

          // Idempotency Check
          try {
            await db.insert(whatsappMessages).values({
              whatsappMessageId: messageId,
              restaurantId,
              phone: phone,
              direction: "inbound",
              status: "pending",
              payload: message,
            });
          } catch (error: unknown) {
            // Check for duplicate key constraint (Neon wraps it in error.cause)
            const details = error && typeof error === "object" ? error as { code?: unknown; message?: unknown; cause?: { code?: unknown } } : {};
            const isDuplicate = details.code === "23505" ||
              (typeof details.message === "string" && details.message.includes("duplicate key")) ||
              details.cause?.code === "23505";

            if (isDuplicate) {
              continue; // Skip processing this duplicate
            }
            console.error("[WhatsApp Webhook] Failed to persist an inbound message.");
            return new NextResponse("Could not persist webhook event", { status: 503 });
          }

          // Process via QStash Background Job
          try {
            const configuredBaseUrl = process.env.NEXT_PUBLIC_APP_URL || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined);
            if (!configuredBaseUrl) return new NextResponse("Webhook processing is not configured", { status: 503 });
            const parsedBaseUrl = new URL(configuredBaseUrl);
            if (parsedBaseUrl.protocol !== "https:" && parsedBaseUrl.hostname !== "localhost") {
              return new NextResponse("Webhook processing is not configured", { status: 503 });
            }
            await qstashClient.publishJSON({
              url: new URL("/api/jobs/process-whatsapp", parsedBaseUrl).toString(),
              body: {
                phone,
                message,
                contact,
                restaurantId, // Provider business-number ID used to scope webhook/session retries.
                messageId,
              },
              // Give a custom deduplication ID based on Meta message ID as extra safety (QStash deduplicates for 10 min)
              deduplicationId: `msg_${messageId}`,
            });
          } catch {
            console.error("[WhatsApp Webhook] Failed to enqueue an inbound message.");
            // Even if QStash fails, we must return 200 to Meta or it will retry indefinitely. 
            // In a strict environment, we'd alert here.
          }
          }
        }
      }
    }
  }

  // Return 200 immediately after processing
  return new NextResponse("OK", { status: 200 });
}

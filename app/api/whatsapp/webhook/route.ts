import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { db } from "@/database/db";
import { whatsappMessages } from "@/database/schema";
import { Client } from "@upstash/qstash";
import { z } from "zod";

const qstashClient = new Client({ token: process.env.QSTASH_TOKEN || "" });

const VERIFY_TOKEN = process.env.WHATSAPP_VERIFY_TOKEN;
const APP_SECRET = process.env.WHATSAPP_APP_SECRET;

// Webhook Verification (GET)
export async function GET(req: NextRequest) {
  const searchParams = req.nextUrl.searchParams;
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  if (mode === "subscribe" && token === VERIFY_TOKEN) {
    return new NextResponse(challenge, { status: 200 });
  }

  return new NextResponse("Forbidden", { status: 403 });
}

// Webhook Reception (POST)
export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const signature = req.headers.get("x-hub-signature-256");

  if (!APP_SECRET || !signature) {
    return new NextResponse("Webhook authentication is not configured", { status: 503 });
  }
  {
    const expectedSignature = `sha256=${crypto
      .createHmac("sha256", APP_SECRET)
      .update(rawBody, "utf8")
      .digest("hex")}`;
      
    if (signature !== expectedSignature) {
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
    entry: z.array(z.object({ changes: z.array(z.object({ value: z.object({
      messages: z.array(z.object({ from: z.string().min(1), id: z.string().min(1) }).passthrough()).optional(),
      contacts: z.array(z.unknown()).optional(),
      metadata: z.object({ phone_number_id: z.string().min(1) }).optional(),
    }).passthrough() }).passthrough()) }).passthrough()).max(100),
  }).passthrough();
  const parsedBody = webhookSchema.safeParse(rawPayload);
  if (!parsedBody.success) return new NextResponse("Invalid webhook payload", { status: 400 });
  const body = parsedBody.data;

  // Handle WhatsApp messages
  if (body.object === "whatsapp_business_account") {
    for (const entry of body.entry) {
      for (const change of entry.changes) {
        if (change.value && change.value.messages) {
          const message = change.value.messages[0];
          const contact = change.value.contacts?.[0];
          const phone = message.from;
          const messageId = message.id;
          const metadata = change.value.metadata;
          const restaurantId = metadata?.phone_number_id || "default";

          // Idempotency Check
          try {
            await db.insert(whatsappMessages).values({
              whatsappMessageId: messageId,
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
          }

          // Process via QStash Background Job
          try {
            const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
            const protocol = req.headers.get("x-forwarded-proto") || "https";
            const baseUrl = process.env.NEXT_PUBLIC_APP_URL || `${protocol}://${host}`;
            await qstashClient.publishJSON({
              url: `${baseUrl}/api/jobs/process-whatsapp`,
              body: {
                phone,
                message,
                contact,
                restaurantId, // Extracted from Meta metadata (or "default" if absent)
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

  // Return 200 immediately after processing
  return new NextResponse("OK", { status: 200 });
}

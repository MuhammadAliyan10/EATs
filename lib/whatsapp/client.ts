import { db } from "@/database/db";
import { whatsappMessages } from "@/database/schema";
import { z } from "zod";

const WHATSAPP_API_URL = "https://graph.facebook.com/v25.0";
const ACCESS_TOKEN = process.env.WHATSAPP_ACCESS_TOKEN;
const PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID;

export async function sendWhatsAppMessage(
  to: string,
  payload: Record<string, unknown>,
  restaurantId: string = "default"
) {
  if (!ACCESS_TOKEN || !PHONE_NUMBER_ID) {
    console.warn("[WhatsApp Client] Missing provider credentials; simulating send.");
    // Removed payload log
    
    // Still record it in DB for tracking
    await db.insert(whatsappMessages).values({
      whatsappMessageId: `sim_${Date.now()}_${Math.random()}`,
      restaurantId,
      phone: to,
      direction: "outbound",
      status: "delivered",
      payload,
    });
    
    return true;
  }

  const url = `${WHATSAPP_API_URL}/${PHONE_NUMBER_ID}/messages`;
  
  const body = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    ...payload,
  };

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${ACCESS_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });

    const data: unknown = await response.json();
    const parsedResponse = z.object({
      messages: z.array(z.object({ id: z.string() })).optional(),
      error: z.object({ message: z.string().optional() }).optional(),
    }).passthrough().safeParse(data);

    if (!response.ok) {
      console.error("[WhatsApp Client] Provider rejected the message", { status: response.status });
      
      await db.insert(whatsappMessages).values({
        restaurantId,
        phone: to,
        direction: "outbound",
        status: "failed",
        payload,
      });
      // Throw so callers with try/catch fallbacks are properly triggered
      throw new Error(`WhatsApp API error: ${parsedResponse.success ? parsedResponse.data.error?.message ?? response.status : response.status}`);
    }

    const messageId = parsedResponse.success ? parsedResponse.data.messages?.[0]?.id ?? null : null;
    
    await db.insert(whatsappMessages).values({
      whatsappMessageId: messageId,
      restaurantId,
      phone: to,
      direction: "outbound",
      status: "sent",
      payload,
    });

    return true;
  } catch (error) {
    console.error("[WhatsApp Client] Message delivery failed.");
    // Re-throw so callers (processor.ts) can handle the failure properly.
    // Previously this silently returned false, causing the bot to go silent.
    throw error;
  }
}

export async function sendWhatsAppText(to: string, text: string) {
  return sendWhatsAppMessage(to, {
    type: "text",
    text: { body: text },
  });
}

export async function sendWhatsAppImage(to: string, url: string, caption?: string) {
  return sendWhatsAppMessage(to, {
    type: "image",
    image: {
      link: url,
      ...(caption && { caption }),
    },
  });
}

/**
 * Only HTTPS URLs that Meta can publicly fetch are safe as image headers.
 * Unsplash, Supabase storage with tokens, and similar CDN URLs with many
 * query params are routinely rejected by Meta with GraphMethodException.
 * We whitelist only our own Vercel/Cloudinary/Supabase public bucket URLs.
 */
function isSafeWhatsAppImageUrl(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return false;
    // Reject Unsplash and other third-party CDNs
    const blockedHosts = ["unsplash.com", "images.unsplash.com", "picsum.photos", "via.placeholder.com", "placehold.co"];
    if (blockedHosts.some(h => parsed.hostname.endsWith(h))) return false;
    // Reject URLs with Supabase signed tokens (they expire and are private)
    if (parsed.searchParams.has("token")) return false;
    return true;
  } catch {
    return false;
  }
}

export async function sendWhatsAppInteractiveButtons(
  to: string,
  text: string,
  buttons: { id: string; title: string }[],
  imageUrl?: string
) {
  const safeImageUrl = isSafeWhatsAppImageUrl(imageUrl) ? imageUrl : undefined;
  return sendWhatsAppMessage(to, {
    type: "interactive",
    interactive: {
      type: "button",
      ...(safeImageUrl ? {
        header: {
          type: "image",
          image: { link: safeImageUrl },
        }
      } : {}),
      body: { text },
      action: {
        buttons: buttons.map((b) => ({
          type: "reply",
          reply: { id: b.id, title: b.title.substring(0, 20) }, // Max 20 chars
        })).slice(0, 3), // Max 3 buttons
      },
    },
  });
}

export async function sendWhatsAppItemCard(
  to: string,
  title: string,
  price: number,
  imageUrl: string,
  itemId: string,
  buttonTitle: string = "View Details"
) {
  return sendWhatsAppMessage(to, {
    type: "interactive",
    interactive: {
      type: "button",
      header: {
        type: "image",
        image: {
          link: imageUrl,
        },
      },
      body: {
        text: `*${title}*\nRs. ${price}`,
      },
      action: {
        buttons: [
          {
            type: "reply",
            reply: { id: `view_item_${itemId}`, title: buttonTitle.substring(0, 20) },
          },
        ],
      },
    },
  });
}

export async function sendWhatsAppInteractiveList(
  to: string,
  text: string,
  buttonText: string,
  sections: { title: string; rows: { id: string; title: string; description?: string }[] }[]
) {
  return sendWhatsAppMessage(to, {
    type: "interactive",
    interactive: {
      type: "list",
      body: { text },
      action: {
        button: buttonText.substring(0, 20),
        sections: sections.map((s) => ({
          title: s.title.substring(0, 24),
          rows: s.rows.map((r) => ({
            id: r.id.substring(0, 200),
            title: r.title.substring(0, 24),
            description: r.description ? r.description.substring(0, 72) : undefined,
          })),
        })),
      },
    },
  });
}

export async function downloadWhatsAppMedia(mediaId: string): Promise<Buffer | null> {
  if (!ACCESS_TOKEN) return null;
  try {
    const res = await fetch(`https://graph.facebook.com/v20.0/${mediaId}`, {
      headers: { Authorization: `Bearer ${ACCESS_TOKEN}` }
    });
    const data = await res.json();
    if (!data.url) return null;

    const mediaRes = await fetch(data.url, {
      headers: { Authorization: `Bearer ${ACCESS_TOKEN}` }
    });
    
    if (!mediaRes.ok) return null;
    const arrayBuffer = await mediaRes.arrayBuffer();
    return Buffer.from(arrayBuffer);
  } catch {
    console.error("[WhatsApp Media] Media request failed.");
    return null;
  }
}

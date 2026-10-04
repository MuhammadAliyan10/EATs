import { z } from "zod";

export const analyticsSourceSchema = z.enum(["marketplace", "search", "direct", "qr", "social", "campaign", "external", "unknown"]);
export const analyticsDeviceSchema = z.enum(["mobile", "desktop", "tablet", "other"]);

const base = z.object({
  eventId: z.string().uuid(),
  visitorId: z.string().uuid(),
  sessionId: z.string().uuid(),
  /** Random customer-session namespace; server associates only after verifying the HttpOnly session. */
  customerCacheId: z.string().uuid().optional(),
  citySlug: z.string().trim().min(1).max(120).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  source: analyticsSourceSchema.default("unknown"),
  campaignId: z.string().uuid().optional(),
  utmSource: z.string().max(60).regex(/^[a-z0-9._-]+$/).optional(),
  utmMedium: z.string().max(60).regex(/^[a-z0-9._-]+$/).optional(),
  utmCampaign: z.string().max(60).regex(/^[a-z0-9._-]+$/).optional(),
});
const restaurant = { restaurantId: z.string().uuid() };
const item = { ...restaurant, itemId: z.string().uuid() };

export const analyticsClientEventSchema = z.discriminatedUnion("type", [
  base.extend({ type: z.literal("marketplace_view") }),
  base.extend({ type: z.literal("search_performed"), query: z.string().trim().min(1).max(80), resultCount: z.number().int().min(0).max(500) }),
  base.extend({ type: z.literal("restaurant_impression"), ...restaurant }),
  base.extend({ type: z.literal("restaurant_view"), ...restaurant }),
  base.extend({ type: z.literal("item_impression"), ...item }),
  base.extend({ type: z.literal("item_view"), ...item }),
  base.extend({ type: z.literal("add_to_cart"), ...item }),
  base.extend({ type: z.literal("checkout_started"), ...restaurant, orderType: z.enum(["delivery", "pickup", "dine_in"]).optional() }),
  base.extend({ type: z.literal("campaign_impression"), campaignId: z.string().uuid(), restaurantId: z.string().uuid().optional() }),
  base.extend({ type: z.literal("campaign_clicked"), campaignId: z.string().uuid(), restaurantId: z.string().uuid().optional() }),
  base.extend({ type: z.literal("phone_clicked"), ...restaurant }),
  base.extend({ type: z.literal("location_clicked"), ...restaurant }),
  base.extend({ type: z.literal("social_clicked"), ...restaurant, network: z.enum(["whatsapp", "instagram", "facebook", "tiktok"]) }),
  base.extend({ type: z.literal("engagement_summary"), engagedSeconds: z.number().int().min(1).max(1800), restaurantId: z.string().uuid().optional() }),
]);

export type AnalyticsClientEvent = z.infer<typeof analyticsClientEventSchema>;
export type AnalyticsClientEventType = AnalyticsClientEvent["type"];

export function normalizeSearchQuery(query: string): string | null {
  const normalized = query.trim().replace(/\s+/g, " ").toLocaleLowerCase().slice(0, 80);
  if (!normalized || /[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(normalized) || /(?:\+?\d[\d\s()-]{7,}\d)/.test(normalized)) return null;
  return normalized;
}

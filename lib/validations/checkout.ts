import { z } from "zod";
import { analyticsSourceSchema } from "@/lib/analytics/events";
import { drinkAddonKey, MAX_DRINK_ADDON_QUANTITY, MAX_DRINK_PRODUCTS_PER_ITEM, MAX_DRINK_VARIANT_LINES_PER_ITEM, MAX_TOTAL_DRINK_ADDON_QUANTITY } from "@/lib/store/drink-addons";

const uuidSchema = z.string().uuid();
const quantitySchema = z.number().int().min(1).max(99);

const checkoutDealSelectionSchema = z.object({
  slotIndex: z.number().int().min(0).max(49),
  slotId: uuidSchema,
  type: z.enum(["fixed_text", "fixed_menu", "variable"]),
  name: z.string().trim().min(1).max(150),
  menuItemId: uuidSchema.optional(),
  variantId: uuidSchema.optional(),
  variantName: z.string().trim().max(50).optional(),
  quantity: quantitySchema,
}).strict();

const checkoutLineItemSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("menu_item"),
    menuItemId: uuidSchema,
    quantity: quantitySchema,
    variantId: uuidSchema.optional(),
    addOnIds: z.array(uuidSchema).max(50),
    drinkAddons: z.array(z.object({
      menuItemId: uuidSchema,
      variantId: uuidSchema.optional(),
      quantity: z.number().int().min(1).max(MAX_DRINK_ADDON_QUANTITY),
    }).strict()).max(MAX_DRINK_VARIANT_LINES_PER_ITEM).default([]),
    specialInstructions: z.string().trim().max(500).optional(),
  }).strict().superRefine((line, ctx) => {
    const keys = new Set(line.drinkAddons.map((addon) => drinkAddonKey(addon.menuItemId, addon.variantId ?? null)));
    if (keys.size !== line.drinkAddons.length) ctx.addIssue({ code: "custom", path: ["drinkAddons"], message: "Duplicate drink variant selections are not allowed." });
    if (new Set(line.drinkAddons.map((addon) => addon.menuItemId)).size > MAX_DRINK_PRODUCTS_PER_ITEM) ctx.addIssue({ code: "custom", path: ["drinkAddons"], message: "Choose up to five drinks per menu item." });
    if (line.drinkAddons.reduce((sum, addon) => sum + addon.quantity, 0) > MAX_TOTAL_DRINK_ADDON_QUANTITY) ctx.addIssue({ code: "custom", path: ["drinkAddons"], message: "Choose up to twenty drinks per menu item." });
  }),
  z.object({
    kind: z.literal("deal"),
    dealId: uuidSchema,
    quantity: quantitySchema,
    selections: z.array(checkoutDealSelectionSchema).max(30),
  }).strict(),
]);

export const checkoutSchema = z.object({
  orderType: z.enum(["delivery", "pickup", "dine_in"]),
  customerName: z.string().trim().min(2).max(50),
  customerPhone: z.string().trim().regex(/^03\d{9}$/, "Enter an 11-digit Pakistani mobile number starting with 03."),
  deliveryAddress: z.string().trim().max(500).optional(),
  // Retained only for compatibility with the existing form; it never affects pricing.
  deliveryZone: z.string().max(100).optional(),
  deliveryNotes: z.string().trim().max(1000).optional(),
  latitude: z.number().finite().min(-90).max(90).optional(),
  longitude: z.number().finite().min(-180).max(180).optional(),
  paymentMethod: z.enum(["COD", "JazzCash", "EasyPaisa", "Bank"]),
  couponCode: z.string().trim().max(50).regex(/^[A-Za-z0-9_-]*$/).optional(),
  marketingOptIn: z.boolean().default(false),
}).strict().superRefine((data, ctx) => {
  if (data.orderType === "delivery") {
    if (!data.deliveryAddress || data.deliveryAddress.length < 5) {
      ctx.addIssue({ code: "custom", path: ["deliveryAddress"], message: "Enter a complete delivery address." });
    }
    if ((data.latitude === undefined) !== (data.longitude === undefined)) {
      ctx.addIssue({ code: "custom", path: ["latitude"], message: "Choose a map pin or leave both coordinates blank." });
    }
  }
});

export const publicCheckoutRequestSchema = z.object({
  route: z.object({
    citySlug: z.string().trim().min(1).max(100),
    restaurantSlug: z.string().trim().min(1).max(150),
  }).strict(),
  customer: checkoutSchema,
  items: z.array(checkoutLineItemSchema).min(1).max(50),
  // A display-only snapshot used to reject a stale cart. Never used for charging.
  expectedUnitPrices: z.array(z.number().int().min(0).max(1_000_000)).min(1).max(50),
  idempotencyKey: uuidSchema,
  legalAccepted: z.boolean().default(false),
  analytics: z.object({ visitorId: uuidSchema, sessionId: uuidSchema, source: analyticsSourceSchema, campaignId: uuidSchema.optional() }).strict().optional(),
  qrToken: z.string().regex(/^[A-Za-z0-9_-]{43}$/).optional(),
}).strict().superRefine((request, ctx) => {
  if (request.expectedUnitPrices.length !== request.items.length) {
    ctx.addIssue({ code: "custom", path: ["expectedUnitPrices"], message: "The order summary changed. Review the items before continuing." });
  }
  if (request.customer.orderType === "dine_in" && !request.qrToken) {
    ctx.addIssue({ code: "custom", path: ["qrToken"], message: "A verified table QR token is required for dine-in." });
  }
  if (request.customer.orderType !== "dine_in" && request.qrToken) {
    ctx.addIssue({ code: "custom", path: ["qrToken"], message: "Table QR context can only be used for dine-in." });
  }
  const referencedRecords = request.items.reduce((total, line) => total + (line.kind === "menu_item"
    ? 1 + line.addOnIds.length + line.drinkAddons.length
    : line.selections.filter((selection) => selection.menuItemId).length), 0);
  if (referencedRecords > 250) {
    ctx.addIssue({ code: "custom", path: ["items"], message: "The cart contains too many selections." });
  }
});

export type CheckoutValues = z.infer<typeof checkoutSchema>;
export type CheckoutFormInput = z.input<typeof checkoutSchema>;
export type PublicCheckoutRequest = z.infer<typeof publicCheckoutRequestSchema>;

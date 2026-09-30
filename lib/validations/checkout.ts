import { z } from "zod";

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
    specialInstructions: z.string().trim().max(500).optional(),
  }).strict(),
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
  customerPhone: z.string().regex(/^03\d{9}$/),
  deliveryAddress: z.string().trim().max(500).optional(),
  // Retained only for compatibility with the existing form; it never affects pricing.
  deliveryZone: z.string().max(100).optional(),
  deliveryNotes: z.string().trim().max(1000).optional(),
  latitude: z.number().finite().min(-90).max(90).optional(),
  longitude: z.number().finite().min(-180).max(180).optional(),
  paymentMethod: z.enum(["COD", "JazzCash", "EasyPaisa", "Bank"]),
  couponCode: z.string().trim().max(50).regex(/^[A-Za-z0-9_-]*$/).optional(),
}).strict().superRefine((data, ctx) => {
  if (data.orderType === "delivery") {
    if (!data.deliveryAddress || data.deliveryAddress.length < 5) {
      ctx.addIssue({ code: "custom", path: ["deliveryAddress"], message: "Enter a complete delivery address." });
    }
    if (data.latitude === undefined || data.longitude === undefined) {
      ctx.addIssue({ code: "custom", path: ["latitude"], message: "A delivery location is required to verify the delivery area." });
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
  idempotencyKey: uuidSchema,
  qrToken: z.string().regex(/^[A-Za-z0-9_-]{43}$/).optional(),
}).strict().superRefine((request, ctx) => {
  if (request.customer.orderType === "dine_in" && !request.qrToken) {
    ctx.addIssue({ code: "custom", path: ["qrToken"], message: "A verified table QR token is required for dine-in." });
  }
  if (request.customer.orderType !== "dine_in" && request.qrToken) {
    ctx.addIssue({ code: "custom", path: ["qrToken"], message: "Table QR context can only be used for dine-in." });
  }
  const referencedRecords = request.items.reduce((total, line) => total + (line.kind === "menu_item"
    ? 1 + line.addOnIds.length
    : line.selections.filter((selection) => selection.menuItemId).length), 0);
  if (referencedRecords > 250) {
    ctx.addIssue({ code: "custom", path: ["items"], message: "The cart contains too many selections." });
  }
});

export type CheckoutValues = z.infer<typeof checkoutSchema>;
export type PublicCheckoutRequest = z.infer<typeof publicCheckoutRequestSchema>;

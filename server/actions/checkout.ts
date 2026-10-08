"use server";

import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, eq, exists, gte, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { db } from "@/database/db";
import {
  coupons,
  customerPhoneBlocks,
  categories,
  cities,
  dealSlots,
  deals,
  itemAddOns,
  itemVariants,
  menuItems,
  orderItems,
  orderStatusHistory,
  orders,
  restaurants,
  restaurantTables,
  restaurantTableSessions,
  tenantSettings,
  whatsappMarketingPreferences,
} from "@/database/schema";
import { calculateDistanceKm } from "@/lib/utils/delivery-math";
import { normalizePakistaniPhone } from "@/lib/phone";
import { canonicalPakistaniPhone } from "@/lib/phone";
import { getCustomerSession } from "@/lib/auth/customer-session";
import { getBatchStoreAvailability, resolveStoreAvailability, shareStorefrontSettings } from "@/lib/storefront/store-availability";
import { resolvePublicRestaurantTenant } from "@/lib/storefront/resolve-public-restaurant-tenant";
import type { ResolvedPublicRestaurantTenant } from "@/lib/storefront/resolve-public-restaurant-tenant";
import { resolveTableQrContext } from "@/lib/storefront/resolve-table-qr-context";
import { restaurantFeaturesSchema } from "@/lib/restaurant-features";
import { canShowDrinkUpsell } from "@/lib/store/drink-addons";
import { paymentOptionsSchema } from "@/lib/validations/restaurant-profile";
import { publicCheckoutRequestSchema, type PublicCheckoutRequest } from "@/lib/validations/checkout";
import { consumePublicAttempt } from "@/lib/auth/rate-limit";
import type { DealSelection } from "@/lib/store/cart-store";
import { recordAuthoritativeOrderAnalytics } from "@/server/analytics/order-completed";
import { getPublishedAcceptanceKeys, recordPublishedLegalAcceptances } from "@/lib/legal/acceptance";

type CheckoutErrorCode =
  | "INVALID_REQUEST"
  | "RESTAURANT_UNAVAILABLE"
  | "INVALID_FULFILLMENT"
  | "INVALID_TABLE_CONTEXT"
  | "STORE_CLOSED"
  | "PAYMENT_UNAVAILABLE"
  | "PHONE_BLOCKED"
  | "ITEM_UNAVAILABLE"
  | "PRICE_CHANGED"
  | "INVALID_SELECTION"
  | "DEAL_UNAVAILABLE"
  | "INVALID_COUPON"
  | "OUTSIDE_DELIVERY_RADIUS"
  | "DELIVERY_UNAVAILABLE"
  | "RATE_LIMITED"
  | "ORDER_STATE_CHANGED"
  | "ORDER_FAILED";

type CheckoutResult =
  | {
      success: true;
      orderNumber: string;
      trackingToken: string;
      restaurantName: string;
      restaurantSlug: string;
      citySlug: string;
      createdAt: string;
      totalAmount: number;
      orderType: (typeof orders.$inferSelect)["orderType"];
      paymentMethod: (typeof orders.$inferSelect)["paymentMethod"];
      isDuplicate?: true;
    }
  | { success: false; code: CheckoutErrorCode; error: string };

interface PricedOrderLine {
  menuItemId: string | null;
  variantId: string | null;
  itemName: string;
  variantName: string | null;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  selectedAddOns: { id: string; name: string; price: number }[] | null;
  specialInstructions: string | null;
  dealSelections: DealSelection[] | null;
}

function fail(code: CheckoutErrorCode, error: string): CheckoutResult {
  return { success: false, code, error };
}

function isSafeAmount(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

function sameValues(left: readonly unknown[], right: readonly unknown[]): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function calculateDeliveryFeeFromHundredths(
  distanceKm: number,
  baseFee: number,
  baseDistanceKm: number,
  extraFeePerKm: number,
): number {
  if (distanceKm <= baseDistanceKm) return baseFee;
  const distanceHundredths = Math.round(distanceKm * 100);
  const baseDistanceHundredths = Math.round(baseDistanceKm * 100);
  const feeHundredths = baseFee * 100 + (distanceHundredths - baseDistanceHundredths) * extraFeePerKm;
  return Math.round(feeHundredths / 1000) * 10;
}

function isUniqueViolation(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  if ("code" in error && error.code === "23505") return true;
  return "cause" in error && typeof error.cause === "object" && error.cause !== null &&
    "code" in error.cause && error.cause.code === "23505";
}

function calculateDiscount(
  coupon: typeof coupons.$inferSelect,
  eligibleSubtotal: number,
): number {
  if (eligibleSubtotal <= 0) return 0;
  if (coupon.discountType === "flat") return Math.min(coupon.discountValue, eligibleSubtotal);
  if (coupon.discountType === "percent") {
    return Number((BigInt(eligibleSubtotal) * BigInt(Math.min(coupon.discountValue, 100))) / BigInt(100));
  }
  return 0;
}

type CheckoutDealLine = Extract<PublicCheckoutRequest["items"][number], { kind: "deal" }>;

function validateDealSelection(
  input: CheckoutDealLine,
  slots: (typeof dealSlots.$inferSelect)[],
  productById: Map<string, typeof menuItems.$inferSelect>,
  variantById: Map<string, typeof itemVariants.$inferSelect>,
  variantsByMenuItemId: Map<string, (typeof itemVariants.$inferSelect)[]>,
  categoryById: Map<string, typeof categories.$inferSelect>,
): DealSelection[] | null {
  if (input.selections.length !== slots.length) return null;
  const slotById = new Map(slots.map((slot) => [slot.id, slot]));
  const seen = new Set<string>();
  const verified: DealSelection[] = [];

  for (const selection of input.selections) {
    const slot = slotById.get(selection.slotId);
    if (!slot || seen.has(selection.slotId)) return null;
    seen.add(selection.slotId);

    const isTextSlot = slot.isTextOnly || (!slot.menuItemId && !slot.categoryId);
    const displayText = slot.fallbackDisplayName || slot.slotName;
    if (isTextSlot) {
      if (selection.type !== "fixed_text" || selection.name !== displayText || selection.quantity !== slot.quantity || selection.menuItemId || selection.variantId) return null;
      verified.push({ slotIndex: selection.slotIndex, slotId: slot.id, type: "fixed_text", name: displayText, quantity: slot.quantity });
      continue;
    }

    const selectedProductId = selection.menuItemId;
    const product = selectedProductId ? productById.get(selectedProductId) : undefined;
    if (!product) return null;
    if (slot.menuItemId) {
      if (selection.type !== "fixed_menu" || selectedProductId !== slot.menuItemId || selection.quantity !== slot.quantity) return null;
    } else if (slot.categoryId) {
      if (!categoryById.has(slot.categoryId) || selection.type !== "variable" || product.categoryId !== slot.categoryId || selection.quantity !== slot.quantity) return null;
    } else {
      return null;
    }

    let variant: typeof itemVariants.$inferSelect | undefined;
    const configuredVariants = variantsByMenuItemId.get(product.id) ?? [];
    const availableVariants = configuredVariants.filter((candidate) => candidate.isAvailable !== false && !candidate.isArchived);
    if (configuredVariants.length > 0 && availableVariants.length === 0) return null;
    if (selection.variantId) {
      variant = variantById.get(selection.variantId);
      if (!variant || variant.menuItemId !== product.id || variant.isAvailable === false || variant.isArchived) return null;
    } else if (slot.requiredVariantName || configuredVariants.length > 0) {
      return null;
    }
    if (slot.requiredVariantName && variant?.name.trim().toLowerCase() !== slot.requiredVariantName.trim().toLowerCase()) return null;
    if (selection.variantName && variant?.name !== selection.variantName) return null;

    verified.push({
      slotIndex: selection.slotIndex,
      slotId: slot.id,
      type: selection.type,
      name: `${slot.quantity}× ${product.name}${variant ? ` (${variant.name})` : ""}`,
      menuItemId: product.id,
      variantId: variant?.id,
      variantName: variant?.name,
      quantity: slot.quantity,
    });
  }

  return seen.size === slots.length ? verified : null;
}

/** The browser submits identifiers and choices only; all tenant and price data is resolved here. */
export async function submitOrder(rawInput: unknown): Promise<CheckoutResult> {
  let restaurantId: string | null = null;
  let scopedIdempotencyKey: string | null = null;
  let publicTenant: ResolvedPublicRestaurantTenant | null = null;
  let couponSnapshot: typeof coupons.$inferSelect | null = null;

  try {
    const parsed = publicCheckoutRequestSchema.safeParse(rawInput);
    if (!parsed.success) return fail("INVALID_REQUEST", "Check your order details and try again.");
    const request = parsed.data;
    const checkoutLegalKeys = getPublishedAcceptanceKeys("checkout");
    if (checkoutLegalKeys.length && !request.legalAccepted) return fail("INVALID_REQUEST", "Review and accept the current order terms before placing your order.");
    if (!(await consumePublicAttempt("checkout"))) {
      return fail("RATE_LIMITED", "Too many order attempts. Please wait a little and try again.");
    }
    const tenant = await resolvePublicRestaurantTenant(request.route.citySlug, request.route.restaurantSlug);
    if (!tenant) return fail("RESTAURANT_UNAVAILABLE", "This restaurant is not available for online ordering.");
    publicTenant = tenant;
    const verifiedRestaurantId = tenant.restaurantId;
    restaurantId = verifiedRestaurantId;
    const tenantIdempotencyKey = createHash("sha256").update(`${verifiedRestaurantId}:${request.idempotencyKey}`).digest("hex");
    scopedIdempotencyKey = tenantIdempotencyKey;

    const existingOrder = await db.query.orders.findFirst({
      where: and(eq(orders.restaurantId, verifiedRestaurantId), eq(orders.idempotencyKey, tenantIdempotencyKey)),
      columns: { id: true, trackingToken: true, createdAt: true, totalAmount: true, orderType: true, paymentMethod: true },
    });
    if (existingOrder) {
      return {
        success: true,
        orderNumber: existingOrder.id,
        trackingToken: existingOrder.trackingToken,
        restaurantName: tenant.restaurantName,
        restaurantSlug: tenant.restaurantSlug,
        citySlug: tenant.citySlug,
        createdAt: (existingOrder.createdAt ?? new Date()).toISOString(),
        totalAmount: existingOrder.totalAmount,
        orderType: existingOrder.orderType,
        paymentMethod: existingOrder.paymentMethod,
        isDuplicate: true,
      };
    }

    const [restaurant] = await db.select({
      id: restaurants.id,
      citySlug: restaurants.citySlug,
      slug: restaurants.slug,
      isActive: restaurants.isActive,
      features: restaurants.features,
      paymentOptions: restaurants.paymentOptions,
      latitude: restaurants.latitude,
      longitude: restaurants.longitude,
      baseDeliveryFee: restaurants.baseDeliveryFee,
      baseDeliveryDistanceKm: restaurants.baseDeliveryDistanceKm,
      extraFeePerKm: restaurants.extraFeePerKm,
      maxDeliveryRadiusKm: restaurants.maxDeliveryRadiusKm,
    }).from(restaurants).where(and(
      eq(restaurants.id, verifiedRestaurantId),
      eq(restaurants.citySlug, request.route.citySlug),
      eq(restaurants.slug, request.route.restaurantSlug),
      eq(restaurants.isActive, true),
    )).limit(1);
    if (!restaurant) return fail("RESTAURANT_UNAVAILABLE", "This restaurant is not available for online ordering.");

    const features = restaurantFeaturesSchema.safeParse(restaurant.features);
    if (!features.success || !features.data.onlineStore) return fail("RESTAURANT_UNAVAILABLE", "This restaurant is not accepting website orders.");
    const availabilityByRestaurant = await getBatchStoreAvailability([{ id: restaurant.id, isActive: restaurant.isActive }]);
    const availability = availabilityByRestaurant.get(restaurant.id);
    if (!availability?.isOpen) return fail("STORE_CLOSED", "The restaurant is currently closed or paused.");

    const customer = request.customer;
    const paymentOptions = paymentOptionsSchema.safeParse(restaurant.paymentOptions);
    if (!paymentOptions.success) return fail("PAYMENT_UNAVAILABLE", "The restaurant payment settings are unavailable.");
    const paymentEnabled = {
      COD: paymentOptions.data.cashOnDelivery,
      JazzCash: paymentOptions.data.jazzCash.enabled,
      EasyPaisa: paymentOptions.data.easyPaisa.enabled,
      Bank: paymentOptions.data.bankTransfer.enabled,
    }[customer.paymentMethod];
    if (!paymentEnabled) return fail("PAYMENT_UNAVAILABLE", "That payment method is not available at this restaurant.");

    let tableContext: Awaited<ReturnType<typeof resolveTableQrContext>> = null;
    if (customer.orderType === "dine_in") {
      if (!request.qrToken) return fail("INVALID_TABLE_CONTEXT", "Scan this restaurant's active table QR code to place a dine-in order.");
      tableContext = await resolveTableQrContext(request.qrToken, request.route);
      if (!tableContext || tableContext.tenant.restaurantId !== verifiedRestaurantId) return fail("INVALID_TABLE_CONTEXT", "This table QR code is invalid or no longer active.");
    } else if (request.qrToken) {
      return fail("INVALID_TABLE_CONTEXT", "Table QR context is only valid for dine-in orders.");
    }

    if (customer.orderType === "delivery" && !features.data.delivery) return fail("INVALID_FULFILLMENT", "Delivery is not available at this restaurant.");
    if (customer.orderType === "pickup" && !features.data.pickup) return fail("INVALID_FULFILLMENT", "Pickup is not available at this restaurant.");
    if (customer.orderType === "dine_in" && (!features.data.dineIn || !features.data.qr)) return fail("INVALID_FULFILLMENT", "Dine-in ordering is not available at this restaurant.");

    const normalizedPhone = normalizePakistaniPhone(customer.customerPhone);
    const customerSession = await getCustomerSession();
    const customerAccountId = customerSession && customerSession.phone === canonicalPakistaniPhone(customer.customerPhone)
      ? customerSession.id
      : null;
    const blockedPhone = await db.query.customerPhoneBlocks.findFirst({
      where: and(eq(customerPhoneBlocks.restaurantId, verifiedRestaurantId), eq(customerPhoneBlocks.phone, normalizedPhone)),
      columns: { id: true },
    });
    if (blockedPhone) return fail("PHONE_BLOCKED", "Orders from this phone number are blocked. Please contact the restaurant.");

    const productIds = [...new Set(request.items.flatMap((line) => line.kind === "menu_item"
      ? [line.menuItemId, ...line.drinkAddons.map((addon) => addon.menuItemId)]
      : line.selections.flatMap((selection) => selection.menuItemId ? [selection.menuItemId] : [])))];
    const addOnIds = [...new Set(request.items.flatMap((line) => line.kind === "menu_item" ? line.addOnIds : []))];
    if (request.items.some((line) => line.kind === "menu_item" && line.addOnIds.length !== new Set(line.addOnIds).size)) {
      return fail("INVALID_SELECTION", "An item contains duplicate extras.");
    }

    const [products, variants, addOns, activeDeals] = await Promise.all([
      productIds.length
        ? db.select().from(menuItems).where(and(
            eq(menuItems.restaurantId, verifiedRestaurantId),
            inArray(menuItems.id, productIds),
            eq(menuItems.isAvailable, true),
            eq(menuItems.isArchived, false),
            exists(db.select({ id: categories.id }).from(categories).where(and(
              eq(categories.id, menuItems.categoryId), eq(categories.restaurantId, verifiedRestaurantId),
              eq(categories.isActive, true), eq(categories.isArchived, false),
            ))),
          ))
        : Promise.resolve([]),
      productIds.length ? db.select().from(itemVariants).where(inArray(itemVariants.menuItemId, productIds)) : Promise.resolve([]),
      addOnIds.length && productIds.length
        ? db.select().from(itemAddOns).where(and(inArray(itemAddOns.id, addOnIds), inArray(itemAddOns.menuItemId, productIds)))
        : Promise.resolve([]),
      request.items.some((line) => line.kind === "deal")
        ? db.select().from(deals).where(and(
            eq(deals.restaurantId, verifiedRestaurantId),
            inArray(deals.id, request.items.flatMap((line) => line.kind === "deal" ? [line.dealId] : [])),
            eq(deals.isActive, true),
            eq(deals.isArchived, false),
          ))
        : Promise.resolve([]),
    ]);
    const productById = new Map(products.map((product) => [product.id, product]));
    if (productById.size !== productIds.length) return fail("ITEM_UNAVAILABLE", "One or more selected menu items are unavailable at this restaurant.");
    const variantById = new Map(variants.map((variant) => [variant.id, variant]));
    const variantsByMenuItemId = new Map<string, (typeof variants)[number][]>();
    for (const variant of variants) variantsByMenuItemId.set(variant.menuItemId, [...(variantsByMenuItemId.get(variant.menuItemId) ?? []), variant]);
    const addOnById = new Map(addOns.map((addOn) => [addOn.id, addOn]));
    if (addOnById.size !== addOnIds.length) return fail("INVALID_SELECTION", "One or more selected extras are unavailable for that item.");

    const dealIds = [...new Set(request.items.flatMap((line) => line.kind === "deal" ? [line.dealId] : []))];
    const slots = dealIds.length
      ? await db.select().from(dealSlots).where(inArray(dealSlots.dealId, dealIds))
      : [];
    const categoryIds = [...new Set([
      ...products.map((product) => product.categoryId),
      ...slots.flatMap((slot) => slot.categoryId ? [slot.categoryId] : []),
    ])];
    const categoriesForTenant = categoryIds.length
      ? await db.select().from(categories).where(and(
          eq(categories.restaurantId, verifiedRestaurantId),
          inArray(categories.id, categoryIds),
          eq(categories.isActive, true),
        ))
      : [];
    const categoryById = new Map(categoriesForTenant.map((category) => [category.id, category]));
    if (products.some((product) => !categoryById.has(product.categoryId))) return fail("ITEM_UNAVAILABLE", "One or more selected menu items are unavailable at this restaurant.");
    const slotsByDeal = new Map<string, typeof slots>();
    for (const slot of slots) slotsByDeal.set(slot.dealId, [...(slotsByDeal.get(slot.dealId) ?? []), slot]);
    const dealsById = new Map(activeDeals.map((deal) => [deal.id, deal]));
    const now = new Date();
    for (const dealId of dealIds) {
      const deal = dealsById.get(dealId);
      if (!deal || (deal.validFrom && deal.validFrom > now) || (deal.validUntil && deal.validUntil < now) || !isSafeAmount(deal.dealPrice)) {
        return fail("DEAL_UNAVAILABLE", "One or more selected deals are no longer available.");
      }
    }

    const orderLines: PricedOrderLine[] = [];
    let subtotal = 0;
    let expectedPriceIndex = 0;
    for (const line of request.items) {
      if (line.kind === "deal") {
        const deal = dealsById.get(line.dealId);
        if (!deal) return fail("DEAL_UNAVAILABLE", "One or more selected deals are no longer available.");
        const verifiedSelections = validateDealSelection(line, slotsByDeal.get(deal.id) ?? [], productById, variantById, variantsByMenuItemId, categoryById);
        if (!verifiedSelections) return fail("INVALID_SELECTION", "A deal selection is no longer valid. Please choose the deal contents again.");
        const lineSubtotal = deal.dealPrice * line.quantity;
        if (!isSafeAmount(lineSubtotal)) return fail("INVALID_SELECTION", "The order total is too large to process.");
        if (deal.dealPrice !== request.expectedUnitPrices[expectedPriceIndex]) return fail("PRICE_CHANGED", `The price for ${deal.name} has changed. Review your bucket and try again.`);
        expectedPriceIndex += 1;
        subtotal += lineSubtotal;
        orderLines.push({
          menuItemId: null,
          variantId: null,
          itemName: `[DEAL] ${deal.name}`,
          variantName: deal.eventLabel ?? "Combo Offer",
          quantity: line.quantity,
          unitPrice: deal.dealPrice,
          subtotal: lineSubtotal,
          selectedAddOns: null,
          specialInstructions: null,
          dealSelections: verifiedSelections,
        });
        continue;
      }

      const product = productById.get(line.menuItemId);
      if (!product) return fail("ITEM_UNAVAILABLE", "One or more selected menu items are unavailable at this restaurant.");
      if (!isSafeAmount(product.basePrice)) return fail("ITEM_UNAVAILABLE", `${product.name} has invalid pricing configured.`);
      const configuredVariants = variantsByMenuItemId.get(product.id) ?? [];
      const productVariants = configuredVariants.filter((variant) => variant.isAvailable !== false && !variant.isArchived);
      if (configuredVariants.length > 0 && productVariants.length === 0) return fail("ITEM_UNAVAILABLE", `${product.name} has no available options right now.`);
      let variant: typeof itemVariants.$inferSelect | undefined;
      if (line.variantId) {
        variant = variantById.get(line.variantId);
        if (!variant || variant.menuItemId !== product.id || variant.isAvailable === false || variant.isArchived) return fail("INVALID_SELECTION", `A selected option for ${product.name} is no longer available.`);
        if (!isSafeAmount(variant.price)) return fail("ITEM_UNAVAILABLE", `${product.name} has invalid option pricing configured.`);
      } else if (configuredVariants.length > 0) {
        return fail("INVALID_SELECTION", `Choose an available option for ${product.name}.`);
      }
      let unitPrice = variant?.price ?? product.basePrice;
      const selectedAddOns: { id: string; name: string; price: number }[] = [];
      for (const addOnId of line.addOnIds) {
        const addOn = addOnById.get(addOnId);
        if (!addOn || addOn.menuItemId !== product.id || addOn.isAvailable === false || addOn.isArchived) return fail("INVALID_SELECTION", `A selected extra for ${product.name} is no longer available.`);
        if (!isSafeAmount(addOn.price)) return fail("ITEM_UNAVAILABLE", `${product.name} has invalid extra pricing configured.`);
        unitPrice += addOn.price;
        selectedAddOns.push({ id: addOn.id, name: addOn.name, price: addOn.price });
      }
      const lineSubtotal = unitPrice * line.quantity;
      if (!isSafeAmount(unitPrice) || !isSafeAmount(lineSubtotal)) return fail("INVALID_SELECTION", "The order total is too large to process.");
      if (unitPrice !== request.expectedUnitPrices[expectedPriceIndex]) return fail("PRICE_CHANGED", `The price for ${product.name} has changed. Review your bucket and try again.`);
      expectedPriceIndex += 1;
      subtotal += lineSubtotal;
      orderLines.push({
        menuItemId: product.id,
        variantId: variant?.id ?? null,
        itemName: product.name,
        variantName: variant?.name ?? null,
        quantity: line.quantity,
        unitPrice,
        subtotal: lineSubtotal,
        selectedAddOns: selectedAddOns.length ? selectedAddOns : null,
        specialInstructions: line.specialInstructions ?? null,
        dealSelections: null,
      });

      if (line.drinkAddons.length && !canShowDrinkUpsell({ isDrink: product.tags?.isDrink, isSweet: product.tags?.isSweet })) {
        return fail("INVALID_SELECTION", "Drink add-ons are not available for this product.");
      }
      for (const selection of line.drinkAddons) {
        const drink = productById.get(selection.menuItemId);
        if (!drink || drink.id === product.id || drink.restaurantId !== verifiedRestaurantId || drink.tags?.isDrink !== true) {
          return fail("INVALID_SELECTION", "A selected drink is not available at this restaurant.");
        }
        const drinkVariants = variantsByMenuItemId.get(drink.id) ?? [];
        const availableDrinkVariants = drinkVariants.filter((candidate) => candidate.isAvailable !== false && !candidate.isArchived);
        if (drinkVariants.length > 0 && availableDrinkVariants.length === 0) return fail("ITEM_UNAVAILABLE", `${drink.name} has no available options right now.`);
        let drinkVariant: typeof itemVariants.$inferSelect | undefined;
        if (selection.variantId) {
          drinkVariant = variantById.get(selection.variantId);
          if (!drinkVariant || drinkVariant.menuItemId !== drink.id || drinkVariant.isAvailable === false || drinkVariant.isArchived) {
            return fail("INVALID_SELECTION", `A selected option for ${drink.name} is no longer available.`);
          }
        } else if (drinkVariants.length > 0) {
          return fail("INVALID_SELECTION", `Choose an available option for ${drink.name}.`);
        }
        const drinkPrice = drinkVariant?.price ?? drink.basePrice;
        const drinkSubtotal = drinkPrice * selection.quantity;
        if (!isSafeAmount(drinkPrice) || !isSafeAmount(drinkSubtotal)) return fail("ITEM_UNAVAILABLE", `${drink.name} has invalid pricing configured.`);
        subtotal += drinkSubtotal;
        orderLines.push({
          menuItemId: drink.id,
          variantId: drinkVariant?.id ?? null,
          itemName: drink.name,
          variantName: drinkVariant?.name ?? null,
          quantity: selection.quantity,
          unitPrice: drinkPrice,
          subtotal: drinkSubtotal,
          selectedAddOns: null,
          specialInstructions: null,
          dealSelections: null,
        });
      }
    }
    if (!isSafeAmount(subtotal)) return fail("INVALID_SELECTION", "The order total is too large to process.");

    let deliveryFee = 0;
    let deliveryDistanceKm: number | null = null;
    let deliveryLatitude: string | null = null;
    let deliveryLongitude: string | null = null;
    let deliveryAddress: string | null = null;
    if (customer.orderType === "delivery") {
      if (!features.data.delivery) return fail("INVALID_FULFILLMENT", "Delivery is not available at this restaurant.");
      if (!customer.deliveryAddress) return fail("DELIVERY_UNAVAILABLE", "Enter the delivery address.");
      if (!isSafeAmount(restaurant.baseDeliveryFee) || restaurant.baseDeliveryFee < 0) return fail("DELIVERY_UNAVAILABLE", "Delivery pricing is not configured correctly.");
      deliveryFee = restaurant.baseDeliveryFee;
      if (customer.latitude !== undefined && customer.longitude !== undefined) {
        const distance = calculateDistanceKm(
          customer.latitude,
          customer.longitude,
          Number(restaurant.latitude),
          Number(restaurant.longitude),
        );
        const maxRadius = Number(restaurant.maxDeliveryRadiusKm);
        const baseDistance = Number(restaurant.baseDeliveryDistanceKm);
        if (!Number.isFinite(distance) || !Number.isFinite(maxRadius) || maxRadius <= 0 || !Number.isFinite(baseDistance) || baseDistance < 0 || !isSafeAmount(restaurant.extraFeePerKm)) return fail("DELIVERY_UNAVAILABLE", "Delivery settings are not valid for this restaurant.");
        if (distance > maxRadius) return fail("OUTSIDE_DELIVERY_RADIUS", "The delivery address is outside this restaurant's delivery area.");
        deliveryFee = calculateDeliveryFeeFromHundredths(distance, restaurant.baseDeliveryFee, baseDistance, restaurant.extraFeePerKm);
        if (!isSafeAmount(deliveryFee)) return fail("DELIVERY_UNAVAILABLE", "The delivery fee could not be calculated.");
        deliveryDistanceKm = Number(distance.toFixed(2));
        deliveryLatitude = customer.latitude.toFixed(7);
        deliveryLongitude = customer.longitude.toFixed(7);
      }
      deliveryAddress = customer.deliveryAddress;
    } else if (customer.orderType === "pickup") {
      if (!features.data.pickup) return fail("INVALID_FULFILLMENT", "Pickup is not available at this restaurant.");
    } else if (!features.data.dineIn || !features.data.qr || !tableContext) {
      return fail("INVALID_TABLE_CONTEXT", "Dine-in ordering requires a valid active table QR code.");
    }

    let discountAmount = 0;
    let couponCode: string | null = null;
    let couponId: string | null = null;
    if (customer.couponCode) {
      const normalizedCode = customer.couponCode.toUpperCase();
      const [coupon] = await db.select().from(coupons).where(and(
        eq(coupons.restaurantId, verifiedRestaurantId),
        eq(coupons.code, normalizedCode),
        eq(coupons.isActive, true),
      )).limit(1);
      if (!coupon || (coupon.validFrom && coupon.validFrom > now) || (coupon.validUntil && coupon.validUntil < now) || (coupon.maxUses !== null && coupon.usedCount >= coupon.maxUses) || (coupon.minOrderAmount !== null && subtotal < coupon.minOrderAmount)) {
        return fail("INVALID_COUPON", "This coupon is invalid, expired, or no longer available for this order.");
      }
      couponSnapshot = coupon;
      const applicableIds = Array.isArray(coupon.applicableItemIds) ? coupon.applicableItemIds : null;
      const eligibleSubtotal = orderLines.reduce((total, line) =>
        applicableIds?.length && (!line.menuItemId || !applicableIds.includes(line.menuItemId))
          ? total
          : total + line.subtotal, 0);
      discountAmount = calculateDiscount(coupon, eligibleSubtotal);
      couponCode = coupon.code;
      couponId = coupon.id;
    }

    const totalAmount = subtotal + deliveryFee - discountAmount;
    if (!isSafeAmount(totalAmount)) return fail("INVALID_SELECTION", "The order total could not be calculated.");
    const orderId = `CC-${Date.now().toString().slice(-4)}${randomBytes(2).toString("hex").toUpperCase()}`;
    const trackingToken = randomUUID();
    const createdAt = new Date();
    const source = customer.orderType === "dine_in" ? "qr" as const : "website" as const;

    await db.transaction(async (tx) => {
      const revalidationTime = new Date();
      await shareStorefrontSettings(tx, verifiedRestaurantId);

      const [currentRestaurant] = await tx.select({
        id: restaurants.id,
        citySlug: restaurants.citySlug,
        slug: restaurants.slug,
        isActive: restaurants.isActive,
        features: restaurants.features,
        paymentOptions: restaurants.paymentOptions,
        latitude: restaurants.latitude,
        longitude: restaurants.longitude,
        baseDeliveryFee: restaurants.baseDeliveryFee,
        baseDeliveryDistanceKm: restaurants.baseDeliveryDistanceKm,
        extraFeePerKm: restaurants.extraFeePerKm,
        maxDeliveryRadiusKm: restaurants.maxDeliveryRadiusKm,
      }).from(restaurants).where(eq(restaurants.id, verifiedRestaurantId)).for("share").limit(1);
      if (!currentRestaurant || !sameValues(
        [currentRestaurant.citySlug, currentRestaurant.slug, currentRestaurant.isActive, currentRestaurant.features, currentRestaurant.paymentOptions, currentRestaurant.latitude, currentRestaurant.longitude, currentRestaurant.baseDeliveryFee, currentRestaurant.baseDeliveryDistanceKm, currentRestaurant.extraFeePerKm, currentRestaurant.maxDeliveryRadiusKm],
        [restaurant.citySlug, restaurant.slug, restaurant.isActive, restaurant.features, restaurant.paymentOptions, restaurant.latitude, restaurant.longitude, restaurant.baseDeliveryFee, restaurant.baseDeliveryDistanceKm, restaurant.extraFeePerKm, restaurant.maxDeliveryRadiusKm],
      )) throw new Error("CHECKOUT_STALE_STATE");
      if (!currentRestaurant.isActive) throw new Error("CHECKOUT_STALE_STATE");

      const [currentCity] = await tx.select({ isActive: cities.isActive }).from(cities)
        .where(eq(cities.slug, request.route.citySlug)).for("share").limit(1);
      if (!currentCity?.isActive) throw new Error("CHECKOUT_STALE_STATE");

      const currentAvailabilitySettings = await tx.select({ key: tenantSettings.key, value: tenantSettings.value })
        .from(tenantSettings)
        .where(and(
          eq(tenantSettings.restaurantId, verifiedRestaurantId),
          inArray(tenantSettings.key, ["is_store_open", "store_pause_until", "business_hours"]),
        )).for("share");
      const currentAvailability = resolveStoreAvailability(
        new Map(currentAvailabilitySettings.map(({ key, value }) => [key, value])),
        currentRestaurant.isActive,
        revalidationTime,
      );
      if (!currentAvailability.isOpen) throw new Error("CHECKOUT_STORE_CLOSED");

      const currentProducts = productIds.length
        ? await tx.select({ id: menuItems.id, restaurantId: menuItems.restaurantId, name: menuItems.name, categoryId: menuItems.categoryId, basePrice: menuItems.basePrice, isAvailable: menuItems.isAvailable, isArchived: menuItems.isArchived, tags: menuItems.tags })
            .from(menuItems).where(and(eq(menuItems.restaurantId, verifiedRestaurantId), inArray(menuItems.id, productIds))).for("share")
        : [];
      if (currentProducts.length !== products.length || currentProducts.some((current) => {
        const before = productById.get(current.id);
        return !before || !current.isAvailable || current.isArchived || !sameValues(
          [current.restaurantId, current.name, current.categoryId, current.basePrice, current.isAvailable, current.isArchived, current.tags],
          [before.restaurantId, before.name, before.categoryId, before.basePrice, before.isAvailable, before.isArchived, before.tags],
        );
      })) throw new Error("CHECKOUT_STALE_STATE");

      const currentCategories = categoryIds.length
        ? await tx.select({ id: categories.id, restaurantId: categories.restaurantId, isActive: categories.isActive, isArchived: categories.isArchived })
            .from(categories).where(and(eq(categories.restaurantId, verifiedRestaurantId), inArray(categories.id, categoryIds))).for("share")
        : [];
      if (currentCategories.length !== categoryIds.length || currentCategories.some((category) => !category.isActive || category.isArchived)) {
        throw new Error("CHECKOUT_STALE_STATE");
      }

      const selectedVariantIds = [...new Set(request.items.flatMap((line) => line.kind === "menu_item"
        ? [line.variantId, ...line.drinkAddons.map((addon) => addon.variantId)].filter((id): id is string => Boolean(id))
        : line.selections.flatMap((selection) => selection.variantId ? [selection.variantId] : [])))];
      const currentVariants = selectedVariantIds.length
        ? await tx.select({ id: itemVariants.id, menuItemId: itemVariants.menuItemId, name: itemVariants.name, price: itemVariants.price, isAvailable: itemVariants.isAvailable, isArchived: itemVariants.isArchived })
            .from(itemVariants).where(inArray(itemVariants.id, selectedVariantIds)).for("share")
        : [];
      if (currentVariants.length !== selectedVariantIds.length || currentVariants.some((current) => {
        const before = variantById.get(current.id);
        return !before || current.isAvailable === false || current.isArchived || !sameValues(
          [current.menuItemId, current.name, current.price, current.isAvailable, current.isArchived],
          [before.menuItemId, before.name, before.price, before.isAvailable, before.isArchived],
        );
      })) throw new Error("CHECKOUT_STALE_STATE");

      const currentAddOns = addOnIds.length
        ? await tx.select({ id: itemAddOns.id, menuItemId: itemAddOns.menuItemId, name: itemAddOns.name, price: itemAddOns.price, isAvailable: itemAddOns.isAvailable, isArchived: itemAddOns.isArchived })
            .from(itemAddOns).where(and(inArray(itemAddOns.id, addOnIds), inArray(itemAddOns.menuItemId, productIds))).for("share")
        : [];
      if (currentAddOns.length !== addOnIds.length || currentAddOns.some((current) => {
        const before = addOnById.get(current.id);
        return !before || current.isAvailable === false || current.isArchived || !sameValues(
          [current.menuItemId, current.name, current.price, current.isAvailable, current.isArchived],
          [before.menuItemId, before.name, before.price, before.isAvailable, before.isArchived],
        );
      })) throw new Error("CHECKOUT_STALE_STATE");

      if (dealIds.length) {
        const currentDeals = await tx.select().from(deals).where(and(
          eq(deals.restaurantId, verifiedRestaurantId), inArray(deals.id, dealIds),
        )).for("update");
        if (currentDeals.length !== dealIds.length || currentDeals.some((current) => {
          const before = dealsById.get(current.id);
          return !before || !current.isActive || current.isArchived ||
            (current.validFrom !== null && current.validFrom > revalidationTime) ||
            (current.validUntil !== null && current.validUntil < revalidationTime) ||
            !sameValues([current.name, current.dealPrice, current.eventLabel, current.validFrom, current.validUntil, current.isActive, current.isArchived],
              [before.name, before.dealPrice, before.eventLabel, before.validFrom, before.validUntil, before.isActive, before.isArchived]);
        })) throw new Error("CHECKOUT_STALE_STATE");

        const currentSlots = await tx.select().from(dealSlots).where(inArray(dealSlots.dealId, dealIds)).orderBy(dealSlots.id).for("share");
        const previousSlots = [...slots].sort((a, b) => a.id.localeCompare(b.id));
        if (currentSlots.length !== previousSlots.length || currentSlots.some((current, index) => {
          const before = previousSlots[index];
          return !before || !sameValues(
            [current.id, current.dealId, current.slotName, current.quantity, current.menuItemId, current.categoryId, current.isTextOnly, current.requiredVariantName, current.fallbackDisplayName, current.fallbackUnitPrice],
            [before.id, before.dealId, before.slotName, before.quantity, before.menuItemId, before.categoryId, before.isTextOnly, before.requiredVariantName, before.fallbackDisplayName, before.fallbackUnitPrice],
          );
        })) throw new Error("CHECKOUT_STALE_STATE");
      }

      if (couponId && couponSnapshot) {
        const [currentCoupon] = await tx.select().from(coupons).where(and(
          eq(coupons.id, couponId), eq(coupons.restaurantId, verifiedRestaurantId),
        )).for("update").limit(1);
        if (!currentCoupon || !currentCoupon.isActive ||
          (currentCoupon.validFrom && currentCoupon.validFrom > revalidationTime) ||
          (currentCoupon.validUntil && currentCoupon.validUntil < revalidationTime) ||
          (currentCoupon.minOrderAmount !== null && subtotal < currentCoupon.minOrderAmount) ||
          !sameValues(
            [currentCoupon.code, currentCoupon.discountType, currentCoupon.discountValue, currentCoupon.minOrderAmount, currentCoupon.maxUses, currentCoupon.validFrom, currentCoupon.validUntil, currentCoupon.applicableItemIds, currentCoupon.isActive],
            [couponSnapshot.code, couponSnapshot.discountType, couponSnapshot.discountValue, couponSnapshot.minOrderAmount, couponSnapshot.maxUses, couponSnapshot.validFrom, couponSnapshot.validUntil, couponSnapshot.applicableItemIds, couponSnapshot.isActive],
          )) throw new Error("CHECKOUT_COUPON_UNAVAILABLE");
      }

      let tableSessionId: string | null = null;
      let batchNumber = 1;
      if (tableContext) {
        const [table] = await tx.select({ id: restaurantTables.id, name: restaurantTables.name }).from(restaurantTables).where(and(
          eq(restaurantTables.id, tableContext.tableId),
          eq(restaurantTables.restaurantId, verifiedRestaurantId),
          eq(restaurantTables.isActive, true),
          eq(restaurantTables.qrToken, request.qrToken!),
        )).for("update");
        if (!table || table.name !== tableContext.tableName) throw new Error("INVALID_TABLE_CONTEXT");
        const [activeSession] = await tx.select({ id: restaurantTableSessions.id }).from(restaurantTableSessions).where(and(
          eq(restaurantTableSessions.restaurantId, verifiedRestaurantId),
          eq(restaurantTableSessions.tableId, table.id),
          eq(restaurantTableSessions.isOpen, true),
        )).limit(1).for("update");
        if (activeSession) {
          tableSessionId = activeSession.id;
          const [previousBatch] = await tx.select({ maxBatch: sql<number>`coalesce(max(${orders.batchNumber}), 0)::int` }).from(orders)
            .where(and(eq(orders.restaurantId, verifiedRestaurantId), eq(orders.tableSessionId, tableSessionId)));
          batchNumber = previousBatch.maxBatch + 1;
        } else {
          const [createdSession] = await tx.insert(restaurantTableSessions).values({
            restaurantId: verifiedRestaurantId,
            tableId: table.id,
          }).returning({ id: restaurantTableSessions.id });
          if (!createdSession) throw new Error("TABLE_SESSION_CREATE_FAILED");
          tableSessionId = createdSession.id;
        }
      }
      if (couponId) {
        const couponUseTime = new Date();
        const updated = await tx.update(coupons)
          .set({ usedCount: sql`${coupons.usedCount} + 1` })
          .where(and(
            eq(coupons.id, couponId),
            eq(coupons.restaurantId, verifiedRestaurantId),
            eq(coupons.isActive, true),
            sql`(${coupons.maxUses} IS NULL OR ${coupons.usedCount} < ${coupons.maxUses})`,
            or(isNull(coupons.validFrom), lte(coupons.validFrom, couponUseTime)),
            or(isNull(coupons.validUntil), gte(coupons.validUntil, couponUseTime)),
          ))
          .returning({ id: coupons.id });
        if (!updated.length) throw new Error("CHECKOUT_COUPON_UNAVAILABLE");
      }

      const commitValidationTime = new Date();
      if (!resolveStoreAvailability(
        new Map(currentAvailabilitySettings.map(({ key, value }) => [key, value])),
        currentRestaurant.isActive,
        commitValidationTime,
      ).isOpen) throw new Error("CHECKOUT_STORE_CLOSED");
      if ([...dealsById.values()].some((deal) =>
        (deal.validFrom && deal.validFrom > commitValidationTime) ||
        (deal.validUntil && deal.validUntil < commitValidationTime),
      )) throw new Error("CHECKOUT_STALE_STATE");
      if (couponSnapshot && (
        (couponSnapshot.validFrom && couponSnapshot.validFrom > commitValidationTime) ||
        (couponSnapshot.validUntil && couponSnapshot.validUntil < commitValidationTime)
      )) throw new Error("CHECKOUT_COUPON_UNAVAILABLE");

      await tx.insert(orders).values({
        id: orderId,
        restaurantId: verifiedRestaurantId,
        trackingToken,
        customerName: customer.customerName,
        customerPhone: normalizedPhone,
        customerAccountId,
        orderType: customer.orderType,
        tableId: tableContext?.tableId ?? null,
        tableSessionId,
        batchNumber,
        tableNumber: tableContext?.tableName ?? null,
        deliveryAddress,
        deliveryNotes: customer.deliveryNotes ?? null,
        latitude: customer.orderType === "delivery" ? customer.latitude ?? null : null,
        longitude: customer.orderType === "delivery" ? customer.longitude ?? null : null,
        deliveryLatitude,
        deliveryLongitude,
        deliveryDistanceKm: deliveryDistanceKm === null ? null : deliveryDistanceKm.toFixed(2),
        paymentMethod: customer.paymentMethod,
        paymentStatus: "unpaid",
        status: "pending",
        source,
        subtotal,
        deliveryFee,
        discountAmount,
        couponCode,
        totalAmount,
        idempotencyKey: tenantIdempotencyKey,
        createdAt,
      });
      if (customer.marketingOptIn) {
        const consentAt = new Date();
        await tx.insert(whatsappMarketingPreferences).values({ restaurantId: verifiedRestaurantId, phone: normalizedPhone, optedIn: true, optedInAt: consentAt, optedOutAt: null, updatedAt: consentAt })
          .onConflictDoUpdate({ target: [whatsappMarketingPreferences.restaurantId, whatsappMarketingPreferences.phone], set: { optedIn: true, optedInAt: consentAt, optedOutAt: null, updatedAt: consentAt } });
      }
      if (request.legalAccepted && checkoutLegalKeys.length) {
        await recordPublishedLegalAcceptances(tx, { keys: checkoutLegalKeys.filter((key) => key !== "privacy"), context: "checkout", action: "accepted", subjectId: `order:${orderId}`, orderId, customerAccountId });
        await recordPublishedLegalAcceptances(tx, { keys: checkoutLegalKeys.filter((key) => key === "privacy"), context: "checkout", action: "acknowledged", subjectId: `order:${orderId}`, orderId, customerAccountId });
      }
      await tx.insert(orderItems).values(orderLines.map((line) => ({ ...line, orderId })));
      await tx.insert(orderStatusHistory).values({ orderId, fromStatus: null, toStatus: "pending", source, changedBy: null });
    });

    revalidatePath("/admin/orders");
    if (request.analytics) after(async () => {
      try {
        await recordAuthoritativeOrderAnalytics({ orderId, restaurantId: verifiedRestaurantId, citySlug: tenant.citySlug, visitorId: request.analytics!.visitorId, sessionId: request.analytics!.sessionId, source: request.analytics!.source, campaignId: request.analytics!.campaignId, occurredAt: createdAt });
      } catch (error) {
        console.warn("[analytics] authoritative order event failed", error instanceof Error ? error.message : "unknown error");
      }
    });
    return {
      success: true,
      orderNumber: orderId,
      trackingToken,
      restaurantName: tenant.restaurantName,
      restaurantSlug: tenant.restaurantSlug,
      citySlug: tenant.citySlug,
      createdAt: createdAt.toISOString(),
      totalAmount,
      orderType: customer.orderType,
      paymentMethod: customer.paymentMethod,
    };
  } catch (error: unknown) {
    if (error instanceof Error && error.message === "CHECKOUT_COUPON_UNAVAILABLE") {
      return fail("INVALID_COUPON", "This coupon is no longer available for this order.");
    }
    if (error instanceof Error && error.message === "CHECKOUT_STORE_CLOSED") {
      return fail("STORE_CLOSED", "The restaurant is currently closed or paused.");
    }
    if (error instanceof Error && error.message === "CHECKOUT_STALE_STATE") {
      return fail("ORDER_STATE_CHANGED", "This order changed while you were checking out. Please review your basket and try again.");
    }
    if (error instanceof Error && error.message === "INVALID_TABLE_CONTEXT") {
      return fail("INVALID_TABLE_CONTEXT", "This table QR code is invalid or no longer active.");
    }
    if (isUniqueViolation(error) && restaurantId && scopedIdempotencyKey) {
      try {
        const existingOrder = await db.query.orders.findFirst({
          where: and(eq(orders.restaurantId, restaurantId), eq(orders.idempotencyKey, scopedIdempotencyKey)),
          columns: { id: true, trackingToken: true, createdAt: true, totalAmount: true, orderType: true, paymentMethod: true },
        });
        if (existingOrder) {
          if (!publicTenant) return fail("RESTAURANT_UNAVAILABLE", "This restaurant is not available for online ordering.");
          return {
            success: true,
            orderNumber: existingOrder.id,
            trackingToken: existingOrder.trackingToken,
            restaurantName: publicTenant.restaurantName,
            restaurantSlug: publicTenant.restaurantSlug,
            citySlug: publicTenant.citySlug,
            createdAt: (existingOrder.createdAt ?? new Date()).toISOString(),
            totalAmount: existingOrder.totalAmount,
            orderType: existingOrder.orderType,
            paymentMethod: existingOrder.paymentMethod,
            isDuplicate: true,
          };
        }
      } catch {
        // Return the standard safe order failure if duplicate recovery cannot read the database.
      }
    }
    console.error("Checkout order creation failed.");
    return fail("ORDER_FAILED", "We could not place your order. Please review it and try again.");
  }
}

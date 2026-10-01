import { and, count, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/database/db";
import { activityLog, categories, menuItems, restaurants, restaurantTables, tenantSettings, users } from "@/database/schema";
import { restaurantFeaturesSchema } from "@/lib/restaurant-features";
import { paymentOptionsSchema } from "@/lib/validations/restaurant-profile";
import { businessHoursSchema } from "@/lib/store-hours";

export type ReadinessStatus = "ready" | "blocked" | "warning";
export type ReadinessSeverity = "blocker" | "warning";
export type ReadinessTarget = "profile" | "capabilities" | "fulfillment" | "payments" | "admins" | "menu" | "tables" | "commercial";
export type ReadinessCheckCode =
  | "MISSING_NAME" | "MISSING_SLUG" | "MISSING_CITY" | "MISSING_CONTACT" | "MISSING_LOCATION"
  | "MISSING_ADMIN" | "INVALID_ADMIN_LINK" | "MISSING_LOGO" | "MISSING_BANNER" | "WEAK_DESCRIPTION"
  | "MISSING_MENU" | "MISSING_HOURS" | "MISSING_PAYMENT" | "INVALID_PAYMENT_DETAILS"
  | "PICKUP_CONFIGURED" | "MISSING_PROFILE_MEDIA" | "MISSING_SOCIAL_LINKS"
  | "MISSING_DELIVERY_LOCATION" | "INVALID_DELIVERY_RADIUS" | "INVALID_DELIVERY_FEE"
  | "INVALID_DELIVERY_DISTANCE"
  | "MISSING_DINE_IN_TABLE" | "MISSING_QR_SETUP" | "INVALID_CAPABILITIES" | "INVALID_COMMISSION" | "INVALID_PLAN"
  | "INVALID_LEGACY_CONFIG";

export type ReadinessCheck = {
  code: ReadinessCheckCode;
  status: "pass" | ReadinessSeverity;
  severity: ReadinessSeverity | null;
  title: string;
  description: string;
  target: ReadinessTarget | null;
};

export type RestaurantReadiness = {
  status: ReadinessStatus;
  blockers: ReadinessCheck[];
  warnings: ReadinessCheck[];
  checks: ReadinessCheck[];
  model: "listing" | "digital" | "commerce";
};

export type ReadinessInput = {
  name: string;
  slug: string;
  citySlug: string;
  isActive: boolean;
  contactPhone: string | null;
  phoneNumber: string | null;
  headline: string | null;
  description: string | null;
  location: string | null;
  logoUrl: string | null;
  bannerUrl: string | null;
  latitude: string;
  longitude: string;
  baseDeliveryFee: number;
  baseDeliveryDistanceKm: string;
  extraFeePerKm: number;
  maxDeliveryRadiusKm: string;
  commissionRate: string;
  fixedFeePerOrder: number;
  subscriptionTier: string;
  features: unknown;
  paymentOptions: unknown;
  menuImageCount: number;
  hasSocialLinks: boolean;
  activeAdminCount: number;
  linkedAdminCount: number;
  orderableMenuItemCount: number;
  activeTableCount: number;
  qrReadyTableCount: number;
  businessHoursValue: string | null;
};

function check(code: ReadinessCheckCode, severity: ReadinessSeverity | null, title: string, description: string, target: ReadinessTarget | null): ReadinessCheck {
  return { code, status: severity ?? "pass", severity, title, description, target };
}

function nonEmpty(value: string | null | undefined) { return !!value?.trim(); }

/** The only readiness evaluator used by Super Admin surfaces and activation guards. */
export function evaluateRestaurantReadiness(input: ReadinessInput): RestaurantReadiness {
  const checks: ReadinessCheck[] = [];
  const add = (item: ReadinessCheck) => checks.push(item);
  const featuresResult = restaurantFeaturesSchema.safeParse(input.features);
  const paymentsResult = paymentOptionsSchema.safeParse(input.paymentOptions);
  const rawFeatures = input.features;
  const featureKeys = ["onlineStore", "delivery", "pickup", "dineIn", "qr", "whatsapp"];
  const hasCompleteFeatureConfig = typeof rawFeatures === "object" && rawFeatures !== null && !Array.isArray(rawFeatures) && featureKeys.every((key) => typeof Reflect.get(rawFeatures, key) === "boolean");
  const legacyInvalid = !featuresResult.success || !hasCompleteFeatureConfig;
  const invalidPaymentDetails = paymentsResult.success ? null : paymentsResult.error.issues[0]?.message ?? "Review the restaurant payment settings.";
  const features = featuresResult.success ? featuresResult.data : null;
  const payments = paymentsResult.success ? paymentsResult.data : null;
  const model = !features || !features.onlineStore ? "listing" : features.delivery ? "commerce" : "digital";

  add(check("MISSING_NAME", nonEmpty(input.name) && input.name.trim().length >= 2 ? null : "blocker", "Restaurant name", "Add a restaurant name with at least two characters.", "profile"));
  add(check("MISSING_SLUG", /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.slug.trim()) ? null : "blocker", "Public URL", "Add a valid lowercase URL slug for the restaurant storefront.", "profile"));
  add(check("MISSING_CITY", /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.citySlug.trim()) ? null : "blocker", "City assignment", "Assign this restaurant to a valid city marketplace slug.", "profile"));
  add(check("MISSING_CONTACT", nonEmpty(input.contactPhone) || nonEmpty(input.phoneNumber) ? null : "blocker", "Contact phone", "Add a customer-facing contact phone number.", "profile"));
  add(check("MISSING_LOCATION", nonEmpty(input.location) ? null : "blocker", "Restaurant address", "Add the public restaurant address or location description.", "profile"));
  add(check("MISSING_ADMIN", input.activeAdminCount > 0 ? null : "blocker", "Active restaurant admin", "Enable at least one admin account linked to this restaurant.", "admins"));
  if (input.linkedAdminCount > input.activeAdminCount) add(check("INVALID_ADMIN_LINK", null, "Admin access", "Disabled admin accounts exist; at least one active admin is still required.", "admins"));
  add(check("MISSING_LOGO", nonEmpty(input.logoUrl) ? null : "warning", "Restaurant logo", "Add a logo to improve recognition in marketplace listings.", "profile"));
  add(check("MISSING_BANNER", nonEmpty(input.bannerUrl) ? null : "warning", "Profile banner", "A banner is optional but helps complete the restaurant profile.", "profile"));
  const description = input.description?.trim() ?? "";
  add(check("WEAK_DESCRIPTION", description.length >= 30 ? null : "warning", "Restaurant description", "Add a short description (around 30 characters or more) for the public profile.", "profile"));
  add(check("MISSING_SOCIAL_LINKS", input.hasSocialLinks ? null : "warning", "Social links", "Add at least one social link if the restaurant uses public social profiles.", "profile"));
  if (!input.menuImageCount) add(check("MISSING_PROFILE_MEDIA", "warning", "Menu or gallery images", "Add profile/menu images when available; these are optional and do not block a listing.", "profile"));
  if (legacyInvalid) add(check("INVALID_LEGACY_CONFIG", "blocker", "Legacy configuration needs review", "Capabilities or payment settings do not match the current schema. Review the configuration before activation; readiness cannot safely be inferred.", "capabilities"));
  if (invalidPaymentDetails) add(check("INVALID_PAYMENT_DETAILS", "blocker", "Payment configuration needs review", invalidPaymentDetails, "payments"));
  const commission = Number(input.commissionRate);
  add(check("INVALID_COMMISSION", Number.isFinite(commission) && commission >= 0 && commission <= 100 && Number.isInteger(input.fixedFeePerOrder) && input.fixedFeePerOrder >= 0 ? null : "blocker", "Commission and fixed fee", "Set a commission from 0–100% and a non-negative fixed fee per order.", "commercial"));
  add(check("INVALID_PLAN", ["starter", "pro", "enterprise"].includes(input.subscriptionTier) ? null : "blocker", "Subscription tier", "Choose a supported subscription tier.", "commercial"));

  if (features) {
    const hasOrderMode = features.delivery || features.pickup || features.dineIn || features.qr;
    if (hasOrderMode && !features.onlineStore) add(check("INVALID_CAPABILITIES", "blocker", "Inconsistent ordering capabilities", "Delivery, pickup, dine-in, or QR is enabled while the online storefront is disabled.", "capabilities"));
    if (features.qr && !features.dineIn) add(check("INVALID_CAPABILITIES", "blocker", "Inconsistent QR capability", "QR ordering requires dine-in in the current table QR flow.", "capabilities"));
    if (features.onlineStore && !hasOrderMode) add(check("INVALID_CAPABILITIES", "warning", "No order mode enabled", "The online storefront is on, but no pickup, dine-in, delivery, or QR order mode is enabled.", "capabilities"));
    const commerceEnabled = features.onlineStore && hasOrderMode;
    if (commerceEnabled) {
      add(check("MISSING_MENU", input.orderableMenuItemCount > 0 ? null : "blocker", "Orderable menu item", "Online ordering is enabled but there is no available item in an active category with a valid price/variant.", "menu"));
      const hours = input.businessHoursValue ? (() => { try { return businessHoursSchema.safeParse(JSON.parse(input.businessHoursValue)); } catch { return null; } })() : null;
      if (!hours?.success) add(check("MISSING_HOURS", "warning", "Business hours", "Scheduled hours are not configured or need review. Manual store open/close remains available.", "fulfillment"));
      else if (hours.data.enabled && !Object.values(hours.data.days).some((day) => day.enabled)) add(check("MISSING_HOURS", "blocker", "No ordering hours", "Scheduled hours are enabled but no day is open. Enable at least one day or turn scheduling off for manual availability.", "fulfillment"));
      else add(check("MISSING_HOURS", null, "Business hours", "Business-hours configuration is usable.", "fulfillment"));
      if (features.pickup) add(check("PICKUP_CONFIGURED", null, "Pickup", "Pickup is enabled; the current platform has no separate pickup configuration to complete.", "fulfillment"));

      if (payments) {
        const enabledManual = [payments.jazzCash, payments.easyPaisa, payments.bankTransfer].filter((method) => method.enabled);
        const malformedManual = enabledManual.some((method) => !method.accountTitle.trim() || !method.accountNumber.trim());
        add(check("INVALID_PAYMENT_DETAILS", malformedManual ? "blocker" : null, "Enabled payment account details", malformedManual ? "An enabled JazzCash, EasyPaisa, or bank method is missing its account title or number." : "Enabled manual payment methods have account instructions.", "payments"));
        const usablePayment = payments.cashOnDelivery || enabledManual.some((method) => method.accountTitle.trim() && method.accountNumber.trim());
        add(check("MISSING_PAYMENT", usablePayment ? null : "blocker", "Customer payment method", "Enable COD/cash or configure at least one usable manual payment method.", "payments"));
      } else add(check("MISSING_PAYMENT", "blocker", "Customer payment method", "Payment settings could not be read. Review payment configuration.", "payments"));
    }

    if (features.delivery) {
      const latitude = Number(input.latitude); const longitude = Number(input.longitude);
      const coords = Number.isFinite(latitude) && Number.isFinite(longitude) && latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180 && (latitude !== 0 || longitude !== 0);
      add(check("MISSING_DELIVERY_LOCATION", coords ? null : "blocker", "Delivery map location", "Delivery is enabled but restaurant coordinates are missing.", "fulfillment"));
      const radius = Number(input.maxDeliveryRadiusKm);
      add(check("INVALID_DELIVERY_RADIUS", Number.isFinite(radius) && radius > 0 ? null : "blocker", "Delivery radius", "Set a positive maximum delivery radius.", "fulfillment"));
      add(check("INVALID_DELIVERY_FEE", Number.isSafeInteger(input.baseDeliveryFee) && input.baseDeliveryFee >= 0 && Number.isSafeInteger(input.extraFeePerKm) && input.extraFeePerKm >= 0 ? null : "blocker", "Delivery fee rules", "Base and distance delivery fees must be valid non-negative whole amounts.", "fulfillment"));
      const baseDistance = Number(input.baseDeliveryDistanceKm);
      add(check("INVALID_DELIVERY_DISTANCE", Number.isFinite(baseDistance) && baseDistance >= 0 ? null : "blocker", "Base delivery distance", "Set a valid non-negative base delivery distance.", "fulfillment"));
    }
    if (features.dineIn) add(check("MISSING_DINE_IN_TABLE", input.activeTableCount > 0 ? null : "blocker", "Active dine-in table", "Dine-in is enabled but no active restaurant table exists.", "tables"));
    if (features.qr) add(check("MISSING_QR_SETUP", input.qrReadyTableCount > 0 ? null : "blocker", "QR table setup", "QR ordering is enabled but no active table has a QR token.", "tables"));
  }

  const blockers = checks.filter((item) => item.severity === "blocker");
  const warnings = checks.filter((item) => item.severity === "warning");
  const status: ReadinessStatus = blockers.length ? "blocked" : warnings.length ? "warning" : "ready";
  return { status, blockers, warnings, checks, model };
}

/** Batched aggregate loader: bounded SQL round trips, no per-restaurant reads. */
export async function loadPlatformRestaurantReadiness(restaurantIds?: string[]) {
  if (restaurantIds && restaurantIds.length === 0) return [];
  const tenants = await db.select({
    id: restaurants.id, name: restaurants.name, slug: restaurants.slug, citySlug: restaurants.citySlug,
    isActive: restaurants.isActive, contactPhone: restaurants.contactPhone, phoneNumber: restaurants.phoneNumber,
    headline: restaurants.headline, description: restaurants.description, location: restaurants.location,
    logoUrl: restaurants.logoUrl, bannerUrl: restaurants.bannerUrl, latitude: restaurants.latitude,
    longitude: restaurants.longitude, baseDeliveryFee: restaurants.baseDeliveryFee, baseDeliveryDistanceKm: restaurants.baseDeliveryDistanceKm, extraFeePerKm: restaurants.extraFeePerKm,
    maxDeliveryRadiusKm: restaurants.maxDeliveryRadiusKm, commissionRate: restaurants.commissionRate,
    fixedFeePerOrder: restaurants.fixedFeePerOrder, subscriptionTier: restaurants.subscriptionTier,
    features: restaurants.features, paymentOptions: restaurants.paymentOptions, menuImages: restaurants.menuImages,
    socialLinks: restaurants.socialLinks, createdAt: restaurants.createdAt,
  }).from(restaurants).where(restaurantIds ? inArray(restaurants.id, restaurantIds) : undefined);
  const ids = tenants.map((tenant) => tenant.id);
  if (!ids.length) return [];

  const [adminRows, tableRows, qrRows, menuRows, settingRows, activityRows] = await Promise.all([
    db.select({ restaurantId: users.restaurantId, total: count(), active: sql<number>`count(*) filter (where ${users.isActive} = true)::int` }).from(users).where(and(inArray(users.restaurantId, ids), eq(users.role, "admin"))).groupBy(users.restaurantId),
    db.select({ restaurantId: restaurantTables.restaurantId, total: count() }).from(restaurantTables).where(and(inArray(restaurantTables.restaurantId, ids), eq(restaurantTables.isActive, true))).groupBy(restaurantTables.restaurantId),
    db.select({ restaurantId: restaurantTables.restaurantId, total: count() }).from(restaurantTables).where(and(inArray(restaurantTables.restaurantId, ids), eq(restaurantTables.isActive, true), sql`${restaurantTables.qrToken} is not null and length(trim(${restaurantTables.qrToken})) > 0`)).groupBy(restaurantTables.restaurantId),
    db.select({ restaurantId: menuItems.restaurantId, total: count() }).from(menuItems)
      .innerJoin(categories, and(eq(categories.id, menuItems.categoryId), eq(categories.restaurantId, menuItems.restaurantId)))
      .where(and(inArray(menuItems.restaurantId, ids), eq(menuItems.isAvailable, true), eq(menuItems.isArchived, false), eq(categories.isActive, true), eq(categories.isArchived, false), sql`${menuItems.basePrice} >= 0`, sql`(not exists (select 1 from item_variants iv where iv.menu_item_id = ${menuItems.id} and iv.is_archived = false) or exists (select 1 from item_variants iv where iv.menu_item_id = ${menuItems.id} and iv.is_archived = false and iv.is_available = true and iv.price >= 0))`)).groupBy(menuItems.restaurantId),
    db.select({ restaurantId: tenantSettings.restaurantId, value: tenantSettings.value }).from(tenantSettings).where(and(inArray(tenantSettings.restaurantId, ids), eq(tenantSettings.key, "business_hours"))),
    db.select({ restaurantId: activityLog.restaurantId, lastUpdatedAt: sql<Date>`max(${activityLog.createdAt})` }).from(activityLog).where(and(inArray(activityLog.restaurantId, ids), sql`${activityLog.restaurantId} is not null`)).groupBy(activityLog.restaurantId),
  ]);
  const mapNumber = (rows: { restaurantId: string; total: number }[]) => new Map(rows.map((row) => [row.restaurantId, Number(row.total)]));
  const activeAdmins = new Map(adminRows.map((row) => [row.restaurantId, Number(row.active)]));
  const linkedAdmins = new Map(adminRows.map((row) => [row.restaurantId, Number(row.total)]));
  const tables = mapNumber(tableRows); const qrTables = mapNumber(qrRows); const menus = mapNumber(menuRows);
  const hours = new Map(settingRows.map((row) => [row.restaurantId, row.value]));
  const updated = new Map(activityRows.map((row) => [row.restaurantId, row.lastUpdatedAt]));
  return tenants.map((tenant) => {
    const readinessInput: ReadinessInput = {
      ...tenant, latitude: String(tenant.latitude), longitude: String(tenant.longitude), maxDeliveryRadiusKm: String(tenant.maxDeliveryRadiusKm), commissionRate: String(tenant.commissionRate),
      menuImageCount: tenant.menuImages.length, hasSocialLinks: !!tenant.socialLinks && Object.values(tenant.socialLinks).some((value) => typeof value === "string" && value.trim().length > 0),
      activeAdminCount: activeAdmins.get(tenant.id) ?? 0, linkedAdminCount: linkedAdmins.get(tenant.id) ?? 0,
      activeTableCount: tables.get(tenant.id) ?? 0, qrReadyTableCount: qrTables.get(tenant.id) ?? 0,
      orderableMenuItemCount: menus.get(tenant.id) ?? 0, businessHoursValue: hours.get(tenant.id) ?? null,
    };
    const readiness = evaluateRestaurantReadiness(readinessInput);
    return { ...tenant, readinessInput, readiness, lastUpdatedAt: updated.get(tenant.id) ?? tenant.createdAt };
  });
}

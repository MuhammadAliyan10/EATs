"use server";

import { db } from "@/database/db";
import { restaurants, restaurantTableCategories, restaurantTables, activityLog, users, tenantSettings, menuItems, categories, cities } from "@/database/schema";
import { getSession } from "@/lib/auth/session";
import { eq, and, sql, count, asc } from "drizzle-orm";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { hash } from "bcryptjs";
import { randomUUID } from "node:crypto";
import { restaurantFeaturesSchema, type RestaurantFeatures } from "@/lib/restaurant-features";
import { isVerifiedTenantAssetUrl } from "@/lib/storage/tenant-assets";
import { deleteTenantAssetIfUnused } from "@/lib/storage/delete-tenant-asset-if-unused";
import { getVerifiedTenantAssetKey } from "@/lib/storage/tenant-assets";
import { businessHoursSchema } from "@/lib/store-hours";
import { lockStorefrontSettings } from "@/lib/storefront/store-availability";
import { normalizeRestaurantKeywords, socialLinksSchema } from "@/lib/validations/restaurant-profile";
import { evaluateRestaurantReadiness, loadPlatformRestaurantReadiness, type ReadinessInput } from "@/lib/super-admin/restaurant-readiness";
import pakistanTehsils from "@/data/pakistan-tehsil-regions.json";

const restaurantKeywordsSchema = z.array(z.string().trim().min(1).max(40)).max(5)
  .transform(normalizeRestaurantKeywords)
  .pipe(z.array(z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(40)).max(5));
const requiredPakistaniPhone = z.string().trim().regex(/^03\d{9}$/, "Enter exactly 11 digits starting with 03, e.g. 03026767428.");
const optionalPakistaniPhone = z.string().trim().max(11).refine((value) => !value || /^03\d{9}$/.test(value), "Enter exactly 11 digits starting with 03, e.g. 03026767428.");

async function checkGodMode() {
  const session = await getSession();
  if (!session || session.role !== "super-admin") {
    throw new Error("Unauthorized: God Mode Required");
  }
  return session;
}

const directoryInput = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
  search: z.string().trim().max(120).default(""),
  city: z.string().trim().max(80).default("all"),
  status: z.enum(["all", "active", "inactive"]).default("all"),
  model: z.enum(["all", "listing", "digital", "commerce"]).default("all"),
  readiness: z.enum(["all", "ready", "needs_setup", "warning"]).default("all"),
});

/** Single source of truth for the operational launch checklist. */
function getRestaurantReadiness(input: {
  name: string; citySlug: string; contactPhone: string | null; phoneNumber: string | null;
  headline: string | null; description: string | null; location: string | null;
  features: { onlineStore: boolean; dineIn: boolean; pickup: boolean; delivery: boolean; qr?: boolean };
  latitude: string; longitude: string;
  maxDeliveryRadiusKm: string;
  paymentOptions: { cashOnDelivery: boolean; jazzCash: { enabled: boolean; accountTitle: string; accountNumber: string }; easyPaisa: { enabled: boolean; accountTitle: string; accountNumber: string }; bankTransfer: { enabled: boolean; accountTitle: string; accountNumber: string } };
  hasTable: boolean;
  hasMenuItem: boolean;
}) {
  const full = evaluateRestaurantReadiness({
    name: input.name, slug: "draft", citySlug: input.citySlug, isActive: false, contactPhone: input.contactPhone, phoneNumber: input.phoneNumber,
    headline: input.headline, description: input.description, location: input.location, logoUrl: null, bannerUrl: null,
    latitude: input.latitude, longitude: input.longitude, baseDeliveryFee: 0, baseDeliveryDistanceKm: "0", extraFeePerKm: 0,
    maxDeliveryRadiusKm: input.maxDeliveryRadiusKm, commissionRate: "0", fixedFeePerOrder: 0, subscriptionTier: "starter",
    features: input.features, paymentOptions: input.paymentOptions, menuImageCount: 0, hasSocialLinks: false, activeAdminCount: 1, linkedAdminCount: 1,
    orderableMenuItemCount: Number(input.hasMenuItem), activeTableCount: Number(input.hasTable),
    qrReadyTableCount: input.features.qr ? Number(input.hasTable) : 0, businessHoursValue: null,
  });
  return { ...full, ready: full.status !== "blocked", blockers: full.blockers.map((item) => item.description) };
}

export async function getRestaurantDirectory(input: z.input<typeof directoryInput>) {
  await checkGodMode();
  const parsed = directoryInput.parse(input);
  const loaded = await loadPlatformRestaurantReadiness();
  const search = parsed.search.toLocaleLowerCase();
  const filtered = loaded.filter((row) =>
    (!search || [row.name, row.slug, row.citySlug].some((value) => value.toLocaleLowerCase().includes(search))) &&
    (parsed.city === "all" || row.citySlug === parsed.city) &&
    (parsed.status === "all" || (parsed.status === "active") === row.isActive) &&
    (parsed.model === "all" || row.readiness.model === parsed.model) &&
    (parsed.readiness === "all" || (parsed.readiness === "ready" ? row.readiness.status === "ready" : parsed.readiness === "warning" ? row.readiness.status === "warning" : row.readiness.status === "blocked"))
  );
  const pageCount = Math.ceil(filtered.length / parsed.pageSize);
  const page = Math.min(parsed.page, Math.max(1, pageCount));
  const items = filtered.slice((page - 1) * parsed.pageSize, page * parsed.pageSize).map((row) => ({
    id: row.id, name: row.name, slug: row.slug, citySlug: row.citySlug, logoUrl: row.logoUrl,
    isActive: row.isActive, subscriptionTier: row.subscriptionTier, commissionRate: row.commissionRate,
    fixedFeePerOrder: row.fixedFeePerOrder, baseDeliveryFee: row.baseDeliveryFee, maxDeliveryRadiusKm: row.maxDeliveryRadiusKm,
    contactPhone: row.contactPhone, phoneNumber: row.phoneNumber, headline: row.headline, description: row.description,
    location: row.location, latitude: row.latitude, longitude: row.longitude, features: row.features, createdAt: row.createdAt,
    model: row.readiness.model, readiness: row.readiness.status === "blocked" ? "needs_setup" as const : row.readiness.status,
    blockers: row.readiness.blockers.map((item) => item.description),
  }));
  return { items, total: filtered.length, page, pageSize: parsed.pageSize, pageCount, cities: [...new Set(loaded.map((row) => row.citySlug).filter(Boolean))].sort() };
}

const launchDirectoryInput = directoryInput.extend({
  readiness: z.enum(["all", "ready", "blocked", "warning"]).default("all"),
});

export async function getLaunchReadinessDirectory(input: z.input<typeof launchDirectoryInput>) {
  await checkGodMode();
  const parsed = launchDirectoryInput.parse(input);
  const all = await loadPlatformRestaurantReadiness();
  const summary = {
    ready: all.filter((row) => row.readiness.status === "ready").length,
    blocked: all.filter((row) => row.readiness.status === "blocked").length,
    warnings: all.filter((row) => row.readiness.status === "warning").length,
    inactive: all.filter((row) => !row.isActive).length,
  };
  const query = parsed.search.toLocaleLowerCase();
  const filtered = all.filter((row) =>
    (!query || [row.name, row.slug, row.citySlug].some((value) => value.toLocaleLowerCase().includes(query))) &&
    (parsed.city === "all" || row.citySlug === parsed.city) &&
    (parsed.status === "all" || (parsed.status === "active") === row.isActive) &&
    (parsed.model === "all" || row.readiness.model === parsed.model) &&
    (parsed.readiness === "all" || row.readiness.status === parsed.readiness)
  );
  const priority = { blocked: 0, warning: 1, ready: 3 } as const;
  filtered.sort((a, b) => {
    const groupA = a.isActive && a.readiness.status === "blocked" ? -1 : !a.isActive ? 2 : priority[a.readiness.status];
    const groupB = b.isActive && b.readiness.status === "blocked" ? -1 : !b.isActive ? 2 : priority[b.readiness.status];
    // Raw SQL aggregates can be returned as ISO strings by the PostgreSQL
    // driver, while timestamp columns may be Date instances. Normalize both.
    const updatedAtA = Date.parse(String(a.lastUpdatedAt));
    const updatedAtB = Date.parse(String(b.lastUpdatedAt));
    return groupA - groupB || updatedAtB - updatedAtA;
  });
  const pageCount = Math.ceil(filtered.length / parsed.pageSize);
  const page = Math.min(parsed.page, Math.max(1, pageCount));
  const items = filtered.slice((page - 1) * parsed.pageSize, page * parsed.pageSize).map((row) => ({
    id: row.id, name: row.name, slug: row.slug, citySlug: row.citySlug, isActive: row.isActive,
    subscriptionTier: row.subscriptionTier, features: row.features, lastUpdatedAt: row.lastUpdatedAt,
    readiness: row.readiness,
  }));
  return { items, total: filtered.length, page, pageSize: parsed.pageSize, pageCount, summary, cities: [...new Set(all.map((row) => row.citySlug).filter(Boolean))].sort() };
}

export async function getRestaurantCities() {
  await checkGodMode();
  const rows = await db.select({ citySlug: cities.slug, cityName: cities.name, mapRegionCode: cities.mapRegionCode }).from(cities).where(eq(cities.isActive, true)).orderBy(asc(cities.name));
  const regionNames = new Map(pakistanTehsils.map((region) => [region.code, region.name]));
  return rows.map((row) => ({ ...row, mapRegionName: row.mapRegionCode ? regionNames.get(row.mapRegionCode) ?? null : null }));
}

const onboardingInput = z.object({
  name: z.string().trim().min(2).max(120), slug: z.string().trim().min(2).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/), citySlug: z.string().trim().min(2).max(80), socialLinks: socialLinksSchema.default({}),
  model: z.enum(["listing", "digital", "commerce"]), isActive: z.boolean(), headline: z.string().trim().max(160).default(""), description: z.string().trim().max(2000).default(""), location: z.string().trim().max(300).default(""),
  latitude: z.coerce.number().min(-90).max(90).default(0), longitude: z.coerce.number().min(-180).max(180).default(0), contactName: z.string().trim().max(120).default(""), contactPhone: requiredPakistaniPhone, phoneNumber: optionalPakistaniPhone.default(""), contactEmail: z.union([z.string().trim().email().max(255), z.literal("")]).default(""), logoUrl: z.string().url().or(z.literal("")).default(""), bannerUrl: z.string().url().or(z.literal("")).default(""), discoveryKeywords: restaurantKeywordsSchema.default([]),
  subscriptionTier: z.enum(["starter", "pro", "enterprise"]), commissionRate: z.coerce.number().min(0).max(100), fixedFeePerOrder: z.coerce.number().int().min(0).max(100_000_000), baseDeliveryFee: z.coerce.number().int().min(0).max(100_000_000), extraFeePerKm: z.coerce.number().int().min(0).max(100_000_000), baseDeliveryDistanceKm: z.coerce.number().min(0).max(500), maxDeliveryRadiusKm: z.coerce.number().min(0).max(500),
  features: restaurantFeaturesSchema, businessHours: businessHoursSchema, paymentOptions: z.object({ cashOnDelivery: z.boolean(), jazzCash: z.object({ enabled: z.boolean(), accountTitle: z.string().max(120), accountNumber: z.string().max(80) }), easyPaisa: z.object({ enabled: z.boolean(), accountTitle: z.string().max(120), accountNumber: z.string().max(80) }), bankTransfer: z.object({ enabled: z.boolean(), accountTitle: z.string().max(120), accountNumber: z.string().max(80), bankName: z.string().max(120), iban: z.string().max(80) }) }),
  adminName: z.string().trim().min(2).max(120), adminEmail: z.string().trim().email().max(255).transform((email) => email.toLowerCase()), adminPhone: requiredPakistaniPhone, adminPassword: z.string().min(12).max(200),
});

export async function isManagedRestaurantAdminEmailAvailable(email: string) {
  await checkGodMode();
  const parsedEmail = z.string().trim().email().max(255).parse(email).toLowerCase();
  const [existing] = await db.select({ id: users.id }).from(users)
    .where(sql`lower(${users.email}) = ${parsedEmail}`).limit(1);
  return !existing;
}

export async function createManagedRestaurant(input: z.input<typeof onboardingInput>) {
  const actor = await checkGodMode();
  const parsed = onboardingInput.parse(input);
  const restaurantId = randomUUID();
  const city = await db.query.cities.findFirst({ where: and(eq(cities.slug, parsed.citySlug), eq(cities.isActive, true)), columns: { slug: true } });
  if (!city) throw new Error("Choose an active city configured on the platform.");
  if (!parsed.features.onlineStore && (parsed.features.delivery || parsed.features.pickup || parsed.features.dineIn || parsed.features.qr)) throw new Error("Ordering features require the online storefront.");
  for (const [name, method] of [["JazzCash", parsed.paymentOptions.jazzCash], ["EasyPaisa", parsed.paymentOptions.easyPaisa], ["Bank transfer", parsed.paymentOptions.bankTransfer]] as const) {
    if (method.enabled && (!method.accountTitle.trim() || !method.accountNumber.trim())) throw new Error(`${name} needs an account title and number.`);
  }
  const createReadiness = getRestaurantReadiness({ name: parsed.name, citySlug: parsed.citySlug, contactPhone: parsed.contactPhone || null, phoneNumber: parsed.phoneNumber || null, headline: parsed.headline || null, description: parsed.description || null, location: parsed.location || null, latitude: String(parsed.latitude), longitude: String(parsed.longitude), maxDeliveryRadiusKm: String(parsed.maxDeliveryRadiusKm), features: parsed.features, paymentOptions: parsed.paymentOptions, hasTable: false, hasMenuItem: false });
  if (parsed.isActive && !createReadiness.ready) throw new Error(`Cannot launch yet: ${createReadiness.blockers.join(" · ")}`);
  const passwordHash = await hash(parsed.adminPassword, 12);
  const [duplicates] = await db.select({
    slug: sql<boolean>`exists (select 1 from ${restaurants} where ${restaurants.slug} = ${parsed.slug})`,
    phone: sql<boolean>`exists (select 1 from ${users} where ${users.phone} = ${parsed.adminPhone})`,
    email: sql<boolean>`exists (select 1 from ${users} where lower(${users.email}) = ${parsed.adminEmail})`,
  }).from(cities).where(eq(cities.slug, parsed.citySlug)).limit(1);
  if (duplicates?.slug) throw new Error("This restaurant URL slug is already in use.");
  if (duplicates?.phone) throw new Error("This phone number is already linked to an Eats account.");
  if (duplicates?.email) throw new Error("This email is already linked to an Eats account.");
  const result = await db.transaction(async (tx) => {
    const [city] = await tx.select({ slug: cities.slug, isActive: cities.isActive }).from(cities).where(eq(cities.slug, parsed.citySlug)).for("share").limit(1);
    if (!city?.isActive) throw new Error("Choose an active city before creating a restaurant.");
    const [restaurant] = await tx.insert(restaurants).values({
      id: restaurantId, name: parsed.name, slug: parsed.slug, citySlug: parsed.citySlug, isActive: parsed.isActive,
      latitude: String(parsed.latitude), longitude: String(parsed.longitude), contactName: parsed.contactName || null, contactPhone: parsed.contactPhone || null, phoneNumber: parsed.phoneNumber || parsed.contactPhone || null, contactEmail: parsed.contactEmail || null,
      headline: parsed.headline || null, description: parsed.description || null, location: parsed.location || null, logoUrl: parsed.logoUrl || null, bannerUrl: parsed.bannerUrl || null, discoveryKeywords: parsed.discoveryKeywords, socialLinks: parsed.socialLinks,
      subscriptionTier: parsed.subscriptionTier, commissionRate: String(parsed.commissionRate), fixedFeePerOrder: parsed.fixedFeePerOrder, baseDeliveryFee: parsed.baseDeliveryFee, extraFeePerKm: parsed.extraFeePerKm, baseDeliveryDistanceKm: String(parsed.baseDeliveryDistanceKm), maxDeliveryRadiusKm: String(parsed.maxDeliveryRadiusKm),
      features: parsed.features, paymentOptions: parsed.paymentOptions, currentBalance: 0,
    }).returning({ id: restaurants.id, name: restaurants.name });
    if (!restaurant) throw new Error("Restaurant could not be created.");
    await tx.insert(restaurantTableCategories).values({ restaurantId: restaurant.id, name: "General" });
    await tx.insert(tenantSettings).values({ restaurantId: restaurant.id, key: "business_hours", value: JSON.stringify(parsed.businessHours) });
    await tx.insert(tenantSettings).values({ restaurantId: restaurant.id, key: "onboarding_status", value: parsed.isActive ? "complete" : "setup" });
    const [admin] = await tx.insert(users).values({ name: parsed.adminName, email: parsed.adminEmail, phone: parsed.adminPhone, passwordHash, role: "admin", restaurantId: restaurant.id, isActive: true, sessionVersion: 1 }).returning({ id: users.id, email: users.email });
    await tx.insert(activityLog).values({ userId: null, action: "platform.tenant.created", targetType: "restaurant", targetId: restaurant.id, metadata: { actorPlatformAdminId: actor.id, initialStatus: "draft", model: parsed.model } });
    return { restaurant, admin };
  });
  revalidatePath("/super-admin/restaurants");
  revalidatePath("/super-admin/restaurants/coverage");
  return result;
}

export async function getManagedRestaurant(id: string) {
  await checkGodMode();
  const parsedId = z.string().uuid().parse(id);
  const restaurant = await db.query.restaurants.findFirst({ where: eq(restaurants.id, parsedId) });
  if (!restaurant) return null;
  const [admins, tables, menu, schedule] = await Promise.all([
    db.select({ id: users.id, name: users.name, email: users.email, phone: users.phone, isActive: users.isActive, createdAt: users.createdAt }).from(users).where(and(eq(users.restaurantId, parsedId), eq(users.role, "admin"))).orderBy(asc(users.name)),
    db.select({ total: count() }).from(restaurantTables).where(and(eq(restaurantTables.restaurantId, parsedId), eq(restaurantTables.isActive, true))),
    db.select({ total: count() }).from(menuItems).innerJoin(categories, and(eq(categories.id, menuItems.categoryId), eq(categories.restaurantId, menuItems.restaurantId))).where(and(eq(menuItems.restaurantId, parsedId), eq(menuItems.isAvailable, true), eq(menuItems.isArchived, false), eq(categories.isActive, true), eq(categories.isArchived, false))),
    db.query.tenantSettings.findFirst({ where: and(eq(tenantSettings.restaurantId, parsedId), eq(tenantSettings.key, "business_hours")) }),
  ]);
  const readinessRow = (await loadPlatformRestaurantReadiness([parsedId]))[0];
  const readinessFull = readinessRow?.readiness;
  const readiness = readinessFull ? { ...readinessFull, ready: readinessFull.status !== "blocked", blockers: readinessFull.blockers.map((item) => item.description) } : getRestaurantReadiness({ ...restaurant, features: restaurantFeaturesSchema.parse(restaurant.features), paymentOptions: restaurant.paymentOptions, hasTable: Number(tables[0]?.total ?? 0) > 0, hasMenuItem: Number(menu[0]?.total ?? 0) > 0 });
  let businessHoursResult: ReturnType<typeof businessHoursSchema.safeParse> | null = null;
  if (schedule) {
    try { businessHoursResult = businessHoursSchema.safeParse(JSON.parse(schedule.value)); } catch { businessHoursResult = null; }
  }
  return { restaurant, admins, tableCount: Number(tables[0]?.total ?? 0), availableMenuItemCount: Number(menu[0]?.total ?? 0), businessHours: businessHoursResult?.success ? businessHoursResult.data : null, readiness };
}

async function readTenantReadiness(id: string, overrides?: { name?: string; citySlug?: string; contactPhone?: string | null; phoneNumber?: string | null; headline?: string | null; description?: string | null; location?: string | null; latitude?: string; longitude?: string; maxDeliveryRadiusKm?: string; features?: RestaurantFeatures; paymentOptions?: NonNullable<typeof restaurants.$inferSelect.paymentOptions> }) {
  const row = (await loadPlatformRestaurantReadiness([id]))[0];
  if (!row) throw new Error("Restaurant not found.");
  const full = evaluateRestaurantReadiness({ ...row.readinessInput, ...overrides });
  return { ...full, ready: full.status !== "blocked", blockers: full.blockers.map((item) => item.description) };
}

/** Reused by capability mutations so enabled tenants cannot be left in a broken launch state. */
export async function getRestaurantReadinessForFeatures(restaurantId: string, features: RestaurantFeatures) {
  await checkGodMode();
  const id = z.string().uuid().parse(restaurantId);
  return readTenantReadiness(id, { features: restaurantFeaturesSchema.parse(features) });
}

export async function setRestaurantAdminStatus(userId: string, isActive: boolean) {
  const actor = await checkGodMode();
  const input = z.object({ userId: z.string().uuid(), isActive: z.boolean() }).parse({ userId, isActive });
  const admin = await db.transaction(async (tx) => {
    const [current] = await tx.select({ id: users.id, restaurantId: users.restaurantId, isActive: users.isActive })
      .from(users).where(and(eq(users.id, input.userId), eq(users.role, "admin"))).limit(1);
    if (!current) throw new Error("Restaurant admin not found.");

    // All toggles for a tenant serialize on its restaurant row. The invariant
    // is then checked against fresh admin rows in the same transaction.
    const [tenant] = await tx.select({ id: restaurants.id, isActive: restaurants.isActive })
      .from(restaurants).where(eq(restaurants.id, current.restaurantId)).limit(1).for("update");
    if (!tenant) throw new Error("Restaurant not found.");
    const admins = await tx.select({ id: users.id, isActive: users.isActive })
      .from(users).where(and(eq(users.restaurantId, tenant.id), eq(users.role, "admin"))).for("update");
    const target = admins.find((row) => row.id === current.id);
    if (!target) throw new Error("Restaurant admin not found.");
    if (target.isActive === input.isActive) throw new Error(`This restaurant admin is already ${input.isActive ? "enabled" : "disabled"}. Refresh and try again.`);
    if (!input.isActive && tenant.isActive && admins.filter((row) => row.isActive).length <= 1) {
      throw new Error("An active restaurant must keep at least one enabled admin account.");
    }

    const [updated] = await tx.update(users).set({ isActive: input.isActive, sessionVersion: sql`${users.sessionVersion} + 1` })
      .where(and(eq(users.id, input.userId), eq(users.restaurantId, tenant.id), eq(users.role, "admin"), eq(users.isActive, target.isActive === true)))
      .returning({ id: users.id, restaurantId: users.restaurantId });
    if (!updated) throw new Error("Restaurant admin not found.");
    await tx.insert(activityLog).values({ userId: null, action: input.isActive ? "platform.tenant_admin.activated" : "platform.tenant_admin.deactivated", targetType: "user", targetId: updated.id, metadata: { actorPlatformAdminId: actor.id, restaurantId: updated.restaurantId, previousIsActive: target.isActive, newIsActive: input.isActive } });
    return updated;
  });
  revalidatePath(`/super-admin/restaurants/${admin.restaurantId}`);
  revalidatePath("/super-admin/restaurants/coverage");
  return { success: true };
}

export async function addRestaurantAdmin(restaurantId: string, input: unknown) {
  const actor = await checkGodMode(); const id = tenantIdSchema.parse(restaurantId);
  const parsed = z.object({ name: z.string().trim().min(2).max(120), email: z.string().trim().email().max(255), phone: z.string().trim().min(7).max(20), password: z.string().min(12).max(200) }).parse(input);
  const tenant = await db.query.restaurants.findFirst({ where: eq(restaurants.id, id), columns: { id: true } });
  if (!tenant) throw new Error("Restaurant not found.");
  const [duplicatePhone, duplicateEmail] = await Promise.all([
    db.query.users.findFirst({ where: eq(users.phone, parsed.phone), columns: { id: true } }),
    db.query.users.findFirst({ where: eq(users.email, parsed.email), columns: { id: true } }),
  ]);
  if (duplicatePhone) throw new Error("This phone number is already linked to an Eats account.");
  if (duplicateEmail) throw new Error("This email is already linked to an Eats account.");
  const passwordHash = await hash(parsed.password, 12);
  const [created] = await db.transaction(async (tx) => {
    const inserted = await tx.insert(users).values({ name: parsed.name, email: parsed.email, phone: parsed.phone, passwordHash, role: "admin", restaurantId: id, isActive: true, sessionVersion: 1 }).returning({ id: users.id, name: users.name, email: users.email, phone: users.phone, isActive: users.isActive, createdAt: users.createdAt });
    await tx.insert(activityLog).values({ userId: null, action: "platform.tenant_admin.created", targetType: "user", targetId: inserted[0]!.id, metadata: { actorPlatformAdminId: actor.id, restaurantId: id } });
    return inserted;
  });
  revalidatePath(`/super-admin/restaurants/${id}`); revalidatePath("/super-admin/restaurants/coverage"); return created;
}

const tenantIdSchema = z.string().uuid();
export async function updateRestaurantProfile(restaurantId: string, input: unknown) {
  const actor = await checkGodMode(); const id = tenantIdSchema.parse(restaurantId);
  const value = z.object({ name: z.string().trim().min(2).max(120), slug: z.string().trim().min(2).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/), citySlug: z.string().trim().min(2).max(80), headline: z.string().trim().max(160), description: z.string().trim().max(2000), location: z.string().trim().max(300), latitude: z.coerce.number().min(-90).max(90), longitude: z.coerce.number().min(-180).max(180), contactName: z.string().trim().max(120), contactPhone: z.string().trim().max(20), phoneNumber: z.string().trim().max(20), contactEmail: z.union([z.string().trim().email().max(255), z.literal("")]), logoUrl: z.string().url().or(z.literal("")), bannerUrl: z.string().url().or(z.literal("")), discoveryKeywords: restaurantKeywordsSchema, socialLinks: socialLinksSchema }).parse(input);
  const city = await db.query.cities.findFirst({ where: and(eq(cities.slug, value.citySlug), eq(cities.isActive, true)), columns: { slug: true } });
  if (!city) throw new Error("Choose an active platform city.");
  if ([value.logoUrl, value.bannerUrl].some((url) => url && !isVerifiedTenantAssetUrl(url, id))) throw new Error("Restaurant images must use this restaurant's secure R2 storage path.");
  const current = await db.query.restaurants.findFirst({ where: eq(restaurants.id, id), columns: { isActive: true, logoUrl: true, bannerUrl: true, menuImages: true } });
  if (!current) throw new Error("Restaurant not found.");
  if (current.isActive) {
    const readiness = await readTenantReadiness(id, { name: value.name, citySlug: value.citySlug, contactPhone: value.contactPhone || null, phoneNumber: value.phoneNumber || null, headline: value.headline || null, description: value.description || null, location: value.location || null, latitude: String(value.latitude), longitude: String(value.longitude) });
    if (!readiness.ready) throw new Error(`Keep the active tenant launch-ready: ${readiness.blockers.join(" · ")}`);
  }
  await db.transaction(async (tx) => { const [updated] = await tx.update(restaurants).set({ ...value, latitude: String(value.latitude), longitude: String(value.longitude), headline: value.headline || null, description: value.description || null, location: value.location || null, contactName: value.contactName || null, contactPhone: value.contactPhone || null, phoneNumber: value.phoneNumber || null, contactEmail: value.contactEmail || null, logoUrl: value.logoUrl || null, bannerUrl: value.bannerUrl || null, socialLinks: Object.values(value.socialLinks).some(Boolean) ? value.socialLinks : null }).where(eq(restaurants.id, id)).returning({ id: restaurants.id }); if (!updated) throw new Error("Restaurant not found."); await tx.insert(activityLog).values({ userId: null, action: "platform.tenant.profile_updated", targetType: "restaurant", targetId: id, metadata: { actorPlatformAdminId: actor.id } }); });
  const retainedAssets = new Set([value.logoUrl, value.bannerUrl].filter(Boolean));
  const removedAssets = [current.logoUrl, current.bannerUrl, ...current.menuImages].filter((url): url is string => typeof url === "string" && url.length > 0 && !retainedAssets.has(url));
  await Promise.all([...new Set(removedAssets)].map((url) => deleteTenantAssetIfUnused(id, url)));
  revalidatePath("/super-admin/restaurants"); revalidatePath(`/super-admin/restaurants/${id}`); revalidatePath("/super-admin/restaurants/coverage"); return { success: true };
}

export async function discardUnattachedRestaurantAsset(restaurantId: string, input: unknown) {
  await checkGodMode();
  const id = tenantIdSchema.parse(restaurantId);
  const parsed = z.string().url().safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Invalid image URL." };
  const key = getVerifiedTenantAssetKey(parsed.data, id);
  if (!key?.startsWith(`tenants/${id}/restaurant/`)) return { success: false as const, error: "Image does not belong to this restaurant's profile storage." };
  await deleteTenantAssetIfUnused(id, parsed.data);
  return { success: true as const };
}

export async function updateRestaurantCommercial(restaurantId: string, input: unknown) {
  const actor = await checkGodMode(); const id = tenantIdSchema.parse(restaurantId);
  const value = z.object({ subscriptionTier: z.enum(["starter", "pro", "enterprise"]), commissionRate: z.coerce.number().min(0).max(100), fixedFeePerOrder: z.coerce.number().int().min(0).max(100_000_000) }).parse(input);
  await db.transaction(async (tx) => { const [updated] = await tx.update(restaurants).set({ ...value, commissionRate: String(value.commissionRate) }).where(eq(restaurants.id, id)).returning({ id: restaurants.id }); if (!updated) throw new Error("Restaurant not found."); await tx.insert(activityLog).values({ userId: null, action: "platform.tenant.commercial_updated", targetType: "restaurant", targetId: id, metadata: { actorPlatformAdminId: actor.id } }); });
  revalidatePath("/super-admin/restaurants"); revalidatePath(`/super-admin/restaurants/${id}`); revalidatePath("/super-admin/restaurants/coverage"); return { success: true };
}
export async function updateRestaurantFulfillment(restaurantId: string, input: unknown) {
  const actor = await checkGodMode(); const id = tenantIdSchema.parse(restaurantId);
  const value = z.object({ baseDeliveryFee: z.coerce.number().int().min(0).max(100_000_000), extraFeePerKm: z.coerce.number().int().min(0).max(100_000_000), baseDeliveryDistanceKm: z.coerce.number().min(0).max(500), maxDeliveryRadiusKm: z.coerce.number().min(0).max(500) }).parse(input);
  const current = await db.query.restaurants.findFirst({ where: eq(restaurants.id, id), columns: { isActive: true, features: true } });
  if (!current) throw new Error("Restaurant not found.");
  if (current.isActive && restaurantFeaturesSchema.parse(current.features).delivery) {
    const readiness = await readTenantReadiness(id, { maxDeliveryRadiusKm: String(value.maxDeliveryRadiusKm) });
    if (!readiness.ready) throw new Error(`Keep the active tenant launch-ready: ${readiness.blockers.join(" · ")}`);
  }
  await db.transaction(async (tx) => { const [updated] = await tx.update(restaurants).set({ ...value, baseDeliveryDistanceKm: String(value.baseDeliveryDistanceKm), maxDeliveryRadiusKm: String(value.maxDeliveryRadiusKm) }).where(eq(restaurants.id, id)).returning({ id: restaurants.id }); if (!updated) throw new Error("Restaurant not found."); await tx.insert(activityLog).values({ userId: null, action: "platform.tenant.fulfillment_updated", targetType: "restaurant", targetId: id, metadata: { actorPlatformAdminId: actor.id } }); });
  revalidatePath("/super-admin/restaurants"); revalidatePath(`/super-admin/restaurants/${id}`); revalidatePath("/super-admin/restaurants/coverage"); return { success: true };
}
export async function updateRestaurantPayments(restaurantId: string, input: unknown) {
  const actor = await checkGodMode(); const id = tenantIdSchema.parse(restaurantId);
  const value = z.object({ cashOnDelivery: z.boolean(), jazzCash: z.object({ enabled: z.boolean(), accountTitle: z.string().max(120), accountNumber: z.string().max(80) }), easyPaisa: z.object({ enabled: z.boolean(), accountTitle: z.string().max(120), accountNumber: z.string().max(80) }), bankTransfer: z.object({ enabled: z.boolean(), accountTitle: z.string().max(120), accountNumber: z.string().max(80), bankName: z.string().max(120), iban: z.string().max(80) }) }).parse(input);
  if (!value.cashOnDelivery && ![value.jazzCash, value.easyPaisa, value.bankTransfer].some((method) => method.enabled && method.accountTitle.trim() && method.accountNumber.trim())) throw new Error("At least one usable payment method must remain enabled.");
  if ([value.jazzCash, value.easyPaisa, value.bankTransfer].some((method) => method.enabled && (!method.accountTitle.trim() || !method.accountNumber.trim()))) throw new Error("Enabled digital payment methods need an account title and number.");
  const current = await db.query.restaurants.findFirst({ where: eq(restaurants.id, id), columns: { isActive: true } });
  if (!current) throw new Error("Restaurant not found.");
  if (current.isActive) {
    const readiness = await readTenantReadiness(id, { paymentOptions: value });
    if (!readiness.ready) throw new Error(`Keep the active tenant launch-ready: ${readiness.blockers.join(" · ")}`);
  }
  await db.transaction(async (tx) => { const [updated] = await tx.update(restaurants).set({ paymentOptions: value }).where(eq(restaurants.id, id)).returning({ id: restaurants.id }); if (!updated) throw new Error("Restaurant not found."); await tx.insert(activityLog).values({ userId: null, action: "platform.tenant.payment_updated", targetType: "restaurant", targetId: id, metadata: { actorPlatformAdminId: actor.id } }); });
  revalidatePath("/super-admin/restaurants"); revalidatePath(`/super-admin/restaurants/${id}`); revalidatePath("/super-admin/restaurants/coverage"); return { success: true };
}
export async function updateRestaurantBusinessHours(restaurantId: string, input: unknown) {
  const actor = await checkGodMode(); const id = tenantIdSchema.parse(restaurantId);
  const schedule = businessHoursSchema.parse(input);
  if (schedule.enabled && !Object.values(schedule.days).some((day) => day.enabled)) throw new Error("Enable at least one day when scheduled business hours are on.");
  const restaurant = await db.query.restaurants.findFirst({ where: eq(restaurants.id, id), columns: { id: true, features: true } });
  if (!restaurant) throw new Error("Restaurant not found.");
  const features = restaurantFeaturesSchema.parse(restaurant.features);
  if (!features.onlineStore) throw new Error("Business hours apply only to storefront restaurants.");
  await db.transaction(async (tx) => { await lockStorefrontSettings(tx, id); await tx.insert(tenantSettings).values({ restaurantId: id, key: "business_hours", value: JSON.stringify(schedule) }).onConflictDoUpdate({ target: [tenantSettings.restaurantId, tenantSettings.key], set: { value: JSON.stringify(schedule), updatedAt: new Date() } }); await tx.insert(activityLog).values({ userId: null, action: "platform.tenant.hours_updated", targetType: "restaurant", targetId: id, metadata: { actorPlatformAdminId: actor.id } }); });
  revalidatePath(`/super-admin/restaurants/${id}`); revalidatePath("/super-admin/restaurants/coverage"); return { success: true };
}

export async function toggleRestaurantStatus(id: string, isActive: boolean) {
  const actor = await checkGodMode();
  const parsed = z.object({ id: z.string().uuid(), isActive: z.boolean() }).parse({ id, isActive });
  await db.transaction(async (tx) => {
    if (parsed.isActive) {
      const [tenant] = await tx.select().from(restaurants).where(eq(restaurants.id, parsed.id)).for("update");
      if (!tenant) throw new Error("Restaurant not found.");
      const [[adminCounts], [tableCounts], [qrCounts], [menuCounts], schedule] = await Promise.all([
        tx.select({ total: count(), active: sql<number>`count(*) filter (where ${users.isActive} = true)::int` }).from(users).where(and(eq(users.restaurantId, parsed.id), eq(users.role, "admin"))),
        tx.select({ total: count() }).from(restaurantTables).where(and(eq(restaurantTables.restaurantId, parsed.id), eq(restaurantTables.isActive, true))),
        tx.select({ total: count() }).from(restaurantTables).where(and(eq(restaurantTables.restaurantId, parsed.id), eq(restaurantTables.isActive, true), sql`${restaurantTables.qrToken} is not null and length(trim(${restaurantTables.qrToken})) > 0`)),
        tx.select({ total: count() }).from(menuItems).innerJoin(categories, and(eq(categories.id, menuItems.categoryId), eq(categories.restaurantId, menuItems.restaurantId))).where(and(eq(menuItems.restaurantId, parsed.id), eq(menuItems.isAvailable, true), eq(menuItems.isArchived, false), eq(categories.isActive, true), eq(categories.isArchived, false), sql`${menuItems.basePrice} >= 0`, sql`(not exists (select 1 from item_variants iv where iv.menu_item_id = ${menuItems.id} and iv.is_archived = false) or exists (select 1 from item_variants iv where iv.menu_item_id = ${menuItems.id} and iv.is_archived = false and iv.is_available = true and iv.price >= 0))`)),
        tx.query.tenantSettings.findFirst({ where: and(eq(tenantSettings.restaurantId, parsed.id), eq(tenantSettings.key, "business_hours")) }),
      ]);
      const readinessInput: ReadinessInput = {
        name: tenant.name, slug: tenant.slug, citySlug: tenant.citySlug, isActive: tenant.isActive, contactPhone: tenant.contactPhone,
        phoneNumber: tenant.phoneNumber, headline: tenant.headline, description: tenant.description, location: tenant.location,
        logoUrl: tenant.logoUrl, bannerUrl: tenant.bannerUrl, latitude: String(tenant.latitude), longitude: String(tenant.longitude),
        baseDeliveryFee: tenant.baseDeliveryFee, baseDeliveryDistanceKm: String(tenant.baseDeliveryDistanceKm), extraFeePerKm: tenant.extraFeePerKm,
        maxDeliveryRadiusKm: String(tenant.maxDeliveryRadiusKm), commissionRate: String(tenant.commissionRate), fixedFeePerOrder: tenant.fixedFeePerOrder,
        subscriptionTier: tenant.subscriptionTier, features: tenant.features, paymentOptions: tenant.paymentOptions,
        menuImageCount: tenant.menuImages.length, hasSocialLinks: !!tenant.socialLinks && Object.values(tenant.socialLinks).some((value) => typeof value === "string" && value.trim().length > 0),
        activeAdminCount: Number(adminCounts?.active ?? 0), linkedAdminCount: Number(adminCounts?.total ?? 0),
        orderableMenuItemCount: Number(menuCounts?.total ?? 0), activeTableCount: Number(tableCounts?.total ?? 0),
        qrReadyTableCount: Number(qrCounts?.total ?? 0), businessHoursValue: schedule?.value ?? null,
      };
      const readiness = evaluateRestaurantReadiness(readinessInput);
      if (readiness.status === "blocked") throw new Error(`Cannot activate yet: ${readiness.blockers.map((item) => item.description).join(" · ")}`);
    } else {
      const [tenant] = await tx.select({ id: restaurants.id }).from(restaurants).where(eq(restaurants.id, parsed.id)).for("update");
      if (!tenant) throw new Error("Restaurant not found.");
    }
    const updated = await tx.update(restaurants).set({ isActive: parsed.isActive }).where(eq(restaurants.id, parsed.id)).returning({ id: restaurants.id });
    if (!updated.length) throw new Error("Restaurant not found.");
    if (parsed.isActive) {
      await tx.insert(tenantSettings).values({ restaurantId: parsed.id, key: "onboarding_status", value: "complete" })
        .onConflictDoUpdate({
          target: [tenantSettings.restaurantId, tenantSettings.key],
          set: { value: "complete", updatedAt: new Date() },
        });
    }
    await tx.insert(activityLog).values({ userId: null, action: parsed.isActive ? "platform.tenant.activated" : "platform.tenant.suspended", targetType: "restaurant", targetId: parsed.id, metadata: { actorPlatformAdminId: actor.id } });
  });
  revalidatePath("/super-admin/restaurants");
  revalidatePath("/super-admin/restaurants/coverage");
  return { success: true };
}

"use server";

import { and, count, desc, eq, ilike, inArray, ne, or, sql } from "drizzle-orm";
import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";
import { db } from "@/database/db";
import { activityLog, cities, orders, restaurants } from "@/database/schema";
import { getSession } from "@/lib/auth/session";
import { loadPlatformRestaurantReadiness } from "@/lib/super-admin/restaurant-readiness";
import pakistanRegions from "@/data/pakistan-tehsil-regions.json";

const pakistanRegionCodes = new Set(pakistanRegions.map((region) => region.code));
const pakistanRegionNames = new Map(pakistanRegions.map((region) => [region.code, region.name]));

const slugSchema = z.string().trim().min(2).max(80).transform((value) => slugify(value)).pipe(z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers, and single hyphens."));
const cityFieldsSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: z.string().trim().max(120).optional().or(z.literal("")),
  country: z.string().trim().min(2).max(80).default("Pakistan"),
  region: z.string().trim().max(120).default(""),
  mapRegionCode: z.string().trim().max(64).nullable().optional(),
  priority: z.coerce.number().int().min(-10000).max(10000).default(0),
  isActive: z.boolean().default(false),
});

function slugify(value: string) {
  return value.normalize("NFKD").toLowerCase().replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

async function requireSuperAdmin() {
  const session = await getSession();
  if (!session || session.role !== "super-admin") throw new Error("Unauthorized: Super Admin access required.");
  return session;
}

function invalidateCitySurfaces(...slugs: string[]) {
  updateTag("public-supported-cities");
  revalidatePath("/");
  revalidatePath("/super-admin/restaurants/cities");
  revalidatePath("/super-admin/restaurants");
  revalidatePath("/super-admin/restaurants/coverage");
  revalidatePath("/super-admin/restaurants/launch-readiness");
  revalidatePath("/super-admin");
  for (const slug of new Set(slugs.filter(Boolean))) {
    updateTag(`city-home-${slug}`);
    updateTag(`public-city-menu-${slug}`);
    updateTag(`public-city-deals-${slug}`);
    updateTag(`restaurants-city-${slug}`);
    for (const section of ["", "/restaurants", "/menu", "/deals"]) revalidatePath(`/${encodeURIComponent(slug)}${section}`);
  }
}

export async function getCities(input: { page?: number; pageSize?: number; search?: string; status?: "all" | "active" | "inactive" }) {
  await requireSuperAdmin();
  const parsed = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20), search: z.string().trim().max(100).default(""), status: z.enum(["all", "active", "inactive"]).default("all") }).parse(input);
  const term = parsed.search ? `%${parsed.search.replaceAll("%", "\\%").replaceAll("_", "\\_")}%` : null;
  const where = and(parsed.status === "all" ? undefined : eq(cities.isActive, parsed.status === "active"), term ? or(ilike(cities.name, term), ilike(cities.slug, term), ilike(cities.region, term)) : undefined);
  const [totalRow, cityTotals, allCityCounts] = await Promise.all([
    db.select({ total: count() }).from(cities).where(where),
    db.select({ total: count(), active: sql<number>`count(*) filter (where ${cities.isActive})::int` }).from(cities),
    db.select({ slug: cities.slug, isActive: cities.isActive, activeRestaurants: sql<number>`count(${restaurants.id}) filter (where ${restaurants.isActive})::int` })
      .from(cities).leftJoin(restaurants, eq(restaurants.citySlug, cities.slug)).groupBy(cities.slug, cities.isActive),
  ]);
  const total = Number(totalRow[0]?.total ?? 0);
  const pageCount = Math.ceil(total / parsed.pageSize);
  const page = Math.min(parsed.page, Math.max(1, pageCount));
  const rows = await db.select({ id: cities.id, name: cities.name, slug: cities.slug, country: cities.country, region: cities.region, mapRegionCode: cities.mapRegionCode, priority: cities.priority, isActive: cities.isActive, createdAt: cities.createdAt })
    .from(cities).where(where).orderBy(desc(cities.priority), cities.name).limit(parsed.pageSize).offset((page - 1) * parsed.pageSize);
  const slugs = rows.map((row) => row.slug);
  const [restaurantStats, tenantIds, liveCounts] = slugs.length ? await Promise.all([
    db.select({ citySlug: restaurants.citySlug, total: count(), active: sql<number>`count(*) filter (where ${restaurants.isActive})::int`, ordering: sql<number>`count(*) filter (where ${restaurants.isActive} and ${restaurants.features}->>'onlineStore' = 'true')::int` })
      .from(restaurants).where(inArray(restaurants.citySlug, slugs)).groupBy(restaurants.citySlug),
    db.select({ id: restaurants.id, citySlug: restaurants.citySlug }).from(restaurants).where(inArray(restaurants.citySlug, slugs)),
    db.select({ citySlug: restaurants.citySlug, total: count() }).from(orders).innerJoin(restaurants, eq(orders.restaurantId, restaurants.id)).where(and(inArray(restaurants.citySlug, slugs), sql`${orders.status} not in ('delivered', 'rejected', 'cancelled')`)).groupBy(restaurants.citySlug),
  ]) : [[], [], []];
  const readinessRows = await loadPlatformRestaurantReadiness(tenantIds.map((row) => row.id));
  const stats = new Map(restaurantStats.map((row) => [row.citySlug, { total: Number(row.total), active: Number(row.active), ordering: Number(row.ordering) }]));
  const liveByCity = new Map(liveCounts.map((row) => [row.citySlug, Number(row.total)]));
  const issuesByCity = new Map<string, number>();
  tenantIds.forEach((tenant) => {
    const result = readinessRows.find((row) => row.id === tenant.id);
    if (result?.readiness.status === "blocked") issuesByCity.set(tenant.citySlug, (issuesByCity.get(tenant.citySlug) ?? 0) + 1);
  });
  const activeCityStats = allCityCounts.filter((row) => row.isActive);
  return {
    items: rows.map((city) => {
      const row = stats.get(city.slug) ?? { total: 0, active: 0, ordering: 0 };
      const legacySlug = !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(city.slug);
      return { ...city, mapRegionName: city.mapRegionCode ? pakistanRegionNames.get(city.mapRegionCode) ?? null : null, restaurantCount: row.total, activeRestaurantCount: row.active, orderingRestaurantCount: row.ordering, blockedRestaurantCount: issuesByCity.get(city.slug) ?? 0, liveOrderCount: liveByCity.get(city.slug) ?? 0, legacySlug };
    }),
    page, pageSize: parsed.pageSize, pageCount, total,
    kpis: {
      activeCities: Number(cityTotals[0]?.active ?? 0), totalCities: Number(cityTotals[0]?.total ?? 0),
      activeRestaurants: allCityCounts.reduce((sum, row) => sum + Number(row.activeRestaurants), 0),
      citiesWithoutActiveRestaurants: activeCityStats.filter((row) => Number(row.activeRestaurants) === 0).length,
    },
  };
}

export async function getCityDetail(slug: string) {
  await requireSuperAdmin();
  const parsed = z.string().max(120).parse(slug);
  const city = await db.query.cities.findFirst({ where: eq(cities.slug, parsed) });
  if (!city) return null;
  const [restaurantRows, cityRestaurantIds, liveRows] = await Promise.all([
    db.select({ id: restaurants.id, name: restaurants.name, slug: restaurants.slug, citySlug: restaurants.citySlug, isActive: restaurants.isActive, features: restaurants.features, createdAt: restaurants.createdAt })
      .from(restaurants).where(eq(restaurants.citySlug, city.slug)).orderBy(restaurants.name).limit(101),
    db.select({ id: restaurants.id }).from(restaurants).where(eq(restaurants.citySlug, city.slug)),
    db.select({ total: count() }).from(orders).innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
      .where(and(eq(restaurants.citySlug, city.slug), sql`${orders.status} not in ('delivered', 'rejected', 'cancelled')`)),
  ]);
  const visible = restaurantRows.slice(0, 100);
  const allReadiness = await loadPlatformRestaurantReadiness(cityRestaurantIds.map((row) => row.id));
  const readinessById = new Map(allReadiness.map((row) => [row.id, row.readiness]));
  const tenants = visible.map((row) => ({ id: row.id, name: row.name, slug: row.slug, isActive: row.isActive, features: row.features, createdAt: row.createdAt, readiness: readinessById.get(row.id)?.status ?? "blocked" as const }));
  return {
    city: { id: city.id, name: city.name, slug: city.slug, country: city.country, region: city.region, mapRegionCode: city.mapRegionCode, priority: city.priority, isActive: city.isActive, createdAt: city.createdAt, legacySlug: !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(city.slug), restaurantCount: cityRestaurantIds.length },
    restaurants: tenants, hasMoreRestaurants: restaurantRows.length > 100,
    readinessCounts: { ready: allReadiness.filter((row) => row.readiness.status === "ready").length, blocked: allReadiness.filter((row) => row.readiness.status === "blocked").length, warning: allReadiness.filter((row) => row.readiness.status === "warning").length },
    liveOrderCount: Number(liveRows[0]?.total ?? 0),
  };
}

export async function getCityRestaurantCandidates(input: { citySlug: string; search?: string }) {
  await requireSuperAdmin();
  const parsed = z.object({ citySlug: z.string().max(120), search: z.string().trim().max(100).default("") }).parse(input);
  const city = await db.query.cities.findFirst({ where: eq(cities.slug, parsed.citySlug), columns: { slug: true, isActive: true } });
  if (!city) throw new Error("City not found.");
  const term = parsed.search ? `%${parsed.search.replaceAll("%", "\\%").replaceAll("_", "\\_")}%` : null;
  return db.select({ id: restaurants.id, name: restaurants.name, slug: restaurants.slug, citySlug: restaurants.citySlug })
    .from(restaurants).where(and(ne(restaurants.citySlug, city.slug), term ? or(ilike(restaurants.name, term), ilike(restaurants.slug, term)) : undefined))
    .orderBy(restaurants.name).limit(20);
}

export async function createCity(input: unknown) {
  const actor = await requireSuperAdmin();
  const data = cityFieldsSchema.parse(input);
  const slug = slugSchema.parse(data.slug || data.name);
  validateMapRegion(data.mapRegionCode);
  const existing = await db.query.cities.findFirst({ where: eq(cities.slug, slug), columns: { id: true } });
  if (existing) throw new Error("That city URL slug is already in use.");
  if (data.mapRegionCode) {
    const regionInUse = await db.query.cities.findFirst({ where: eq(cities.mapRegionCode, data.mapRegionCode), columns: { id: true } });
    if (regionInUse) throw new Error("That map region is already assigned to another city.");
  }
  const city = await db.transaction(async (tx) => {
    const [created] = await tx.insert(cities).values({ name: data.name, slug, country: data.country, region: data.region || null, mapRegionCode: data.mapRegionCode || null, priority: data.priority, isActive: data.isActive })
      .returning({ id: cities.id, slug: cities.slug });
    if (!created) throw new Error("City could not be created.");
    await tx.insert(activityLog).values({ action: "platform.city.created", targetType: "city", targetId: created.id, metadata: { actorPlatformAdminId: actor.id, slug } });
    return created;
  });
  invalidateCitySurfaces(slug);
  return { success: true as const, slug: city.slug };
}

export async function updateCity(input: unknown) {
  const actor = await requireSuperAdmin();
  const schema = cityFieldsSchema.extend({ id: z.string().uuid(), oldSlug: z.string().max(120) });
  const data = schema.parse(input);
  const nextSlug = slugSchema.parse(data.slug || data.name);
  validateMapRegion(data.mapRegionCode);
  const changedSlug = nextSlug !== data.oldSlug;
  const result = await db.transaction(async (tx) => {
    const [city] = await tx.select().from(cities).where(eq(cities.id, data.id)).for("update").limit(1);
    if (!city || city.slug !== data.oldSlug) throw new Error("City changed since this form was opened. Refresh and try again.");
    const refs = await tx.select({ total: count() }).from(restaurants).where(eq(restaurants.citySlug, city.slug));
    const restaurantCount = Number(refs[0]?.total ?? 0);
    if (changedSlug) {
      const collision = await tx.query.cities.findFirst({ where: and(eq(cities.slug, nextSlug), sql`${cities.id} <> ${city.id}`), columns: { id: true } });
      if (collision) throw new Error("That city URL slug is already in use.");
    }
    if (data.mapRegionCode) {
      const regionInUse = await tx.query.cities.findFirst({ where: and(eq(cities.mapRegionCode, data.mapRegionCode), sql`${cities.id} <> ${city.id}`), columns: { id: true } });
      if (regionInUse) throw new Error("That map region is already assigned to another city.");
    }
    // Restaurant slugs are globally unique in the existing schema, which is
    // stricter than the required city + restaurant route uniqueness. The FK
    // cascades the city slug atomically to every tenant.
    const [updated] = await tx.update(cities).set({ name: data.name, slug: nextSlug, country: data.country, region: data.region || null, mapRegionCode: data.mapRegionCode || null, priority: data.priority, updatedAt: new Date() }).where(eq(cities.id, city.id)).returning({ id: cities.id, slug: cities.slug });
    if (!updated) throw new Error("City could not be updated.");
    await tx.insert(activityLog).values({ action: "platform.city.updated", targetType: "city", targetId: city.id, metadata: { actorPlatformAdminId: actor.id, oldSlug: city.slug, newSlug: nextSlug, affectedRestaurants: restaurantCount } });
    return { success: true as const, slug: updated.slug, affectedRestaurants: changedSlug ? restaurantCount : 0 };
  });
  invalidateCitySurfaces(data.oldSlug, result.slug);
  return result;
}

function validateMapRegion(code: string | null | undefined) {
  if (code && !pakistanRegionCodes.has(code)) throw new Error("Choose a tehsil from the Pakistan map region list.");
}

export async function setCityActive(input: { id: string; isActive: boolean; confirmLiveOrders?: boolean }) {
  const actor = await requireSuperAdmin();
  const parsed = z.object({ id: z.string().uuid(), isActive: z.boolean(), confirmLiveOrders: z.boolean().default(false) }).parse(input);
  const impact = await db.transaction(async (tx) => {
    const [city] = await tx.select({ id: cities.id, slug: cities.slug, isActive: cities.isActive }).from(cities).where(eq(cities.id, parsed.id)).for("update").limit(1);
    if (!city) throw new Error("City not found.");
    if (city.isActive === parsed.isActive) return { changed: false, slug: city.slug, restaurants: 0, active: 0, liveOrders: 0 };
    const [counts] = await tx.select({ restaurants: count(), active: sql<number>`count(*) filter (where ${restaurants.isActive})::int` }).from(restaurants).where(eq(restaurants.citySlug, city.slug));
    const [live] = await tx.select({ orders: count() }).from(orders).innerJoin(restaurants, eq(orders.restaurantId, restaurants.id)).where(and(eq(restaurants.citySlug, city.slug), sql`${orders.status} not in ('delivered', 'rejected', 'cancelled')`));
    if (!parsed.isActive && Number(live?.orders ?? 0) > 0 && !parsed.confirmLiveOrders) throw new Error(`There are ${Number(live?.orders ?? 0)} live orders in this city. Review the impact and confirm deactivation again.`);
    await tx.update(cities).set({ isActive: parsed.isActive, updatedAt: new Date() }).where(eq(cities.id, city.id));
    await tx.insert(activityLog).values({ action: parsed.isActive ? "platform.city.activated" : "platform.city.deactivated", targetType: "city", targetId: city.id, metadata: { actorPlatformAdminId: actor.id, tenantCount: Number(counts?.restaurants ?? 0), activeTenantCount: Number(counts?.active ?? 0) } });
    return { changed: true, slug: city.slug, restaurants: Number(counts?.restaurants ?? 0), active: Number(counts?.active ?? 0), liveOrders: Number(live?.orders ?? 0) };
  });
  if (impact.changed) invalidateCitySurfaces(impact.slug);
  return { success: true as const, impact: { restaurants: impact.restaurants, activeRestaurants: impact.active, liveOrders: impact.liveOrders } };
}

export async function moveRestaurantToCity(input: { restaurantId: string; destinationSlug: string }) {
  const actor = await requireSuperAdmin();
  const parsed = z.object({ restaurantId: z.string().uuid(), destinationSlug: slugSchema }).parse(input);
  const result = await db.transaction(async (tx) => {
    const [restaurant] = await tx.select({ id: restaurants.id, name: restaurants.name, slug: restaurants.slug, citySlug: restaurants.citySlug })
      .from(restaurants).where(eq(restaurants.id, parsed.restaurantId)).for("update").limit(1);
    if (!restaurant) throw new Error("Restaurant not found.");
    const [destination] = await tx.select({ slug: cities.slug, isActive: cities.isActive }).from(cities).where(eq(cities.slug, parsed.destinationSlug)).for("share").limit(1);
    if (!destination || !destination.isActive) throw new Error("Choose an active destination city.");
    if (restaurant.citySlug === destination.slug) return { success: true as const, citySlug: destination.slug, restaurantName: restaurant.name, oldCitySlug: restaurant.citySlug, restaurantSlug: restaurant.slug };
    const collision = await tx.query.restaurants.findFirst({ where: and(eq(restaurants.citySlug, destination.slug), eq(restaurants.slug, restaurant.slug)), columns: { id: true } });
    if (collision) throw new Error("A restaurant with this public URL slug already exists in the destination city.");
    await tx.update(restaurants).set({ citySlug: destination.slug }).where(eq(restaurants.id, restaurant.id));
    await tx.insert(activityLog).values({ action: "platform.restaurant.city_moved", targetType: "restaurant", targetId: restaurant.id, metadata: { actorPlatformAdminId: actor.id, oldCitySlug: restaurant.citySlug, newCitySlug: destination.slug, publicRouteChanged: true } });
    return { success: true as const, citySlug: destination.slug, restaurantName: restaurant.name, oldCitySlug: restaurant.citySlug, restaurantSlug: restaurant.slug };
  });
  invalidateCitySurfaces(result.oldCitySlug, result.citySlug);
  revalidatePath(`/${encodeURIComponent(result.oldCitySlug)}/${encodeURIComponent(result.restaurantSlug)}`);
  revalidatePath(`/${encodeURIComponent(result.citySlug)}/${encodeURIComponent(result.restaurantSlug)}`);
  return result;
}

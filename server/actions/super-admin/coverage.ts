"use server";

import { count, desc, eq, sql } from "drizzle-orm";
import { db } from "@/database/db";
import { cities, restaurants } from "@/database/schema";
import { getSession } from "@/lib/auth/session";
import { loadPlatformRestaurantReadiness } from "@/lib/super-admin/restaurant-readiness";
import { restaurantFeaturesSchema } from "@/lib/restaurant-features";

const MAX_MAP_RESTAURANTS = 1_000;
const MAX_MAP_CITIES = 1_000;

async function requireSuperAdmin() {
  const session = await getSession();
  if (!session || session.role !== "super-admin") throw new Error("Unauthorized: Super Admin access required.");
}

function getCoordinates(latitude: string | null, longitude: string | null) {
  const lat = latitude === null ? Number.NaN : Number(latitude);
  const lng = longitude === null ? Number.NaN : Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return { latitude: null, longitude: null, coordinateIssue: "missing" as const };
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180 || (lat === 0 && lng === 0)) {
    return { latitude: null, longitude: null, coordinateIssue: "invalid" as const };
  }
  return { latitude: lat, longitude: lng, coordinateIssue: null };
}

/** Lightweight, bounded dataset for the Super Admin map; readiness is shared with Launch Readiness. */
export async function getCoverageData() {
  await requireSuperAdmin();

  const [cityRows, cityStats, activeCityRows, metricRows, restaurantTotalRows, tenantRows] = await Promise.all([
    db.select({ id: cities.id, name: cities.name, slug: cities.slug, isActive: cities.isActive, priority: cities.priority })
      .from(cities).orderBy(desc(cities.priority), cities.name).limit(MAX_MAP_CITIES + 1),
    db.select({
      slug: cities.slug,
      total: count(restaurants.id),
      active: sql<number>`count(${restaurants.id}) filter (where ${restaurants.isActive})::int`,
      listing: sql<number>`count(${restaurants.id}) filter (where ${restaurants.id} is not null and coalesce(${restaurants.features}->>'onlineStore', 'false') <> 'true')::int`,
      digital: sql<number>`count(${restaurants.id}) filter (where ${restaurants.id} is not null and ${restaurants.features}->>'onlineStore' = 'true' and coalesce(${restaurants.features}->>'delivery', 'false') <> 'true')::int`,
      commerce: sql<number>`count(${restaurants.id}) filter (where ${restaurants.id} is not null and ${restaurants.features}->>'onlineStore' = 'true' and ${restaurants.features}->>'delivery' = 'true')::int`,
    }).from(cities).leftJoin(restaurants, eq(restaurants.citySlug, cities.slug)).groupBy(cities.slug),
    db.select({ total: count() }).from(cities).where(eq(cities.isActive, true)),
    db.select({
      total: count(),
      active: sql<number>`count(*) filter (where ${restaurants.isActive})::int`,
      ordering: sql<number>`count(*) filter (where ${restaurants.isActive} and ${restaurants.features}->>'onlineStore' = 'true')::int`,
      commerce: sql<number>`count(*) filter (where ${restaurants.isActive} and ${restaurants.features}->>'onlineStore' = 'true' and ${restaurants.features}->>'delivery' = 'true')::int`,
      missingCoordinates: sql<number>`count(*) filter (where ${restaurants.latitude} is null or ${restaurants.longitude} is null or ${restaurants.latitude} < -90 or ${restaurants.latitude} > 90 or ${restaurants.longitude} < -180 or ${restaurants.longitude} > 180 or (${restaurants.latitude} = 0 and ${restaurants.longitude} = 0))::int`,
    }).from(restaurants),
    db.select({ total: count() }).from(restaurants),
    db.select({
      id: restaurants.id,
      name: restaurants.name,
      slug: restaurants.slug,
      citySlug: restaurants.citySlug,
      cityName: cities.name,
      cityIsActive: cities.isActive,
      location: restaurants.location,
      logoUrl: restaurants.logoUrl,
      latitude: restaurants.latitude,
      longitude: restaurants.longitude,
      isActive: restaurants.isActive,
      maxDeliveryRadiusKm: restaurants.maxDeliveryRadiusKm,
      features: restaurants.features,
    }).from(restaurants).leftJoin(cities, eq(restaurants.citySlug, cities.slug))
      .orderBy(restaurants.name, restaurants.id).limit(MAX_MAP_RESTAURANTS + 1),
  ]);

  const totalRestaurants = Number(restaurantTotalRows[0]?.total ?? 0);
  const restaurantsTruncated = totalRestaurants > MAX_MAP_RESTAURANTS;
  const citiesTruncated = cityRows.length > MAX_MAP_CITIES;
  const visibleTenantRows = tenantRows.slice(0, MAX_MAP_RESTAURANTS);
  const readinessRows = await loadPlatformRestaurantReadiness(visibleTenantRows.map((row) => row.id));
  const readinessById = new Map(readinessRows.map((row) => [row.id, row.readiness]));
  const statsByCity = new Map(cityStats.map((row) => [row.slug, row]));
  const citiesForResponse = cityRows.slice(0, MAX_MAP_CITIES).map((city) => {
    const stats = statsByCity.get(city.slug);
    const cityTenantRows = visibleTenantRows.filter((tenant) => tenant.citySlug === city.slug);
    const blocked = cityTenantRows.reduce((total, tenant) => total + Number(readinessById.get(tenant.id)?.status === "blocked"), 0);
    return {
      ...city,
      totalRestaurants: Number(stats?.total ?? 0),
      activeRestaurants: Number(stats?.active ?? 0),
      listingRestaurants: Number(stats?.listing ?? 0),
      digitalRestaurants: Number(stats?.digital ?? 0),
      commerceRestaurants: Number(stats?.commerce ?? 0),
      blockedRestaurants: blocked,
      readinessPartial: Number(stats?.total ?? 0) > cityTenantRows.length,
    };
  });

  const mapRestaurants = visibleTenantRows.map((tenant) => {
    const coordinate = getCoordinates(tenant.latitude, tenant.longitude);
    const featuresResult = restaurantFeaturesSchema.safeParse(tenant.features);
    const features = featuresResult.success ? featuresResult.data : { whatsapp: false, qr: false, delivery: false, pickup: false, dineIn: false, onlineStore: false };
    const readiness = readinessById.get(tenant.id);
    const radius = Number(tenant.maxDeliveryRadiusKm);
    const validRadius = Number.isFinite(radius) && radius > 0 && radius <= 500 ? radius : null;
    return {
      id: tenant.id,
      name: tenant.name,
      slug: tenant.slug,
      citySlug: tenant.citySlug,
      cityName: tenant.cityName,
      cityIsActive: tenant.cityIsActive,
      address: tenant.location,
      logoUrl: tenant.logoUrl,
      ...coordinate,
      active: tenant.isActive,
      type: readiness?.model ?? (features.onlineStore ? (features.delivery ? "commerce" as const : "digital" as const) : "listing" as const),
      readinessStatus: readiness?.status ?? "blocked" as const,
      blockerCount: readiness?.blockers.length ?? 0,
      capabilities: { onlineStore: features.onlineStore, delivery: features.delivery, pickup: features.pickup, dineIn: features.dineIn },
      deliveryRadiusKm: features.delivery && coordinate.coordinateIssue === null ? validRadius : null,
      coordinateIssue: coordinate.coordinateIssue,
    };
  });

  const metrics = metricRows[0];
  return {
    cities: citiesForResponse,
    restaurants: mapRestaurants,
    totalRestaurants,
    restaurantsTruncated,
    citiesTruncated,
    metrics: {
      activeCities: Number(activeCityRows[0]?.total ?? 0),
      activeRestaurants: Number(metrics?.active ?? 0),
      orderingRestaurants: Number(metrics?.ordering ?? 0),
      commerceRestaurants: Number(metrics?.commerce ?? 0),
      missingCoordinates: Number(metrics?.missingCoordinates ?? 0),
    },
  };
}

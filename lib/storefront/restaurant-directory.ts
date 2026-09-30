import "server-only";

import { unstable_cache } from "next/cache";
import { and, asc, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { db } from "@/database/db";
import { restaurants, tenantSettings } from "@/database/schema";
import { restaurantFeaturesSchema } from "@/lib/restaurant-features";
import { businessHoursSchema, isWithinBusinessHours } from "@/lib/store-hours";

const PAGE_SIZE = 5;

export interface RestaurantDirectoryFilters {
  delivery: boolean;
  pickup: boolean;
}

export interface PublicRestaurantListing {
  id: string;
  name: string;
  slug: string;
  citySlug: string;
  logoUrl: string | null;
  location: string | null;
  phoneNumber: string | null;
  rating: number | null;
  reviewCount: number;
  deliveryEnabled: boolean;
  pickupEnabled: boolean;
  keywords: string[];
  isOpen: boolean;
  isPaused: boolean;
}

export interface RestaurantDirectoryPage {
  restaurants: PublicRestaurantListing[];
  total: number;
  page: number;
  pageCount: number;
  pageSize: number;
  search: string;
}

interface RestaurantDirectoryRow {
  id: string;
  name: string;
  slug: string;
  citySlug: string;
  logoUrl: string | null;
  bannerUrl: string | null;
  phoneNumber: string | null;
  location: string | null;
  averageRating: number | null;
  reviewCount: number | null;
  features: unknown;
  discoveryKeywords: string[];
}

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

async function getCachedRestaurants(citySlug: string, page: number, search: string, filters: RestaurantDirectoryFilters) {
  const conditions = [eq(restaurants.citySlug, citySlug), eq(restaurants.isActive, true)];
  if (search) {
    const pattern = `%${escapeLikePattern(search)}%`;
    conditions.push(or(
      ilike(restaurants.name, pattern),
      ilike(sql`coalesce(${restaurants.location}, '')`, pattern),
      ilike(sql`array_to_string(${restaurants.discoveryKeywords}, ' ')`, pattern),
    )!);
  }
  if (filters.delivery && filters.pickup) {
    conditions.push(sql`(${restaurants.features}->>'delivery' = 'true' OR ${restaurants.features}->>'pickup' = 'true')`);
  } else if (filters.delivery || filters.pickup) {
    conditions.push(sql`(${restaurants.features}->>${filters.delivery ? "delivery" : "pickup"}) = 'true'`);
  }
  const where = and(...conditions);
  const getPageRows = (pageNumber: number) => db.select({
    id: restaurants.id,
    name: restaurants.name,
    slug: restaurants.slug,
    citySlug: restaurants.citySlug,
    logoUrl: restaurants.logoUrl,
    bannerUrl: restaurants.bannerUrl,
    phoneNumber: restaurants.phoneNumber,
    location: restaurants.location,
    averageRating: restaurants.averageRating,
    reviewCount: restaurants.reviewCount,
    features: restaurants.features,
    discoveryKeywords: restaurants.discoveryKeywords,
  }).from(restaurants)
    .where(where)
    .orderBy(desc(sql`coalesce(${restaurants.averageRating}, 0)`), desc(sql`coalesce(${restaurants.reviewCount}, 0)`), asc(restaurants.name))
    .limit(PAGE_SIZE)
    .offset((pageNumber - 1) * PAGE_SIZE);

  const [countRows, firstPageRows] = await Promise.all([
    db.select({ total: sql<number>`count(*)::int` }).from(restaurants).where(where),
    getPageRows(page),
  ]);
  const total = Number(countRows[0]?.total ?? 0);
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const rows: RestaurantDirectoryRow[] = safePage === page ? firstPageRows : await getPageRows(safePage);

  return { rows, total, pageCount, page: safePage };
}

export async function getRestaurantDirectory(citySlug: string, requestedPage: number, search: string, filters: RestaurantDirectoryFilters): Promise<RestaurantDirectoryPage> {
  const normalizedSearch = search.trim().slice(0, 80);
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const getCachedPage = unstable_cache(
    () => getCachedRestaurants(citySlug, page, normalizedSearch, filters),
    ["public-restaurant-directory-v2", citySlug, String(page), normalizedSearch, String(filters.delivery), String(filters.pickup)],
    { revalidate: 45, tags: ["restaurants", `restaurants-city-${citySlug}`] },
  );
  const result = await getCachedPage();
  const ids = result.rows.map((restaurant) => restaurant.id);
  const settings = ids.length
    ? await db.select({ restaurantId: tenantSettings.restaurantId, key: tenantSettings.key, value: tenantSettings.value })
      .from(tenantSettings)
      .where(and(
        inArray(tenantSettings.restaurantId, ids),
        inArray(tenantSettings.key, ["is_store_open", "store_pause_until", "business_hours"]),
      ))
    : [];
  const settingsByRestaurant = new Map<string, Map<string, string>>();
  for (const setting of settings) {
    const values = settingsByRestaurant.get(setting.restaurantId) ?? new Map<string, string>();
    values.set(setting.key, setting.value);
    settingsByRestaurant.set(setting.restaurantId, values);
  }

  const now = new Date();
  const listings = result.rows.map((restaurant): PublicRestaurantListing => {
    const values = settingsByRestaurant.get(restaurant.id);
    const pauseUntilValue = values?.get("store_pause_until");
    const pauseUntil = pauseUntilValue ? Date.parse(pauseUntilValue) : Number.NaN;
    const isPaused = Number.isFinite(pauseUntil) && pauseUntil > now.getTime();
    let isOpen = !isPaused && values?.get("is_store_open") !== "false";
    const hoursValue = values?.get("business_hours");
    if (isOpen && hoursValue !== undefined) {
      try {
        const hours = businessHoursSchema.safeParse(JSON.parse(hoursValue));
        isOpen = hours.success && isWithinBusinessHours(hours.data, now);
      } catch {
        isOpen = false;
      }
    }
    const features = restaurantFeaturesSchema.safeParse(restaurant.features);
    const parsedFeatures = features.success ? features.data : null;
    return {
      id: restaurant.id,
      name: restaurant.name,
      slug: restaurant.slug,
      citySlug: restaurant.citySlug,
      logoUrl: restaurant.logoUrl?.trim() || null,
      location: restaurant.location,
      phoneNumber: restaurant.phoneNumber?.trim() || null,
      rating: restaurant.averageRating !== null && restaurant.averageRating > 0 ? restaurant.averageRating : null,
      reviewCount: restaurant.reviewCount ?? 0,
      deliveryEnabled: parsedFeatures?.delivery ?? false,
      pickupEnabled: parsedFeatures?.pickup ?? false,
      keywords: restaurant.discoveryKeywords,
      isOpen,
      isPaused,
    };
  });

  return { restaurants: listings, total: result.total, page: result.page, pageCount: result.pageCount, pageSize: PAGE_SIZE, search: normalizedSearch };
}

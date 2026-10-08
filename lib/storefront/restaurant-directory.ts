import "server-only";

import { unstable_cache } from "next/cache";
import { and, asc, desc, eq, ilike, or, sql, type SQLWrapper } from "drizzle-orm";
import { unionAll } from "drizzle-orm/pg-core";
import { z } from "zod";
import { db } from "@/database/db";
import { customerAccounts, menuItems, orders, restaurantReviews, restaurantTableSessions, restaurants, reviews } from "@/database/schema";
import { restaurantFeaturesSchema } from "@/lib/restaurant-features";
import { getBatchStoreAvailability } from "@/lib/storefront/store-availability";
import { isPubliclyVisibleReview } from "@/lib/reviews/visibility";

const PAGE_SIZE = 12;
const CANDIDATE_BATCH_SIZE = 40;
const MAX_BATCHES_PER_REQUEST = 5;

export const restaurantDiscoveryInputSchema = z.object({
  citySlug: z.string().trim().min(1).max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  search: z.string().trim().max(80).default(""),
  openNow: z.boolean().default(false),
  delivery: z.boolean().default(false),
  pickup: z.boolean().default(false),
  dineIn: z.boolean().default(false),
  sort: z.enum(["recommended", "nearest", "top-rated"]).default("recommended"),
  latitude: z.number().finite().min(-90).max(90).optional(),
  longitude: z.number().finite().min(-180).max(180).optional(),
  cursor: z.number().int().min(0).max(1_000_000).default(0),
}).superRefine((value, ctx) => {
  if ((value.latitude === undefined) !== (value.longitude === undefined)) {
    ctx.addIssue({ code: "custom", path: ["latitude"], message: "Both coordinates are required." });
  }
});
export type RestaurantDiscoveryInput = z.infer<typeof restaurantDiscoveryInputSchema>;

export interface PublicRestaurantListing {
  id: string;
  name: string;
  slug: string;
  citySlug: string;
  bannerUrl: string | null;
  logoUrl: string | null;
  headline: string | null;
  location: string | null;
  latitude: number;
  longitude: number;
  rating: number | null;
  reviewCount: number;
  deliveryEnabled: boolean;
  pickupEnabled: boolean;
  dineInEnabled: boolean;
  digitalMenuOnly: boolean;
  distanceKm: number | null;
  isOpen: boolean;
  isPaused: boolean;
}

export interface RestaurantDirectoryPage {
  restaurants: PublicRestaurantListing[];
  hasMore: boolean;
  nextCursor: number | null;
  scannedCount: number;
}

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

function distanceKm(latitude: number, longitude: number, targetLatitude: string, targetLongitude: string): number | null {
  const lat = Number(targetLatitude);
  const lng = Number(targetLongitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const deltaLatitude = radians(lat - latitude);
  const deltaLongitude = radians(lng - longitude);
  const a = Math.sin(deltaLatitude / 2) ** 2
    + Math.cos(radians(latitude)) * Math.cos(radians(lat)) * Math.sin(deltaLongitude / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(Math.min(1, Math.max(0, a))), Math.sqrt(1 - Math.min(1, Math.max(0, a))));
}

function buildConditions(input: RestaurantDiscoveryInput) {
  const conditions = [eq(restaurants.citySlug, input.citySlug), eq(restaurants.isActive, true)];
  if (input.search) {
    const pattern = `%${escapeLikePattern(input.search)}%`;
    conditions.push(or(
      ilike(restaurants.name, pattern),
      ilike(sql`coalesce(${restaurants.headline}, '')`, pattern),
      ilike(sql`coalesce(${restaurants.location}, '')`, pattern),
      ilike(sql`array_to_string(${restaurants.discoveryKeywords}, ' ')`, pattern),
    )!);
  }
  if (input.delivery) conditions.push(sql`${restaurants.features}->>'delivery' = 'true'`);
  if (input.pickup) conditions.push(sql`${restaurants.features}->>'pickup' = 'true'`);
  if (input.dineIn) conditions.push(sql`${restaurants.features}->>'dineIn' = 'true'`);
  // In expressions, PostgreSQL can treat an unqualified selected alias as an
  // input column and report ambiguity. Always qualify aggregate columns by
  // their joined relation name.
  if (input.sort === "top-rated") conditions.push(sql`coalesce("restaurant_review_ratings"."rating", 0) > 0`);
  return and(...conditions);
}

function buildRestaurantRatings(citySlug: string, visibleReviewFilter: SQLWrapper) {
  const cityRestaurantIds = sql`select ${restaurants.id} from ${restaurants} where ${restaurants.citySlug} = ${citySlug} and ${restaurants.isActive} = true`;
  const verifiedItemReviews = db.select({
    restaurantId: menuItems.restaurantId,
    ratingTotal: sql<number>`sum(${reviews.rating})::real`.as("rating_total"),
    reviewCount: sql<number>`count(*)::int`.as("review_count"),
  }).from(menuItems)
    .innerJoin(reviews, eq(reviews.menuItemId, menuItems.id))
    .where(and(eq(reviews.verifiedPurchase, true), visibleReviewFilter, sql`${menuItems.restaurantId} in (${cityRestaurantIds})`))
    .groupBy(menuItems.restaurantId)
  const verifiedRestaurantReviews = db.select({
    restaurantId: restaurantReviews.restaurantId,
    ratingTotal: sql<number>`sum(${restaurantReviews.rating})::real`.as("rating_total"),
    reviewCount: sql<number>`count(*)::int`.as("review_count"),
  }).from(restaurantReviews).innerJoin(orders, eq(orders.id, restaurantReviews.orderId)).innerJoin(customerAccounts, eq(customerAccounts.id, restaurantReviews.customerAccountId))
    .where(and(
      sql`${restaurantReviews.restaurantId} in (${cityRestaurantIds})`,
      eq(orders.orderType, "dine_in"), eq(orders.status, "delivered"),
      sql`EXISTS (SELECT 1 FROM ${restaurantTableSessions} closed_session WHERE closed_session.id = ${orders.tableSessionId} AND closed_session.is_open = false)`,
      sql`(${orders.customerAccountId} = ${restaurantReviews.customerAccountId} OR regexp_replace(${orders.customerPhone}, '[^0-9]', '', 'g') = ${customerAccounts.phone})`,
    ))
    .groupBy(restaurantReviews.restaurantId);
  const allVerifiedReviews = unionAll(verifiedItemReviews, verifiedRestaurantReviews).as("all_verified_restaurant_reviews");
  return db.select({
    restaurantId: allVerifiedReviews.restaurantId,
    rating: sql<number>`sum(${allVerifiedReviews.ratingTotal}) / nullif(sum(${allVerifiedReviews.reviewCount}), 0)`.as("rating"),
    reviewCount: sql<number>`sum(${allVerifiedReviews.reviewCount})::int`.as("review_count"),
  }).from(allVerifiedReviews).groupBy(allVerifiedReviews.restaurantId).as("restaurant_review_ratings");
}

async function getCandidateBatch(input: RestaurantDiscoveryInput, cursor: number, limit: number) {
  const visibleReviewFilter = await isPubliclyVisibleReview(reviews.id);
  const ratingStats = buildRestaurantRatings(input.citySlug, visibleReviewFilter);
  const where = buildConditions(input);
  const latitude = input.latitude;
  const longitude = input.longitude;
  const distanceExpression = latitude !== undefined && longitude !== undefined
    ? sql<number>`6371 * 2 * asin(sqrt(least(1, greatest(0,
        power(sin(radians(${restaurants.latitude}::double precision - ${latitude}) / 2), 2)
        + cos(radians(${latitude})) * cos(radians(${restaurants.latitude}::double precision))
        * power(sin(radians(${restaurants.longitude}::double precision - ${longitude}) / 2), 2)
      ))))`
    : sql<number>`null`;
  const orderBy = input.sort === "nearest" && latitude !== undefined && longitude !== undefined
    ? [asc(distanceExpression), asc(restaurants.name), asc(restaurants.id)]
    : [
      desc(sql`coalesce("restaurant_review_ratings"."rating", 0)`),
      desc(sql`coalesce("restaurant_review_ratings"."review_count", 0)`),
      asc(restaurants.name),
      asc(restaurants.id),
    ];

  const query = () => db.select({
    id: restaurants.id,
    name: restaurants.name,
    slug: restaurants.slug,
    citySlug: restaurants.citySlug,
    bannerUrl: restaurants.bannerUrl,
    logoUrl: restaurants.logoUrl,
    headline: restaurants.headline,
    location: restaurants.location,
    latitude: restaurants.latitude,
    longitude: restaurants.longitude,
    maxDeliveryRadiusKm: restaurants.maxDeliveryRadiusKm,
    rating: sql<number | null>`"restaurant_review_ratings"."rating"`,
    reviewCount: sql<number>`"restaurant_review_ratings"."review_count"`,
    features: restaurants.features,
    distanceKm: distanceExpression,
  }).from(restaurants)
    .leftJoin(ratingStats, eq(ratingStats.restaurantId, restaurants.id))
    .where(where)
    .orderBy(...orderBy)
    .limit(limit)
    .offset(cursor);

  // Coordinate-specific results are not cached, so precise location never becomes cache-key data.
  if (latitude !== undefined || input.openNow) return query();
  const cachedQuery = unstable_cache(
    query,
    ["public-restaurant-discovery-v4", input.citySlug, input.search, String(input.delivery), String(input.pickup), String(input.dineIn), input.sort, String(cursor), String(limit)],
    { revalidate: 45, tags: ["restaurants", `restaurants-city-${input.citySlug}`] },
  );
  return cachedQuery();
}

export async function getRestaurantDirectory(input: RestaurantDiscoveryInput): Promise<RestaurantDirectoryPage> {
  const parsedInput = restaurantDiscoveryInputSchema.parse(input);
  const result: PublicRestaurantListing[] = [];
  let cursor = parsedInput.cursor;
  let scannedCount = 0;
  let hasMore = false;
  const now = new Date();

  for (let batchIndex = 0; batchIndex < MAX_BATCHES_PER_REQUEST && result.length < PAGE_SIZE; batchIndex += 1) {
    const candidates = await getCandidateBatch(parsedInput, cursor, CANDIDATE_BATCH_SIZE);
    if (candidates.length === 0) {
      hasMore = false;
      break;
    }
    const availability = await getBatchStoreAvailability(candidates.map(({ id }) => ({ id, isActive: true })), now);
    const selected = candidates.flatMap((row, candidateIndex): Array<{ listing: PublicRestaurantListing; candidateIndex: number }> => {
      const status = availability.get(row.id) ?? { isOpen: false, isPaused: false };
      if (parsedInput.openNow && !status.isOpen) return [];
      const features = restaurantFeaturesSchema.safeParse(row.features);
      const normalizedFeatures = features.success ? features.data : null;
      if (!normalizedFeatures) return [];
      const distance = parsedInput.latitude !== undefined && parsedInput.longitude !== undefined
        ? distanceKm(parsedInput.latitude, parsedInput.longitude, row.latitude, row.longitude)
        : null;
      if (parsedInput.delivery && parsedInput.latitude !== undefined && (distance === null || distance > Number(row.maxDeliveryRadiusKm))) return [];
      return [{ listing: {
        id: row.id,
        name: row.name,
        slug: row.slug,
        citySlug: row.citySlug,
        bannerUrl: row.bannerUrl?.trim() || null,
        logoUrl: row.logoUrl?.trim() || null,
        headline: row.headline?.trim() || null,
        location: row.location?.trim() || null,
        latitude: Number(row.latitude),
        longitude: Number(row.longitude),
        rating: row.rating !== null && row.rating > 0 && Number(row.reviewCount) > 0 ? Number(row.rating) : null,
        reviewCount: Number(row.reviewCount ?? 0),
        deliveryEnabled: normalizedFeatures.delivery,
        pickupEnabled: normalizedFeatures.pickup,
        dineInEnabled: normalizedFeatures.dineIn,
        digitalMenuOnly: !normalizedFeatures.onlineStore,
        distanceKm: distance,
        isOpen: status.isOpen,
        isPaused: status.isPaused,
      }, candidateIndex }];
    });
    if (parsedInput.sort === "recommended") selected.sort((first, second) => Number(second.listing.isOpen) - Number(first.listing.isOpen));
    const remaining = PAGE_SIZE - result.length;
    const selectedForPage = selected.slice(0, remaining);
    result.push(...selectedForPage.map(({ listing }) => listing));
    const consumedInBatch = selected.length > remaining && selectedForPage.length > 0
      ? selectedForPage[selectedForPage.length - 1]!.candidateIndex + 1
      : candidates.length;
    cursor += consumedInBatch;
    scannedCount += consumedInBatch;
    hasMore = consumedInBatch < candidates.length || candidates.length === CANDIDATE_BATCH_SIZE;
    if (!hasMore || result.length >= PAGE_SIZE) break;
  }

  return {
    restaurants: result,
    hasMore,
    nextCursor: hasMore ? cursor : null,
    scannedCount,
  };
}

import "server-only";

import { unstable_cache } from "next/cache";
import { and, asc, desc, eq, gte, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "@/database/db";
import {
  categories,
  customerAccounts,
  itemAddOns,
  itemVariants,
  menuItems,
  orderItems,
  orders,
  restaurantReviews,
  restaurantTableSessions,
  restaurants,
  reviews,
  tenantSettings,
} from "@/database/schema";
import type { StorefrontMenuNavigationItem } from "@/lib/storefront/menu-navigation-types";
import { businessHoursSchema, isWithinBusinessHours } from "@/lib/store-hours";
import { restaurantFeaturesSchema } from "@/lib/restaurant-features";
import { isPubliclyVisibleReview } from "@/lib/reviews/visibility";

const PRODUCT_LIMIT = 12;
const RESTAURANT_LIMIT = 10;
const CATEGORY_LIMIT = 8;
const RECENT_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

export interface CityHomeCategory {
  id: string;
  name: string;
  slug: string;
  itemCount: number;
}

export interface CityHomeRestaurant {
  id: string;
  name: string;
  slug: string;
  citySlug: string;
  logoUrl: string | null;
  imageUrl: string | null;
  location: string | null;
  latitude: number | null;
  longitude: number | null;
  rating: number | null;
  reviewCount: number;
  deliveryEnabled: boolean;
  pickupEnabled: boolean;
  isOpen: boolean;
  isPaused: boolean;
  distanceKm: number | null;
}

export interface CityHomeProduct {
  item: StorefrontMenuNavigationItem;
  restaurant: {
    restaurantId: string;
    restaurantName: string;
    restaurantSlug: string;
    citySlug: string;
  };
  categoryName: string;
  orderCount: number;
  distanceKm: number | null;
  canOrder: boolean;
  dineInOnly: boolean;
}

export interface CityHomeData {
  categories: CityHomeCategory[];
  popular: CityHomeProduct[];
  featured: CityHomeProduct[];
  restaurants: CityHomeRestaurant[];
}

interface CityHomeBase extends CityHomeData {
  restaurantLocations: { restaurantId: string; latitude: string; longitude: string }[];
}

type Coordinates = { latitude: number; longitude: number } | null;

function distanceKm(from: Coordinates, latitude: string, longitude: string): number | null {
  if (!from) return null;
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const dLat = radians(lat - from.latitude);
  const dLng = radians(lng - from.longitude);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(radians(from.latitude)) * Math.cos(radians(lat)) * Math.sin(dLng / 2) ** 2;
  const boundedA = Math.min(1, Math.max(0, a));
  return 6371 * 2 * Math.atan2(Math.sqrt(boundedA), Math.sqrt(1 - boundedA));
}

function distanceOrder<T extends { distanceKm: number | null; canOrder?: boolean; isOpen?: boolean }>(rows: T[]) {
  return [...rows].sort((a, b) => {
    const aActionable = Number(a.canOrder === true && a.isOpen !== false);
    const bActionable = Number(b.canOrder === true && b.isOpen !== false);
    if (aActionable !== bActionable) return bActionable - aActionable;
    if (a.isOpen !== undefined && b.isOpen !== undefined && a.isOpen !== b.isOpen) return Number(b.isOpen) - Number(a.isOpen);
    if (a.distanceKm === null) return b.distanceKm === null ? 0 : 1;
    if (b.distanceKm === null) return -1;
    return a.distanceKm - b.distanceKm;
  });
}

function omitRestaurantLocations({
  categories: homeCategories,
  popular,
  featured,
  restaurants: homeRestaurants,
}: CityHomeBase): CityHomeData {
  return {
    categories: homeCategories,
    popular,
    featured,
    restaurants: homeRestaurants,
  };
}

async function getCityHomeBase(citySlug: string): Promise<CityHomeBase> {
  const now = new Date();
  const recentCutoff = new Date(now.getTime() - RECENT_WINDOW_MS);
  const [restaurantRows, categoryRows, popularRows] = await Promise.all([
    db.select({
      id: restaurants.id,
      name: restaurants.name,
      slug: restaurants.slug,
      citySlug: restaurants.citySlug,
      logoUrl: restaurants.logoUrl,
      bannerUrl: restaurants.bannerUrl,
      location: restaurants.location,
      latitude: restaurants.latitude,
      longitude: restaurants.longitude,
      maxDeliveryRadiusKm: restaurants.maxDeliveryRadiusKm,
      averageRating: restaurants.averageRating,
      reviewCount: restaurants.reviewCount,
      baseDeliveryFee: restaurants.baseDeliveryFee,
      features: restaurants.features,
    }).from(restaurants)
      .where(and(eq(restaurants.citySlug, citySlug), eq(restaurants.isActive, true)))
      .orderBy(desc(restaurants.averageRating), desc(restaurants.reviewCount), asc(restaurants.name))
      .limit(RESTAURANT_LIMIT),
    db.select({
      id: sql<string>`min(${categories.slug})`,
      name: sql<string>`min(${categories.name})`,
      slug: sql<string>`lower(regexp_replace(trim(${categories.name}), '[^a-zA-Z0-9]+', '-', 'g'))`,
      itemCount: sql<number>`count(${menuItems.id})::int`,
    }).from(categories)
      .innerJoin(restaurants, eq(restaurants.id, categories.restaurantId))
      .innerJoin(menuItems, and(eq(menuItems.categoryId, categories.id), eq(menuItems.restaurantId, categories.restaurantId), eq(menuItems.isAvailable, true), eq(menuItems.isArchived, false)))
      .where(and(eq(restaurants.citySlug, citySlug), eq(restaurants.isActive, true), eq(categories.isActive, true), eq(categories.isArchived, false)))
      .groupBy(sql`lower(regexp_replace(trim(${categories.name}), '[^a-zA-Z0-9]+', '-', 'g'))`)
      .orderBy(desc(sql`count(${menuItems.id})`), asc(sql`min(${categories.name})`))
      .limit(CATEGORY_LIMIT),
    getRankedItems(citySlug, recentCutoff, PRODUCT_LIMIT),
  ]);
  const reviewedRestaurantIds = restaurantRows.map((restaurant) => restaurant.id);
  const [itemReviewRatings, restaurantReviewRatings] = reviewedRestaurantIds.length ? await Promise.all([
    db.select({
      restaurantId: menuItems.restaurantId,
      rating: sql<number>`avg(${reviews.rating})::real`,
      reviewCount: sql<number>`count(*)::int`,
    }).from(menuItems)
      .innerJoin(reviews, eq(reviews.menuItemId, menuItems.id))
      .where(and(inArray(menuItems.restaurantId, reviewedRestaurantIds), eq(reviews.verifiedPurchase, true), await isPubliclyVisibleReview(reviews.id)))
      .groupBy(menuItems.restaurantId),
    db.select({
      restaurantId: restaurantReviews.restaurantId,
      rating: sql<number>`avg(${restaurantReviews.rating})::real`,
      reviewCount: sql<number>`count(*)::int`,
    }).from(restaurantReviews).innerJoin(orders, eq(orders.id, restaurantReviews.orderId)).innerJoin(customerAccounts, eq(customerAccounts.id, restaurantReviews.customerAccountId))
      .where(and(
        inArray(restaurantReviews.restaurantId, reviewedRestaurantIds), eq(orders.orderType, "dine_in"), eq(orders.status, "delivered"),
        sql`EXISTS (SELECT 1 FROM ${restaurantTableSessions} closed_session WHERE closed_session.id = ${orders.tableSessionId} AND closed_session.is_open = false)`,
        sql`(${orders.customerAccountId} = ${restaurantReviews.customerAccountId} OR regexp_replace(${orders.customerPhone}, '[^0-9]', '', 'g') = ${customerAccounts.phone})`,
      ))
      .groupBy(restaurantReviews.restaurantId),
  ]) : [[], []];
  const restaurantRatingTotals = new Map<string, { total: number; count: number }>();
  for (const row of [...itemReviewRatings, ...restaurantReviewRatings]) {
    const count = Number(row.reviewCount ?? 0);
    const total = Number(row.rating ?? 0) * count;
    const current = restaurantRatingTotals.get(row.restaurantId) ?? { total: 0, count: 0 };
    restaurantRatingTotals.set(row.restaurantId, { total: current.total + total, count: current.count + count });
  }
  const featuredRows = popularRows.length ? [] : await db.select({
      id: menuItems.id,
      name: menuItems.name,
      description: menuItems.description,
      imageUrl: menuItems.imageUrl,
      basePrice: menuItems.basePrice,
      categoryId: categories.id,
      categoryName: categories.name,
      restaurantId: restaurants.id,
      restaurantName: restaurants.name,
      restaurantSlug: restaurants.slug,
      citySlug: restaurants.citySlug,
      latitude: restaurants.latitude,
      longitude: restaurants.longitude,
      maxDeliveryRadiusKm: restaurants.maxDeliveryRadiusKm,
      features: restaurants.features,
    }).from(menuItems)
      .innerJoin(restaurants, eq(restaurants.id, menuItems.restaurantId))
      .innerJoin(categories, and(eq(categories.id, menuItems.categoryId), eq(categories.restaurantId, menuItems.restaurantId)))
      .where(and(
        eq(restaurants.citySlug, citySlug), eq(restaurants.isActive, true),
        eq(menuItems.isAvailable, true), eq(menuItems.isArchived, false), eq(menuItems.isFeatured, true),
        eq(categories.isActive, true), eq(categories.isArchived, false),
      ))
      .orderBy(desc(menuItems.updatedAt), asc(menuItems.name))
      .limit(PRODUCT_LIMIT);

  // Keep the home menu useful for newly launched restaurants that have no
  // order history and have not manually featured an item yet.
  const menuRows = !popularRows.length && !featuredRows.length ? await db.select({
      id: menuItems.id,
      name: menuItems.name,
      description: menuItems.description,
      imageUrl: menuItems.imageUrl,
      basePrice: menuItems.basePrice,
      categoryId: categories.id,
      categoryName: categories.name,
      restaurantId: restaurants.id,
      restaurantName: restaurants.name,
      restaurantSlug: restaurants.slug,
      citySlug: restaurants.citySlug,
      latitude: restaurants.latitude,
      longitude: restaurants.longitude,
      maxDeliveryRadiusKm: restaurants.maxDeliveryRadiusKm,
      features: restaurants.features,
    }).from(menuItems)
      .innerJoin(restaurants, eq(restaurants.id, menuItems.restaurantId))
      .innerJoin(categories, and(eq(categories.id, menuItems.categoryId), eq(categories.restaurantId, menuItems.restaurantId)))
      .where(and(
        eq(restaurants.citySlug, citySlug), eq(restaurants.isActive, true),
        eq(menuItems.isAvailable, true), eq(menuItems.isArchived, false),
        eq(categories.isActive, true), eq(categories.isArchived, false),
      ))
      .orderBy(desc(menuItems.updatedAt), asc(menuItems.name))
      .limit(PRODUCT_LIMIT) : [];

  const productRows = [...popularRows, ...featuredRows, ...menuRows];
  const restaurantIds = [...new Set([
    ...restaurantRows.map((row) => row.id),
    ...productRows.map((row) => row.restaurantId),
  ])];
  const itemIds = [...new Set(productRows.map((row) => row.id))];
  const [settings, variants, addOns, ratings] = await Promise.all([
    restaurantIds.length ? db.select({ restaurantId: tenantSettings.restaurantId, key: tenantSettings.key, value: tenantSettings.value })
      .from(tenantSettings)
      .where(and(inArray(tenantSettings.restaurantId, restaurantIds), inArray(tenantSettings.key, ["is_store_open", "store_pause_until", "business_hours"]))) : Promise.resolve([]),
    itemIds.length ? db.select({ id: itemVariants.id, menuItemId: itemVariants.menuItemId, name: itemVariants.name, price: itemVariants.price, isAvailable: itemVariants.isAvailable, isArchived: itemVariants.isArchived })
      .from(itemVariants).where(and(inArray(itemVariants.menuItemId, itemIds), eq(itemVariants.isArchived, false))) : Promise.resolve([]),
    itemIds.length ? db.select({ id: itemAddOns.id, menuItemId: itemAddOns.menuItemId, name: itemAddOns.name, price: itemAddOns.price, isAvailable: itemAddOns.isAvailable, isArchived: itemAddOns.isArchived })
      .from(itemAddOns).where(and(inArray(itemAddOns.menuItemId, itemIds), eq(itemAddOns.isArchived, false))) : Promise.resolve([]),
    itemIds.length ? db.select({ menuItemId: menuItems.id, rating: sql<number>`avg(${reviews.rating})::real`, reviewCount: sql<number>`count(*)::int` })
      .from(menuItems)
      .innerJoin(reviews, eq(reviews.menuItemId, menuItems.id))
      .where(and(inArray(menuItems.id, itemIds), eq(reviews.verifiedPurchase, true), await isPubliclyVisibleReview(reviews.id)))
      .groupBy(menuItems.id) : Promise.resolve([]),
  ]);

  const settingsByRestaurant = new Map<string, Map<string, string>>();
  for (const setting of settings) {
    const values = settingsByRestaurant.get(setting.restaurantId) ?? new Map<string, string>();
    values.set(setting.key, setting.value);
    settingsByRestaurant.set(setting.restaurantId, values);
  }
  const availability = (restaurantId: string) => {
    const values = settingsByRestaurant.get(restaurantId);
    const pauseValue = values?.get("store_pause_until");
    const isPaused = pauseValue !== undefined && Number.isFinite(Date.parse(pauseValue)) && Date.parse(pauseValue) > now.getTime();
    if (isPaused || values?.get("is_store_open") === "false") return { isOpen: false, isPaused };
    const hoursValue = values?.get("business_hours");
    if (hoursValue === undefined) return { isOpen: true, isPaused: false };
    try {
      const parsed = businessHoursSchema.safeParse(JSON.parse(hoursValue));
      return { isOpen: parsed.success && isWithinBusinessHours(parsed.data, now), isPaused: false };
    } catch {
      return { isOpen: false, isPaused: false };
    }
  };

  const ratingByItem = new Map(ratings.map((row) => [row.menuItemId, { rating: Number(row.rating), reviewCount: row.reviewCount }]));
  const variantsByItem = new Map<string, typeof variants>();
  for (const variant of variants) variantsByItem.set(variant.menuItemId, [...(variantsByItem.get(variant.menuItemId) ?? []), variant]);
  const addOnsByItem = new Map<string, typeof addOns>();
  for (const addOn of addOns) addOnsByItem.set(addOn.menuItemId, [...(addOnsByItem.get(addOn.menuItemId) ?? []), addOn]);

  const mapProduct = (row: (typeof productRows)[number], orderCount: number): CityHomeProduct => {
    const itemVariants = (variantsByItem.get(row.id) ?? []).filter((variant) => variant.isAvailable !== false);
    const itemAddOns = (addOnsByItem.get(row.id) ?? []).filter((addOn) => addOn.isAvailable !== false);
    const prices = itemVariants.map((variant) => variant.price);
    const displayPrice = prices.length ? Math.min(...prices) : row.basePrice;
    const status = availability(row.restaurantId);
    const parsedFeatures = restaurantFeaturesSchema.safeParse(row.features);
    const restaurantFeatures = parsedFeatures.success ? parsedFeatures.data : null;
    const stats = ratingByItem.get(row.id);
    return {
      item: {
        id: row.id,
        name: row.name,
        description: row.description,
        imageUrl: row.imageUrl,
        basePrice: row.basePrice,
        displayPrice,
        displayPriceFrom: prices.length > 0,
        isAvailable: status.isOpen,
        rating: stats && stats.reviewCount > 0 ? stats.rating : null,
        reviewCount: stats?.reviewCount ?? 0,
        variants: itemVariants.map((variant) => ({ id: variant.id, name: variant.name, price: variant.price })),
        addOns: itemAddOns.map((addOn) => ({ id: addOn.id, name: addOn.name, price: addOn.price })),
      },
      restaurant: { restaurantId: row.restaurantId, restaurantName: row.restaurantName, restaurantSlug: row.restaurantSlug, citySlug: row.citySlug },
      categoryName: row.categoryName,
      orderCount,
      distanceKm: null,
      canOrder: Boolean(restaurantFeatures?.onlineStore && (restaurantFeatures.delivery || restaurantFeatures.pickup) && status.isOpen),
      dineInOnly: Boolean(restaurantFeatures?.dineIn && !restaurantFeatures.delivery && !restaurantFeatures.pickup),
    };
  };

  const popularityMap = new Map<string, number>();
  for (const row of popularRows) popularityMap.set(row.id, row.orderCount);
  const popular = distanceOrder(popularRows.map((row) => mapProduct(row, row.orderCount)));
  const featured = distanceOrder([...featuredRows, ...menuRows].map((row) => mapProduct(row, popularityMap.get(row.id) ?? 0)));

  const mappedRestaurants = distanceOrder(restaurantRows.map((row) => {
    const status = availability(row.id);
    const parsedFeatures = restaurantFeaturesSchema.safeParse(row.features);
    const features = parsedFeatures.success ? parsedFeatures.data : null;
    const ratingStats = restaurantRatingTotals.get(row.id);
    return {
      id: row.id,
      name: row.name,
      slug: row.slug,
      citySlug: row.citySlug,
      logoUrl: row.logoUrl?.trim() || null,
      imageUrl: row.bannerUrl?.trim() || row.logoUrl,
      location: row.location,
      latitude: row.latitude !== null && Number.isFinite(Number(row.latitude)) ? Number(row.latitude) : null,
      longitude: row.longitude !== null && Number.isFinite(Number(row.longitude)) ? Number(row.longitude) : null,
      rating: ratingStats && ratingStats.count > 0 ? ratingStats.total / ratingStats.count : null,
      reviewCount: ratingStats?.count ?? 0,
      deliveryEnabled: features?.delivery ?? false,
      pickupEnabled: features?.pickup ?? false,
      isOpen: status.isOpen,
      isPaused: status.isPaused,
      distanceKm: null,
    };
  }));
  return {
    categories: categoryRows.map((row) => ({ ...row, itemCount: Number(row.itemCount) })),
    popular,
    featured,
    restaurants: mappedRestaurants,
    restaurantLocations: [...new Map([
      ...restaurantRows.map((row) => [row.id, { restaurantId: row.id, latitude: String(row.latitude), longitude: String(row.longitude) }] as const),
      ...productRows.map((row) => [row.restaurantId, { restaurantId: row.restaurantId, latitude: String(row.latitude), longitude: String(row.longitude) }] as const),
    ]).values()],
  };
}

async function getRankedItems(citySlug: string, cutoff: Date, limit: number) {
  return db.select({
    id: menuItems.id,
    name: menuItems.name,
    description: menuItems.description,
    imageUrl: menuItems.imageUrl,
    basePrice: menuItems.basePrice,
    categoryId: categories.id,
    categoryName: categories.name,
    restaurantId: restaurants.id,
    restaurantName: restaurants.name,
    restaurantSlug: restaurants.slug,
    citySlug: restaurants.citySlug,
    latitude: restaurants.latitude,
    longitude: restaurants.longitude,
    maxDeliveryRadiusKm: restaurants.maxDeliveryRadiusKm,
    features: restaurants.features,
    orderCount: sql<number>`sum(${orderItems.quantity})::int`,
  }).from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .innerJoin(menuItems, eq(menuItems.id, orderItems.menuItemId))
    .innerJoin(restaurants, eq(restaurants.id, menuItems.restaurantId))
    .innerJoin(categories, and(eq(categories.id, menuItems.categoryId), eq(categories.restaurantId, menuItems.restaurantId)))
    .where(and(
      eq(restaurants.citySlug, citySlug), eq(restaurants.isActive, true),
      eq(menuItems.isAvailable, true), eq(menuItems.isArchived, false),
      eq(categories.isActive, true), eq(categories.isArchived, false),
      gte(orders.createdAt, cutoff),
      inArray(orders.status, ["approved", "preparing", "ready_for_pickup", "delayed", "out_for_delivery", "delivered"]),
      isNotNull(orderItems.menuItemId),
    ))
    .groupBy(menuItems.id, categories.id, restaurants.id)
    .orderBy(desc(sql`sum(${orderItems.quantity})`), desc(menuItems.updatedAt))
    .limit(limit);
}

export async function getCityHomeData(citySlug: string, coordinates: Coordinates): Promise<CityHomeData> {
  const getCachedBase = unstable_cache(
    () => getCityHomeBase(citySlug),
    ["city-home-discovery-v3", citySlug],
    { revalidate: 45, tags: [`city-home-${citySlug}`, "restaurants"] },
  );
  const data = await getCachedBase();
  if (!coordinates) return omitRestaurantLocations(data);

  // Distance is request-specific and deliberately applied after the city-scoped cache.
  const locations = new Map(data.restaurantLocations.map((restaurant) => [restaurant.restaurantId, restaurant]));
  const sortProducts = (products: CityHomeProduct[]) => distanceOrder(products.map((product) => {
    const location = locations.get(product.restaurant.restaurantId);
    return { ...product, distanceKm: location ? distanceKm(coordinates, location.latitude, location.longitude) : null };
  }));
  const restaurantsWithDistance = data.restaurants.map((restaurant) => {
    const location = locations.get(restaurant.id);
    return { ...restaurant, distanceKm: location ? distanceKm(coordinates, location.latitude, location.longitude) : null };
  });
  return {
    ...omitRestaurantLocations(data),
    popular: sortProducts(data.popular),
    featured: sortProducts(data.featured),
    restaurants: distanceOrder(restaurantsWithDistance),
  };
}

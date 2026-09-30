import "server-only";

import { unstable_cache } from "next/cache";
import { and, asc, desc, eq, gte, inArray, isNotNull, or, sql } from "drizzle-orm";
import { db } from "@/database/db";
import {
  categories,
  deals,
  itemAddOns,
  itemVariants,
  menuItems,
  orderItems,
  orders,
  restaurants,
  reviews,
  tenantSettings,
} from "@/database/schema";
import type { StorefrontMenuNavigationItem } from "@/lib/storefront/menu-navigation-types";
import { businessHoursSchema, isWithinBusinessHours } from "@/lib/store-hours";
import { restaurantFeaturesSchema } from "@/lib/restaurant-features";

const PRODUCT_LIMIT = 12;
const RESTAURANT_LIMIT = 10;
const DEAL_LIMIT = 8;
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
  imageUrl: string | null;
  location: string | null;
  rating: number | null;
  reviewCount: number;
  deliveryEnabled: boolean;
  pickupEnabled: boolean;
  isOpen: boolean;
  isPaused: boolean;
  distanceKm: number | null;
}

export interface CityHomeDeal {
  id: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  originalPrice: number;
  dealPrice: number;
  restaurantName: string;
  restaurantSlug: string;
  citySlug: string;
  isOpen: boolean;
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
}

export interface CityHomeData {
  categories: CityHomeCategory[];
  popular: CityHomeProduct[];
  trending: CityHomeProduct[];
  featured: CityHomeProduct[];
  deals: CityHomeDeal[];
  restaurants: CityHomeRestaurant[];
  hero: { title: string; eyebrow: string; imageUrl: string; href: string } | null;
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
  trending,
  featured,
  deals: homeDeals,
  restaurants: homeRestaurants,
  hero,
}: CityHomeBase): CityHomeData {
  return {
    categories: homeCategories,
    popular,
    trending,
    featured,
    deals: homeDeals,
    restaurants: homeRestaurants,
    hero,
  };
}

async function getCityHomeBase(citySlug: string): Promise<CityHomeBase> {
  const now = new Date();
  const recentCutoff = new Date(now.getTime() - RECENT_WINDOW_MS);
  const weekCutoff = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const [restaurantRows, categoryRows, popularRows, trendingRows, featuredRows, dealRows] = await Promise.all([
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
      slug: sql<string>`min(${categories.slug})`,
      itemCount: sql<number>`count(${menuItems.id})::int`,
    }).from(categories)
      .innerJoin(restaurants, eq(restaurants.id, categories.restaurantId))
      .innerJoin(menuItems, and(eq(menuItems.categoryId, categories.id), eq(menuItems.isAvailable, true), eq(menuItems.isArchived, false)))
      .where(and(eq(restaurants.citySlug, citySlug), eq(restaurants.isActive, true), eq(categories.isActive, true), eq(categories.isArchived, false)))
      .groupBy(sql`lower(${categories.name})`)
      .orderBy(desc(sql`count(${menuItems.id})`), asc(sql`min(${categories.name})`))
      .limit(CATEGORY_LIMIT),
    getRankedItems(citySlug, recentCutoff, PRODUCT_LIMIT),
    getRankedItems(citySlug, weekCutoff, PRODUCT_LIMIT),
    db.select({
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
      .innerJoin(categories, eq(categories.id, menuItems.categoryId))
      .where(and(
        eq(restaurants.citySlug, citySlug), eq(restaurants.isActive, true),
        eq(menuItems.isAvailable, true), eq(menuItems.isArchived, false), eq(menuItems.isFeatured, true),
        eq(categories.isActive, true), eq(categories.isArchived, false),
      ))
      .orderBy(desc(menuItems.updatedAt), asc(menuItems.name))
      .limit(PRODUCT_LIMIT),
    db.select({
      id: deals.id,
      name: deals.name,
      description: deals.description,
      imageUrl: deals.imageUrl,
      originalPrice: deals.originalPrice,
      dealPrice: deals.dealPrice,
      restaurantName: restaurants.name,
      restaurantSlug: restaurants.slug,
      citySlug: restaurants.citySlug,
      restaurantId: restaurants.id,
    }).from(deals)
      .innerJoin(restaurants, eq(restaurants.id, deals.restaurantId))
      .where(and(
        eq(restaurants.citySlug, citySlug), eq(restaurants.isActive, true),
        eq(deals.isActive, true), eq(deals.isArchived, false),
        or(sql`${deals.validFrom} is null`, sql`${deals.validFrom} <= ${now}`),
        or(sql`${deals.validUntil} is null`, sql`${deals.validUntil} >= ${now}`),
      ))
      .orderBy(asc(deals.dealPrice), desc(deals.createdAt))
      .limit(DEAL_LIMIT),
  ]);

  const productRows = [...popularRows, ...trendingRows, ...featuredRows];
  const restaurantIds = [...new Set([
    ...restaurantRows.map((row) => row.id),
    ...productRows.map((row) => row.restaurantId),
    ...dealRows.map((row) => row.restaurantId),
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
      .where(inArray(menuItems.id, itemIds))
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
    };
  };

  const popularityMap = new Map<string, number>();
  for (const row of popularRows) popularityMap.set(row.id, row.orderCount);
  const trendingMap = new Map<string, number>();
  for (const row of trendingRows) trendingMap.set(row.id, row.orderCount);

  const popular = distanceOrder(popularRows.map((row) => mapProduct(row, row.orderCount)));
  const trending = distanceOrder(trendingRows
    .filter((row) => (trendingMap.get(row.id) ?? 0) > 0)
    .map((row) => mapProduct(row, row.orderCount)));
  const featured = distanceOrder(featuredRows.map((row) => mapProduct(row, popularityMap.get(row.id) ?? 0)));

  const mappedRestaurants = distanceOrder(restaurantRows.map((row) => {
    const status = availability(row.id);
    const parsedFeatures = restaurantFeaturesSchema.safeParse(row.features);
    const features = parsedFeatures.success ? parsedFeatures.data : null;
    return {
      id: row.id,
      name: row.name,
      slug: row.slug,
      citySlug: row.citySlug,
      imageUrl: row.bannerUrl?.trim() || row.logoUrl,
      location: row.location,
      rating: row.averageRating && row.averageRating > 0 ? row.averageRating : null,
      reviewCount: row.reviewCount ?? 0,
      deliveryEnabled: features?.delivery ?? false,
      pickupEnabled: features?.pickup ?? false,
      isOpen: status.isOpen,
      isPaused: status.isPaused,
      distanceKm: null,
    };
  }));
  const mappedDeals = dealRows.map((row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    imageUrl: row.imageUrl,
    originalPrice: row.originalPrice,
    dealPrice: row.dealPrice,
    restaurantName: row.restaurantName,
    restaurantSlug: row.restaurantSlug,
    citySlug: row.citySlug,
    isOpen: availability(row.restaurantId).isOpen,
  }));

  const heroDeal = mappedDeals.find((deal) => deal.imageUrl && deal.isOpen);
  const heroProduct = featured.find((product) => product.item.imageUrl && product.canOrder);
  let hero: CityHomeData["hero"] = null;
  if (heroDeal?.imageUrl) {
    hero = {
      title: heroDeal.name,
      eyebrow: "TODAY’S DEAL",
      imageUrl: heroDeal.imageUrl,
      href: `/${heroDeal.citySlug}/${heroDeal.restaurantSlug}`,
    };
  } else if (heroProduct?.item.imageUrl) {
    hero = {
      title: heroProduct.item.name,
      eyebrow: "FEATURED PICK",
      imageUrl: heroProduct.item.imageUrl,
      href: `/${heroProduct.restaurant.citySlug}/${heroProduct.restaurant.restaurantSlug}`,
    };
  }

  return {
    categories: categoryRows.map((row) => ({ ...row, itemCount: Number(row.itemCount) })),
    popular,
    trending,
    featured,
    deals: mappedDeals,
    restaurants: mappedRestaurants,
    hero,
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
    .innerJoin(categories, eq(categories.id, menuItems.categoryId))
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
    ["city-home-discovery-v1", citySlug],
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
    trending: sortProducts(data.trending),
    featured: sortProducts(data.featured),
    restaurants: distanceOrder(restaurantsWithDistance),
  };
}

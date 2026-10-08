import "server-only";

import { unstable_cache } from "next/cache";
import { and, asc, desc, eq, gte, gt, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { db } from "@/database/db";
import {
  categories, customerExplicitInterests, customerFavoriteItems, customerFavoriteRestaurants,
  customerPreferenceSignals, itemAddOns, itemVariants, menuItemDiscoveryTags,
  dealDiscoveryTags, dealSlots, deals, menuItems, orderItems, orders, restaurantDiscoveryTags, restaurants, reviews, tenantSettings,
} from "@/database/schema";
import { businessHoursSchema, isWithinBusinessHours } from "@/lib/store-hours";
import { restaurantFeaturesSchema } from "@/lib/restaurant-features";
import { createDiscoveryContext, MARKETPLACE_TIMEZONE } from "@/lib/discovery/context";
import { buildHomeFeed, buildTasteProfile, createHomeFeedEpoch, HOME_FEED_CONFIG, rankHomeDeals, recencyMultiplier, type HomeFeedCandidate, type HomeFeedDeal, type HomeFeedDTO, type HomeFeedSection, type TasteSignal } from "@/lib/discovery/home-feed";
import { foodFeaturesFromStoredTags, foodFeaturesFromText, foodTasteVector, type FoodFeature, type FoodTasteSources } from "@/lib/discovery/food-features";
import { discoveryTagsFromSearch, legacyItemTagsToDiscoveryTags } from "@/lib/discovery/taxonomy";
import { anonymousDiscoveryProfileSchema, type AnonymousDiscoveryProfile } from "@/lib/customer/anonymous-profile";
import type { CityHomeProduct } from "@/lib/storefront/city-home-data";
import { cosineSimilarity, semanticScore, weightedTasteVector } from "@/lib/reviews/semantic";
import { isPubliclyVisibleReview } from "@/lib/reviews/visibility";

const CANDIDATE_RESTAURANT_LIMIT = 50;
const CANDIDATE_LIMIT = HOME_FEED_CONFIG.candidateLimit;
const ORDER_HISTORY_LINE_LIMIT = 100;
const CANDIDATE_CACHE_SECONDS = 30;
const RECENT_ORDER_WINDOW_DAYS = 180;
const NEW_RESTAURANT_DAYS = 45;

type Coordinates = { latitude: number; longitude: number } | null;
type HomeFeedAccountContext = { customerAccountId: string; explicitInterestTags?: readonly string[] } | null;
type FeedItem = HomeFeedCandidate & { payload: CityHomeProduct; restaurantCoordinates: Coordinates; tasteSources: FoodTasteSources; tasteVector?: number[] };

interface CandidateBase {
  id: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  basePrice: number;
  isAvailable: boolean | null;
  isFeatured: boolean | null;
  legacyTags: unknown;
  itemUpdatedAt: Date | null;
  categoryId: string;
  categoryName: string;
  restaurantId: string;
  restaurantName: string;
  restaurantSlug: string;
  citySlug: string;
  location: string | null;
  latitude: string;
  longitude: string;
  maxDeliveryRadiusKm: string;
  restaurantFeatures: unknown;
  restaurantKeywords: string[];
  restaurantCreatedAt: Date | null;
  restaurantRating: string | number | null;
  restaurantReviewCount: number | null;
  recentOrderCount: number;
}

interface CandidatePool { candidates: FeedItem[]; restaurantTags: Array<{ restaurantId: string; tags: string[] }>; deals: HomeFeedDeal[]; queryCount: number; generatedAtMs: number; itemVectorMs: number; }

function distanceKm(from: Coordinates, latitude: string, longitude: string): number | null {
  if (!from) return null;
  const lat = Number(latitude), lng = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const dLat = radians(lat - from.latitude), dLng = radians(lng - from.longitude);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(radians(from.latitude)) * Math.cos(radians(lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(Math.min(1, Math.max(0, a))), Math.sqrt(1 - Math.min(1, Math.max(0, a))));
}

function getAvailability(settings: readonly { restaurantId: string; key: string; value: string }[], restaurantId: string, now: Date) {
  const values = new Map(settings.filter((row) => row.restaurantId === restaurantId).map(({ key, value }) => [key, value]));
  const pauseValue = values.get("store_pause_until");
  const isPaused = Boolean(pauseValue && Number.isFinite(Date.parse(pauseValue)) && Date.parse(pauseValue) > now.getTime());
  if (isPaused || values.get("is_store_open") === "false") return { isOpen: false, isPaused };
  const hoursValue = values.get("business_hours");
  if (!hoursValue) return { isOpen: true, isPaused: false };
  try {
    const hours = businessHoursSchema.safeParse(JSON.parse(hoursValue));
    return { isOpen: hours.success && isWithinBusinessHours(hours.data, now), isPaused: false };
  } catch {
    return { isOpen: false, isPaused: false };
  }
}

async function getCandidatePool(citySlug: string): Promise<CandidatePool> {
  const now = new Date();
  const cutoff = new Date(now.getTime() - 30 * 86_400_000);
  const newRestaurantCutoff = new Date(now.getTime() - NEW_RESTAURANT_DAYS * 86_400_000);
  const restaurantsQuery = db.select({
    id: restaurants.id, name: restaurants.name, slug: restaurants.slug, citySlug: restaurants.citySlug,
    location: restaurants.location, latitude: restaurants.latitude, longitude: restaurants.longitude,
    maxDeliveryRadiusKm: restaurants.maxDeliveryRadiusKm, features: restaurants.features,
    discoveryKeywords: restaurants.discoveryKeywords, createdAt: restaurants.createdAt,
    averageRating: restaurants.averageRating, reviewCount: restaurants.reviewCount,
  }).from(restaurants)
    .where(and(eq(restaurants.citySlug, citySlug), eq(restaurants.isActive, true)))
    .orderBy(desc(restaurants.averageRating), desc(restaurants.reviewCount), desc(restaurants.createdAt))
    .limit(CANDIDATE_RESTAURANT_LIMIT);
  const [restaurantRows] = await Promise.all([restaurantsQuery]);
  let queryCount = 1;
  if (!restaurantRows.length) return { candidates: [], restaurantTags: [], deals: [], queryCount, generatedAtMs: Date.now(), itemVectorMs: 0 };
  const eligibleRestaurants = restaurantRows.filter((row) => {
    const features = restaurantFeaturesSchema.safeParse(row.features);
    return features.success && features.data.onlineStore && (features.data.delivery || features.data.pickup);
  });
  const eligibleRestaurantIds = eligibleRestaurants.map(({ id }) => id);
  if (!eligibleRestaurantIds.length) return { candidates: [], restaurantTags: [], deals: [], queryCount, generatedAtMs: Date.now(), itemVectorMs: 0 };
  const completedItemOrders = db.select({
    menuItemId: orderItems.menuItemId,
    orderCount: sql<number>`coalesce(sum(${orderItems.quantity}), 0)::int`.as("recent_order_count"),
  }).from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(and(inArray(orders.restaurantId, eligibleRestaurantIds), gte(orders.createdAt, cutoff), eq(orders.status, "delivered"), sql`${orderItems.menuItemId} is not null`))
    .groupBy(orderItems.menuItemId)
    .as("completed_item_orders");
  const rows: CandidateBase[] = await db.select({
    id: menuItems.id, name: menuItems.name, description: menuItems.description,
    imageUrl: menuItems.imageUrl, basePrice: menuItems.basePrice, isAvailable: menuItems.isAvailable,
    isFeatured: menuItems.isFeatured, legacyTags: menuItems.tags, itemUpdatedAt: menuItems.updatedAt,
    categoryId: categories.id, categoryName: categories.name,
    restaurantId: restaurants.id, restaurantName: restaurants.name, restaurantSlug: restaurants.slug,
    citySlug: restaurants.citySlug, location: restaurants.location, latitude: restaurants.latitude,
    longitude: restaurants.longitude, maxDeliveryRadiusKm: restaurants.maxDeliveryRadiusKm,
    restaurantFeatures: restaurants.features, restaurantKeywords: restaurants.discoveryKeywords,
    restaurantCreatedAt: restaurants.createdAt, restaurantRating: restaurants.averageRating,
    restaurantReviewCount: restaurants.reviewCount,
    recentOrderCount: sql<number>`coalesce(${completedItemOrders.orderCount}, 0)::int`,
  }).from(menuItems)
    .innerJoin(restaurants, and(eq(restaurants.id, menuItems.restaurantId), eq(restaurants.isActive, true)))
    .innerJoin(categories, and(eq(categories.id, menuItems.categoryId), eq(categories.restaurantId, menuItems.restaurantId), eq(categories.isActive, true), eq(categories.isArchived, false)))
    .leftJoin(completedItemOrders, eq(completedItemOrders.menuItemId, menuItems.id))
    .where(and(inArray(menuItems.restaurantId, eligibleRestaurantIds), eq(menuItems.isAvailable, true), eq(menuItems.isArchived, false)))
    .orderBy(desc(sql`coalesce(${completedItemOrders.orderCount}, 0)`), desc(menuItems.isFeatured), desc(menuItems.updatedAt), asc(menuItems.name))
    .limit(CANDIDATE_LIMIT);
  queryCount += 1;
  const itemIds = rows.map(({ id }) => id);
  const dealRows = eligibleRestaurantIds.length ? await db.select({
    id: deals.id, restaurantId: deals.restaurantId, name: deals.name, description: deals.description,
    dealPrice: deals.dealPrice, originalPrice: deals.originalPrice,
  }).from(deals).where(and(
    inArray(deals.restaurantId, eligibleRestaurantIds), eq(deals.isActive, true), eq(deals.isArchived, false),
    or(isNull(deals.validFrom), lte(deals.validFrom, now)), or(isNull(deals.validUntil), gt(deals.validUntil, now)),
  )).orderBy(desc(deals.updatedAt)).limit(50) : [];
  if (eligibleRestaurantIds.length) queryCount += 1;
  const dealIds = dealRows.map(({ id }) => id);
  queryCount += [eligibleRestaurantIds.length, itemIds.length, eligibleRestaurantIds.length, itemIds.length, itemIds.length, itemIds.length, 1, 1, dealIds.length, dealIds.length].filter(Boolean).length;
  const [settings, itemTags, restaurantTags, variants, addOns, itemRatings, [cityRatingRow], [platformRatingRow], dealTags, slotNames] = await Promise.all([
    eligibleRestaurantIds.length ? db.select({ restaurantId: tenantSettings.restaurantId, key: tenantSettings.key, value: tenantSettings.value }).from(tenantSettings)
      .where(and(inArray(tenantSettings.restaurantId, eligibleRestaurantIds), inArray(tenantSettings.key, ["is_store_open", "store_pause_until", "business_hours"]))) : Promise.resolve([]),
    itemIds.length ? db.select({ menuItemId: menuItemDiscoveryTags.menuItemId, tagSlug: menuItemDiscoveryTags.tagSlug }).from(menuItemDiscoveryTags).where(inArray(menuItemDiscoveryTags.menuItemId, itemIds)) : Promise.resolve([]),
    eligibleRestaurantIds.length ? db.select({ restaurantId: restaurantDiscoveryTags.restaurantId, tagSlug: restaurantDiscoveryTags.tagSlug }).from(restaurantDiscoveryTags).where(inArray(restaurantDiscoveryTags.restaurantId, eligibleRestaurantIds)) : Promise.resolve([]),
    itemIds.length ? db.select({ id: itemVariants.id, menuItemId: itemVariants.menuItemId, name: itemVariants.name, price: itemVariants.price, isAvailable: itemVariants.isAvailable }).from(itemVariants).where(and(inArray(itemVariants.menuItemId, itemIds), eq(itemVariants.isArchived, false))) : Promise.resolve([]),
    itemIds.length ? db.select({ id: itemAddOns.id, menuItemId: itemAddOns.menuItemId, name: itemAddOns.name, price: itemAddOns.price, isAvailable: itemAddOns.isAvailable }).from(itemAddOns).where(and(inArray(itemAddOns.menuItemId, itemIds), eq(itemAddOns.isArchived, false))) : Promise.resolve([]),
    itemIds.length ? db.select({ menuItemId: reviews.menuItemId, rating: sql<number>`avg(${reviews.rating})::real`, reviewCount: sql<number>`count(*)::int` }).from(reviews).where(and(inArray(reviews.menuItemId, itemIds), eq(reviews.verifiedPurchase, true), await isPubliclyVisibleReview(reviews.id))).groupBy(reviews.menuItemId) : Promise.resolve([]),
    db.select({ rating: sql<number | null>`avg(${reviews.rating})::real` }).from(reviews).innerJoin(menuItems, eq(menuItems.id, reviews.menuItemId)).innerJoin(restaurants, eq(restaurants.id, menuItems.restaurantId)).where(and(eq(restaurants.citySlug, citySlug), eq(reviews.verifiedPurchase, true), await isPubliclyVisibleReview(reviews.id))),
    db.select({ rating: sql<number | null>`avg(${reviews.rating})::real` }).from(reviews).where(and(eq(reviews.verifiedPurchase, true), await isPubliclyVisibleReview(reviews.id))),
    dealIds.length ? db.select({ dealId: dealDiscoveryTags.dealId, tagSlug: dealDiscoveryTags.tagSlug }).from(dealDiscoveryTags).where(inArray(dealDiscoveryTags.dealId, dealIds)) : Promise.resolve([]),
    dealIds.length ? db.select({ dealId: dealSlots.dealId, slotName: dealSlots.slotName, fallbackDisplayName: dealSlots.fallbackDisplayName }).from(dealSlots).where(inArray(dealSlots.dealId, dealIds)).limit(250) : Promise.resolve([]),
  ]);
  const tagsByItem = new Map<string, string[]>(), tagsByRestaurant = new Map<string, string[]>();
  for (const row of itemTags) tagsByItem.set(row.menuItemId, [...(tagsByItem.get(row.menuItemId) ?? []), row.tagSlug]);
  for (const row of restaurantTags) tagsByRestaurant.set(row.restaurantId, [...(tagsByRestaurant.get(row.restaurantId) ?? []), row.tagSlug]);
  const dealTagsById = new Map<string, string[]>(), slotNamesByDeal = new Map<string, string[]>();
  for (const row of dealTags) dealTagsById.set(row.dealId, [...(dealTagsById.get(row.dealId) ?? []), row.tagSlug]);
  for (const row of slotNames) slotNamesByDeal.set(row.dealId, [...(slotNamesByDeal.get(row.dealId) ?? []), row.fallbackDisplayName || row.slotName]);
  const variantsByItem = new Map<string, typeof variants>(), addOnsByItem = new Map<string, typeof addOns>();
  for (const variant of variants) if (variant.isAvailable !== false) variantsByItem.set(variant.menuItemId, [...(variantsByItem.get(variant.menuItemId) ?? []), variant]);
  for (const addOn of addOns) if (addOn.isAvailable !== false) addOnsByItem.set(addOn.menuItemId, [...(addOnsByItem.get(addOn.menuItemId) ?? []), addOn]);
  const ratingsByItem = new Map(itemRatings.map((rating) => [rating.menuItemId, { rating: Number(rating.rating), reviewCount: Number(rating.reviewCount) }]));
  const restaurantsById = new Map(eligibleRestaurants.map((row) => [row.id, row]));
  const candidates: FeedItem[] = [];
  const openByRestaurant = new Map(eligibleRestaurants.map((place) => [place.id, getAvailability(settings, place.id, now).isOpen]));
  for (const row of rows) {
    const place = restaurantsById.get(row.restaurantId);
    if (!place) continue;
    const availability = getAvailability(settings, place.id, now);
    if (!availability.isOpen) continue;
    const features = restaurantFeaturesSchema.safeParse(place.features);
    if (!features.success) continue;
    const restaurantFeaturesValue = features.data;
    const availableVariants = variantsByItem.get(row.id) ?? [];
    const availableAddOns = addOnsByItem.get(row.id) ?? [];
    const variantPrices = availableVariants.map(({ price }) => price);
    const displayPrice = variantPrices.length ? Math.min(...variantPrices) : row.basePrice;
    const stats = ratingsByItem.get(row.id);
    const categoryFeatures = foodFeaturesFromText(row.categoryName);
    const explicitTagSlugs = tagsByItem.get(row.id) ?? [];
    const legacyTag = foodFeaturesFromText(row.name, row.description, row.categoryName, place.name, ...(place.discoveryKeywords ?? []));
    const legacyDiscoveryTags = legacyItemTagsToDiscoveryTags(row.legacyTags);
    const featureSet = new Set<FoodFeature>([
      ...foodFeaturesFromStoredTags(explicitTagSlugs), ...foodFeaturesFromStoredTags(tagsByRestaurant.get(place.id) ?? []),
      ...foodFeaturesFromStoredTags(legacyDiscoveryTags),
      ...categoryFeatures, ...legacyTag,
      ...foodFeaturesFromText(...availableVariants.map(({ name }) => name), ...availableAddOns.map(({ name }) => name)),
    ]);
    const price = Math.max(0, displayPrice);
    const product: CityHomeProduct = {
      item: {
        id: row.id, name: row.name, description: row.description, imageUrl: row.imageUrl,
        basePrice: row.basePrice, displayPrice, displayPriceFrom: variantPrices.length > 0,
        isAvailable: row.isAvailable === true, rating: stats?.reviewCount ? stats.rating : null, reviewCount: stats?.reviewCount ?? 0,
        variants: availableVariants.map(({ id, name, price: variantPrice }) => ({ id, name, price: variantPrice })),
        addOns: availableAddOns.map(({ id, name, price: addOnPrice }) => ({ id, name, price: addOnPrice })),
      },
      restaurant: { restaurantId: place.id, restaurantName: place.name, restaurantSlug: place.slug, citySlug: place.citySlug },
      categoryName: row.categoryName, orderCount: Number(row.recentOrderCount), distanceKm: null,
      canOrder: restaurantFeaturesValue.onlineStore && (restaurantFeaturesValue.delivery || restaurantFeaturesValue.pickup),
      dineInOnly: Boolean(restaurantFeaturesValue.dineIn && !restaurantFeaturesValue.delivery && !restaurantFeaturesValue.pickup),
    };
    const updatedAt = row.itemUpdatedAt ?? null;
    const isNewRestaurant = place.createdAt !== null && place.createdAt >= newRestaurantCutoff;
    const tasteSources: FoodTasteSources = {
      explicitTags: explicitTagSlugs,
      category: row.categoryName,
      title: row.name,
      description: row.description,
      variants: availableVariants.map(({ name }) => name),
      addOns: availableAddOns.map(({ name }) => name),
      restaurant: [place.name, ...(place.discoveryKeywords ?? [])],
    };
    const candidate: FeedItem = {
      id: row.id, restaurantId: place.id, restaurantName: place.name, itemName: row.name,
      features: [...featureSet], categoryName: row.categoryName, price,
      orderCount: Number(row.recentOrderCount), rating: stats?.reviewCount ? stats.rating : null,
      reviewCount: stats?.reviewCount ?? 0, cityRatingPrior: cityRatingRow?.rating === null ? null : Number(cityRatingRow?.rating),
      platformRatingPrior: platformRatingRow?.rating === null ? null : Number(platformRatingRow?.rating), isOpen: true, isAvailable: row.isAvailable === true,
      isNewRestaurant, updatedAt, payload: product,
      tasteSources,
      restaurantCoordinates: Number.isFinite(Number(place.latitude)) && Number.isFinite(Number(place.longitude))
        ? { latitude: Number(place.latitude), longitude: Number(place.longitude) } : null,
    };
    candidates.push(candidate);
  }
  const dealsForFeed: HomeFeedDeal[] = dealRows.flatMap((deal) => {
    const place = restaurantsById.get(deal.restaurantId);
    if (!place) return [];
    const features = restaurantFeaturesSchema.safeParse(place.features);
    if (!features.success) return [];
    return [{
      id: deal.id, restaurantId: place.id, name: deal.name, description: deal.description,
      composition: (slotNamesByDeal.get(deal.id) ?? []).join(" "), price: deal.dealPrice,
      originalPrice: deal.originalPrice, isOpen: openByRestaurant.get(place.id) ?? false,
      canOrder: features.data.onlineStore && (features.data.delivery || features.data.pickup),
      tags: dealTagsById.get(deal.id) ?? [],
    }];
  });
  return { candidates, restaurantTags: [...tagsByRestaurant].map(([restaurantId, tags]) => ({ restaurantId, tags })), deals: dealsForFeed, queryCount, generatedAtMs: Date.now(), itemVectorMs: 0 };
}

const getCachedCandidatePool = (citySlug: string) => unstable_cache(
  () => getCandidatePool(citySlug),
  ["customer-home-feed-candidate-pool-v4", citySlug],
  { revalidate: CANDIDATE_CACHE_SECONDS, tags: [`city-home-${citySlug}`, "restaurants"] },
)();

function asDate(value: Date | string | null | undefined): Date | null {
  const date = value instanceof Date ? value : value ? new Date(value) : null;
  return date && Number.isFinite(date.getTime()) ? date : null;
}

function preferenceVersion(weights: Readonly<Record<string, number>>, interests: readonly string[], anonymous?: AnonymousDiscoveryProfile | null) {
  const values = Object.entries(weights).map(([tag, weight]) => `${tag}:${Math.round(weight * 10)}`).sort();
  return [...values, ...[...interests].sort(), ...(anonymous?.explicitInterests ?? []).sort(), ...(anonymous?.recentSearches.slice(0, 5).map((search) => `${search.citySlug}:${search.query}`) ?? []), ...(anonymous?.favoriteItemIds.slice(0, 10) ?? []), ...(anonymous?.recentCartItemIds?.slice(0, 10) ?? [])].join("|") || "cold-start";
}

function safeSelectedAddOnNames(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => typeof entry === "object" && entry !== null && "name" in entry && typeof entry.name === "string" ? [entry.name.slice(0, 80)] : []);
}

async function getAccountSignals(customerAccountId: string, candidateRestaurantIds: readonly string[]) {
  const cutoff = new Date(Date.now() - RECENT_ORDER_WINDOW_DAYS * 86_400_000);
  const [explicitRows, preferenceRows, favoriteItems, favoriteRestaurants, orderLines, triedRestaurantRows] = await Promise.all([
    db.select({ tag: customerExplicitInterests.tagSlug }).from(customerExplicitInterests).where(eq(customerExplicitInterests.customerAccountId, customerAccountId)).limit(20),
    db.select({ tag: customerPreferenceSignals.tagSlug, weight: customerPreferenceSignals.weight, horizon: customerPreferenceSignals.horizon, lastSignalAt: customerPreferenceSignals.lastSignalAt }).from(customerPreferenceSignals).where(eq(customerPreferenceSignals.customerAccountId, customerAccountId)).limit(80),
    db.select({ id: customerFavoriteItems.menuItemId }).from(customerFavoriteItems).where(eq(customerFavoriteItems.customerAccountId, customerAccountId)).orderBy(desc(customerFavoriteItems.createdAt)).limit(50),
    db.select({ id: customerFavoriteRestaurants.restaurantId }).from(customerFavoriteRestaurants).where(eq(customerFavoriteRestaurants.customerAccountId, customerAccountId)).orderBy(desc(customerFavoriteRestaurants.createdAt)).limit(50),
    db.select({ orderId: orders.id, restaurantId: orders.restaurantId, createdAt: orders.createdAt, totalAmount: orders.totalAmount, menuItemId: orderItems.menuItemId, itemName: orderItems.itemName, variantName: orderItems.variantName, selectedAddOns: orderItems.selectedAddOns }).from(orders)
      .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
      .where(and(eq(orders.customerAccountId, customerAccountId), eq(orders.status, "delivered"), gte(orders.createdAt, cutoff)))
      .orderBy(desc(orders.createdAt)).limit(ORDER_HISTORY_LINE_LIMIT),
    candidateRestaurantIds.length ? db.selectDistinct({ restaurantId: orders.restaurantId }).from(orders)
      .where(and(eq(orders.customerAccountId, customerAccountId), eq(orders.status, "delivered"), inArray(orders.restaurantId, [...candidateRestaurantIds])))
      .limit(CANDIDATE_RESTAURANT_LIMIT) : Promise.resolve([]),
  ]);
  return { explicitRows, preferenceRows, favoriteItems, favoriteRestaurants, orderLines, triedRestaurantRows };
}

function preferenceWeights(rows: Awaited<ReturnType<typeof getAccountSignals>>["preferenceRows"], now: Date): Partial<Record<FoodFeature, number>> {
  const weights: Partial<Record<FoodFeature, number>> = {};
  for (const row of rows) {
    const days = Math.max(0, (now.getTime() - row.lastSignalAt.getTime()) / 86_400_000);
    const decay = recencyMultiplier(days);
    for (const feature of foodFeaturesFromStoredTags([row.tag])) weights[feature] = Math.min(40, (weights[feature] ?? 0) + Number(row.weight) / 10 * decay);
  }
  return weights;
}

function accountTasteSignals(lines: Awaited<ReturnType<typeof getAccountSignals>>["orderLines"], triedRestaurantRows: Awaited<ReturnType<typeof getAccountSignals>>["triedRestaurantRows"], now: Date): { signals: TasteSignal[]; tried: Set<string>; seen: Set<string>; totals: number[]; complementary: FoodFeature[] } {
  const byItem = new Map<string, { features: FoodFeature[]; date: Date; orderIds: Set<string> }>();
  const tried = new Set(triedRestaurantRows.map(({ restaurantId }) => restaurantId)), seen = new Set<string>(), totalsByOrder = new Map<string, number>(), baskets = new Map<string, Set<FoodFeature>>();
  for (const line of lines) {
    if (!line.createdAt) continue;
    if (line.menuItemId && now.getTime() - line.createdAt.getTime() <= 7 * 86_400_000) seen.add(line.menuItemId);
    totalsByOrder.set(line.orderId, Number(line.totalAmount));
    const features = foodFeaturesFromText(line.itemName, line.variantName, ...safeSelectedAddOnNames(line.selectedAddOns));
    if (!features.length) continue;
    const itemKey = line.menuItemId ?? line.itemName.trim().toLocaleLowerCase("en");
    const current = byItem.get(itemKey);
    const orderIds = current?.orderIds ?? new Set<string>();
    orderIds.add(line.orderId);
    byItem.set(itemKey, { features: [...new Set([...(current?.features ?? []), ...features])], date: current?.date && current.date > line.createdAt ? current.date : line.createdAt, orderIds });
    const basket = baskets.get(line.orderId) ?? new Set<FoodFeature>();
    features.forEach((feature) => basket.add(feature));
    baskets.set(line.orderId, basket);
  }
  const signals: TasteSignal[] = [...byItem.values()].map((entry) => {
    const orderCount = entry.orderIds.size;
    return { features: entry.features, kind: orderCount > 1 ? "repeatOrder" : "completedOrder", occurredAt: entry.date, count: orderCount };
  });
  const pairCounts = new Map<string, number>();
  for (const features of baskets.values()) {
    const values = [...features];
    for (let left = 0; left < values.length; left++) for (let right = left + 1; right < values.length; right++) {
      const key = [values[left], values[right]].sort().join(":");
      pairCounts.set(key, (pairCounts.get(key) ?? 0) + 1);
    }
  }
  const complementary = [...pairCounts].filter(([, count]) => count >= 2).sort((a, b) => b[1] - a[1]).flatMap(([pair]) => pair.split(":" ) as FoodFeature[]).filter((feature, index, values) => values.indexOf(feature) === index).slice(0, 3);
  return { signals, tried, seen, totals: [...totalsByOrder.values()], complementary };
}

function anonymousTasteSignals(profile: AnonymousDiscoveryProfile | null, citySlug: string, now: Date, candidateMap: ReadonlyMap<string, FeedItem>, restaurantFeatures: ReadonlyMap<string, readonly FoodFeature[]>): { signals: TasteSignal[]; interests: FoodFeature[]; favoriteItems: Set<string>; seenItems: Set<string>; repeatedImpressionItems: Set<string>; triedRestaurants: Set<string> } {
  // Anonymous restaurant IDs describe recently viewed places, not completed
  // orders. Keep those views as weak preference signals without calling them tried.
  const signals: TasteSignal[] = [], interests = new Set<FoodFeature>(), favoriteItems = new Set(profile?.favoriteItemIds ?? []), seenItems = new Set(profile?.recentItemIds ?? []), repeatedImpressionItems = new Set<string>(), triedRestaurants = new Set<string>();
  if (!profile) return { signals, interests: [], favoriteItems, seenItems, repeatedImpressionItems, triedRestaurants };
  for (const tag of profile.explicitInterests) foodFeaturesFromStoredTags([tag]).forEach((feature) => interests.add(feature));
  for (const search of profile.recentSearches) {
    if (search.citySlug !== citySlug) continue;
    const features = foodFeaturesFromText(search.query);
    for (const tag of discoveryTagsFromSearch(search.query)) foodFeaturesFromStoredTags([tag]).forEach((feature) => interests.add(feature));
    signals.push({ features, kind: "search", occurredAt: asDate(search.lastUsedAt) ?? now });
  }
  for (const id of profile.recentItemIds) {
    const item = candidateMap.get(id);
    if (item) signals.push({ features: item.features, kind: "itemView", occurredAt: now });
  }
  for (const id of profile.recentCartItemIds ?? []) {
    const item = candidateMap.get(id);
    if (item) signals.push({ features: item.features, kind: "cart", occurredAt: now });
  }
  for (const id of profile.favoriteItemIds) {
    const item = candidateMap.get(id);
    if (item) signals.push({ features: item.features, kind: "favorite", occurredAt: now });
  }
  for (const impression of profile.recentImpressionItems ?? []) {
    if (impression.citySlug !== citySlug) continue;
    const item = candidateMap.get(impression.itemId);
    if (!item) continue;
    signals.push({ features: item.features, kind: "impression", occurredAt: asDate(impression.lastImpressedAt) ?? now, count: Math.min(3, impression.count) });
    if (impression.count >= 3) repeatedImpressionItems.add(impression.itemId);
  }
  for (const restaurantId of profile.recentRestaurantIds) {
    const features = restaurantFeatures.get(restaurantId) ?? [];
    if (features.length) signals.push({ features, kind: "restaurantView", occurredAt: now });
  }
  return { signals, interests: [...interests], favoriteItems, seenItems, repeatedImpressionItems, triedRestaurants };
}

export type PublicHomeFeed = { epoch: string; sections: Array<{ id: string; title: string; reasonLabel?: string; items: CityHomeProduct[] }>; dealIds: string[]; dealTitle: string };

export async function getPersonalizedHomeFeed(input: {
  citySlug: string;
  coordinates?: Coordinates;
  customer?: HomeFeedAccountContext;
  anonymousProfile?: unknown;
  now?: Date;
}): Promise<PublicHomeFeed> {
  const startedAt = performance.now();
  const now = input.now ?? new Date();
  const parsedAnonymous = input.customer ? null : anonymousDiscoveryProfileSchema.safeParse(input.anonymousProfile);
  const anonymous = parsedAnonymous?.success ? parsedAnonymous.data : null;
  const candidatePoolStartedAt = performance.now();
  const candidatePoolRequestStartedAt = Date.now();
  const cachedCandidatePool = await getCachedCandidatePool(input.citySlug);
  // Next's persistent cache serializes Date values as strings. Restore the
  // ranking DTO's timestamp type at the cache boundary before scoring/epoch work.
  const candidatePool: CandidatePool = {
    ...cachedCandidatePool,
    candidates: cachedCandidatePool.candidates.map((candidate) => ({
      ...candidate,
      updatedAt: asDate(candidate.updatedAt),
    })),
  };
  const { candidates: baseCandidates, restaurantTags, deals } = candidatePool;
  const candidateDbQueryCount = candidatePool.generatedAtMs >= candidatePoolRequestStartedAt ? candidatePool.queryCount : 0;
  const candidatePoolMs = Math.round(performance.now() - candidatePoolStartedAt);
  const candidateMap = new Map(baseCandidates.map((candidate) => [candidate.id, candidate]));
  const profileStartedAt = performance.now();
  const candidateRestaurantIds = [...new Set(baseCandidates.map(({ restaurantId }) => restaurantId))];
  const accountSignals = input.customer ? await getAccountSignals(input.customer.customerAccountId, candidateRestaurantIds) : null;
  const profileReadMs = Math.round(performance.now() - profileStartedAt);
  const preferenceBase = accountSignals ? preferenceWeights(accountSignals.preferenceRows, now) : {};
  const accountTaste = accountSignals ? accountTasteSignals(accountSignals.orderLines, accountSignals.triedRestaurantRows, now) : { signals: [] as TasteSignal[], tried: new Set<string>(), seen: new Set<string>(), totals: [], complementary: [] as FoodFeature[] };
  const restaurantFeaturesById = new Map(restaurantTags.map(({ restaurantId, tags }) => [restaurantId, foodFeaturesFromStoredTags(tags)]));
  const anonTaste = anonymousTasteSignals(anonymous, input.citySlug, now, candidateMap, restaurantFeaturesById);
  const explicitRows = input.customer?.explicitInterestTags ?? accountSignals?.explicitRows.map(({ tag }) => tag) ?? [];
  const explicitFeatures = [...new Set([
    ...explicitRows.flatMap((tag) => foodFeaturesFromStoredTags([tag])), ...anonTaste.interests,
  ])];
  const favoriteSignals: TasteSignal[] = [];
  for (const favorite of accountSignals?.favoriteItems ?? []) {
    const candidate = candidateMap.get(favorite.id);
    if (candidate) favoriteSignals.push({ features: candidate.features, kind: "favorite", occurredAt: now });
  }
  for (const favorite of accountSignals?.favoriteRestaurants ?? []) {
    const features = restaurantFeaturesById.get(favorite.id) ?? [];
    if (features.length) favoriteSignals.push({ features, kind: "favorite", occurredAt: now });
  }
  const signals = [
    ...accountTaste.signals,
    ...anonTaste.signals,
    ...favoriteSignals,
  ];
  const context = createDiscoveryContext({ citySlug: input.citySlug, now, timezone: MARKETPLACE_TIMEZONE, coordinates: input.coordinates });
  const preliminaryWeights = { ...preferenceBase };
  for (const signal of signals) {
    if (signal.kind === "impression") continue;
    const days = Math.max(0, (now.getTime() - signal.occurredAt.getTime()) / 86_400_000);
    const multiplier = recencyMultiplier(days);
    const strength = HOME_FEED_CONFIG.signalWeights[signal.kind] * multiplier;
    for (const feature of signal.features) preliminaryWeights[feature] = Math.min(60, (preliminaryWeights[feature] ?? 0) + strength);
  }
  const version = preferenceVersion(preliminaryWeights, explicitRows, anonymous);
  const profile = buildTasteProfile({
    signals, explicitFeatures, now, budgetOrderTotals: accountTaste.totals,
    triedRestaurantIds: new Set([...accountTaste.tried, ...anonTaste.triedRestaurants]),
    favoriteItemIds: new Set([...(accountSignals?.favoriteItems.map(({ id }) => id) ?? []), ...anonTaste.favoriteItems]),
    favoriteRestaurantIds: new Set(accountSignals?.favoriteRestaurants.map(({ id }) => id) ?? []),
    seenItemIds: new Set([...accountTaste.seen, ...anonTaste.seenItems]),
    repeatedImpressionItemIds: anonTaste.repeatedImpressionItems,
    complementaryFeatures: accountTaste.complementary,
    preferenceVersion: version,
  });
  for (const [feature, weight] of Object.entries(preferenceBase)) profile.weights[feature as FoodFeature] = Math.min(60, (profile.weights[feature as FoodFeature] ?? 0) + weight);
  profile.topFeatures = Object.entries(profile.weights).filter((entry): entry is [FoodFeature, number] => Number(entry[1]) >= 2)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 4).map(([feature]) => feature);
  profile.confidence = profile.evidenceCount >= 8 ? "high" : profile.evidenceCount >= 3 ? "medium" : "low";
  const semanticStartedAt = performance.now();
  const userVectorStartedAt = performance.now();
  const semanticEvidence = signals.flatMap((signal) => {
    const weight = HOME_FEED_CONFIG.signalWeights[signal.kind] * Math.max(1, signal.count ?? 1) * recencyMultiplier(Math.max(0, (now.getTime() - signal.occurredAt.getTime()) / 86_400_000));
    return signal.features.length && weight > 0 ? [{ vector: foodTasteVector({ title: signal.features.join(" ") }), weight }] : [];
  });
  if (explicitFeatures.length) semanticEvidence.push({ vector: foodTasteVector({ explicitTags: explicitRows }), weight: HOME_FEED_CONFIG.score.explicitTaste });
  const tasteVector = semanticEvidence.length >= 2 ? weightedTasteVector(semanticEvidence.slice(0, 100)) : null;
  const userVectorMs = Math.round(performance.now() - userVectorStartedAt);
  const semanticVectorCount = tasteVector ? semanticEvidence.length : 0;
  const semanticScoringStartedAt = performance.now();
  let semanticCosineComparisons = 0;
  let itemVectorMs = 0;
  const semanticCandidates: FeedItem[] = tasteVector ? baseCandidates.map((candidate) => ({
    ...candidate,
    tasteVector: (() => {
      const vectorStartedAt = performance.now();
      const vector = foodTasteVector(candidate.tasteSources);
      itemVectorMs += performance.now() - vectorStartedAt;
      return vector;
    })(),
  })).map((candidate) => ({
    ...candidate,
    semanticScore: semanticScore((semanticCosineComparisons++, cosineSimilarity(tasteVector, candidate.tasteVector ?? [])), semanticVectorCount),
  })) : baseCandidates;
  const semanticScoringMs = Math.round(performance.now() - semanticScoringStartedAt);
  const semanticLayerMs = Math.round(performance.now() - semanticStartedAt);
  const epoch = createHomeFeedEpoch({
    actorKey: input.customer?.customerAccountId ?? anonymous?.anonymousVisitorId ?? "cold-start",
    citySlug: input.citySlug, localDate: context.localDate, daypart: context.daypart, preferenceVersion: version,
    catalogVersion: [...baseCandidates.map((candidate) => `${candidate.id}:${candidate.updatedAt?.getTime() ?? 0}:${candidate.price}`), ...deals.map((deal) => `${deal.id}:${deal.price}`)].sort().join("|"),
  });
  const requestCandidates: FeedItem[] = semanticCandidates.map((candidate) => {
    if (!input.coordinates) return candidate;
    const coordinates = candidate.restaurantCoordinates;
    const distance = coordinates ? distanceKm(input.coordinates, String(coordinates.latitude), String(coordinates.longitude)) : null;
    return { ...candidate, distanceKm: distance, payload: { ...candidate.payload, distanceKm: distance } };
  });
  const profileAndRankingStartedAt = performance.now();
  const feed: HomeFeedDTO<FeedItem> = buildHomeFeed({ candidates: requestCandidates, profile, daypart: context.daypart, epoch, hasReliableOrderHistory: Boolean(input.customer) });
  const scoringMs = Math.round(performance.now() - profileAndRankingStartedAt);
  const publicSections = feed.sections.map((section): HomeFeedSection<CityHomeProduct> => ({
    id: section.id,
    title: section.title,
    ...(section.reasonLabel ? { reasonLabel: section.reasonLabel } : {}),
    items: section.items.map(({ payload }) => payload),
  }));
  const dealRanking = rankHomeDeals({ deals, profile, epoch });
  if (process.env.NODE_ENV !== "production" || Math.random() < 0.02) console.info("[home-feed] generated", {
    candidateCount: feed.candidateCount,
    sectionCount: publicSections.length,
    itemCount: feed.itemCount,
    candidatePoolMs,
    itemVectorMs: Math.round(itemVectorMs),
    profileReadMs,
    userVectorMs,
    semanticCosineComparisons,
    scoringMs,
    totalMs: Math.round(performance.now() - startedAt),
    queryCount: candidateDbQueryCount + (input.customer ? 6 : 0),
    semanticVectorCount,
    semanticScoringMs,
    semanticLayerMs,
  });
  return { epoch, sections: publicSections, dealIds: dealRanking.dealIds, dealTitle: dealRanking.title };
}

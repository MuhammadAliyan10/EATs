"use server";

import { z } from "zod";
import { getCityHomeData } from "@/lib/storefront/city-home-data";
import { getCustomerSession } from "@/lib/auth/customer-session";
import { db } from "@/database/db";
import { customerExplicitInterests, customerFavoriteItems, customerFavoriteRestaurants, customerPreferenceSignals, menuItemDiscoveryTags, restaurantDiscoveryTags } from "@/database/schema";
import { inArray, eq, and } from "drizzle-orm";
import { createDiscoveryContext } from "@/lib/discovery/context";
import { rankCandidates, type PreferenceWeights } from "@/lib/discovery/ranking";

const inputSchema = z.object({
  citySlug: z.string().trim().min(1).max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  latitude: z.number().finite().min(-90).max(90).optional(),
  longitude: z.number().finite().min(-180).max(180).optional(),
}).superRefine((value, ctx) => {
  if ((value.latitude === undefined) !== (value.longitude === undefined)) ctx.addIssue({ code: "custom", path: ["latitude"], message: "Both coordinates are required." });
});

/** Returns city-scoped display order only; coordinates are request input, never cached with city data. */
export async function getCityHomeLocationOrder(input: unknown): Promise<{ productIds: string[]; restaurantIds: string[] }> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { productIds: [], restaurantIds: [] };
  const hasCoordinates = parsed.data.latitude !== undefined && parsed.data.longitude !== undefined;
  const coordinates = hasCoordinates ? { latitude: parsed.data.latitude!, longitude: parsed.data.longitude! } : null;
  const data = await getCityHomeData(parsed.data.citySlug, coordinates);
  const products = data.popular.length ? data.popular : data.featured;
  const customer = await getCustomerSession();
  const productIds = products.map((product) => product.item.id);
  const restaurantIds = data.restaurants.map((restaurant) => restaurant.id);
  const personalizationRows = await Promise.all([
    productIds.length ? db.select({ id: menuItemDiscoveryTags.menuItemId, tag: menuItemDiscoveryTags.tagSlug }).from(menuItemDiscoveryTags).where(inArray(menuItemDiscoveryTags.menuItemId, productIds)) : Promise.resolve([]),
    restaurantIds.length ? db.select({ id: restaurantDiscoveryTags.restaurantId, tag: restaurantDiscoveryTags.tagSlug }).from(restaurantDiscoveryTags).where(inArray(restaurantDiscoveryTags.restaurantId, restaurantIds)) : Promise.resolve([]),
    customer ? db.select({ tag: customerExplicitInterests.tagSlug }).from(customerExplicitInterests).where(eq(customerExplicitInterests.customerAccountId, customer.id)) : Promise.resolve([]),
    customer ? db.select({ tag: customerPreferenceSignals.tagSlug, horizon: customerPreferenceSignals.horizon, weight: customerPreferenceSignals.weight, lastSignalAt: customerPreferenceSignals.lastSignalAt }).from(customerPreferenceSignals).where(and(eq(customerPreferenceSignals.customerAccountId, customer.id), inArray(customerPreferenceSignals.horizon, ["recent", "long_term"]))) : Promise.resolve([]),
    customer && productIds.length ? db.select({ id: customerFavoriteItems.menuItemId }).from(customerFavoriteItems).where(and(eq(customerFavoriteItems.customerAccountId, customer.id), inArray(customerFavoriteItems.menuItemId, productIds))) : Promise.resolve([]),
    customer && restaurantIds.length ? db.select({ id: customerFavoriteRestaurants.restaurantId }).from(customerFavoriteRestaurants).where(and(eq(customerFavoriteRestaurants.customerAccountId, customer.id), inArray(customerFavoriteRestaurants.restaurantId, restaurantIds))) : Promise.resolve([]),
  ]).catch((error: unknown) => {
    console.warn("[city-home-location-order] Personalization lookup failed; preserving default city order.", error);
    return null;
  });
  if (!personalizationRows) {
    return {
      productIds: products.slice(0, 8).map((product) => product.item.id),
      restaurantIds: data.restaurants.slice(0, 8).map((restaurant) => restaurant.id),
    };
  }
  const [itemTags, placeTags, explicitRows, preferenceRows, savedItems, savedRestaurants] = personalizationRows;
  const savedItemIds = new Set(savedItems.map(({ id }) => id));
  const savedRestaurantIds = new Set(savedRestaurants.map(({ id }) => id));
  const itemTagsById = new Map<string, string[]>();
  for (const row of itemTags) itemTagsById.set(row.id, [...(itemTagsById.get(row.id) ?? []), row.tag]);
  const placeTagsById = new Map<string, string[]>();
  for (const row of placeTags) placeTagsById.set(row.id, [...(placeTagsById.get(row.id) ?? []), row.tag]);
  const explicitPreferences: PreferenceWeights = {};
  const recentPreferences: PreferenceWeights = {};
  const longTermPreferences: PreferenceWeights = {};
  for (const row of explicitRows) explicitPreferences[row.tag as keyof PreferenceWeights] = 10;
  const now = Date.now();
  for (const row of preferenceRows) {
    const ageDays = Math.max(0, (now - row.lastSignalAt.getTime()) / 86_400_000);
    const decay = Math.pow(0.5, ageDays / (row.horizon === "recent" ? 14 : 90));
    const target = row.horizon === "recent" ? recentPreferences : longTermPreferences;
    target[row.tag as keyof PreferenceWeights] = Math.min(10, (row.weight / 10) * decay);
  }
  const context = createDiscoveryContext({ citySlug: parsed.data.citySlug, coordinates });
  const restaurantOpenById = new Map(data.restaurants.map((restaurant) => [restaurant.id, restaurant.isOpen]));
  const itemOrder = rankCandidates(products.map((product) => ({
    id: product.item.id, restaurantId: product.restaurant.restaurantId, eligible: product.canOrder, isFavorite: savedItemIds.has(product.item.id),
    isOpen: restaurantOpenById.get(product.restaurant.restaurantId) ?? product.canOrder, rating: product.item.rating, reviewCount: product.item.reviewCount,
    orderCount: product.orderCount, tags: (itemTagsById.get(product.item.id) ?? []) as import("@/lib/discovery/taxonomy").DiscoveryTag[],
  })), { daypart: context.daypart, latitudeAvailable: Boolean(coordinates), explicitPreferences, recentPreferences, longTermPreferences }, 8);
  const restaurantOrder = rankCandidates(data.restaurants.map((restaurant) => ({
    id: restaurant.id, restaurantId: restaurant.id, eligible: true, isOpen: restaurant.isOpen, isFavorite: savedRestaurantIds.has(restaurant.id),
    rating: restaurant.rating, reviewCount: restaurant.reviewCount, distanceKm: restaurant.distanceKm,
    tags: (placeTagsById.get(restaurant.id) ?? []) as import("@/lib/discovery/taxonomy").DiscoveryTag[],
  })), { daypart: context.daypart, latitudeAvailable: Boolean(coordinates), explicitPreferences, recentPreferences, longTermPreferences }, 8, 1);
  return {
    productIds: itemOrder.map((item) => item.id),
    restaurantIds: restaurantOrder.map((restaurant) => restaurant.id),
  };
}

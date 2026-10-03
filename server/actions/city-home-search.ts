"use server";

import { z } from "zod";
import { getCityMenuPage } from "@/server/actions/city-menu";
import { getCityDealsPage } from "@/server/actions/city-deals";
import { getRestaurantDirectory } from "@/lib/storefront/restaurant-directory";
import type { CityDealSummary } from "@/lib/storefront/city-deals-types";
import type { CityMenuProductSummary } from "@/lib/storefront/city-menu-types";
import { consumePublicAttempt } from "@/lib/auth/rate-limit";

const inputSchema = z.object({
  citySlug: z.string().trim().min(1).max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  query: z.string().trim().min(2).max(80),
});

export interface CityHomeSearchResults {
  products: CityMenuProductSummary[];
  restaurants: Array<{
    id: string;
    name: string;
    slug: string;
    citySlug: string;
    headline: string | null;
    location: string | null;
    isOpen: boolean;
  }>;
  deals: CityDealSummary[];
  failed: { products: boolean; restaurants: boolean; deals: boolean };
}

const emptyResults = (): CityHomeSearchResults => ({
  products: [], restaurants: [], deals: [],
  failed: { products: false, restaurants: false, deals: false },
});
const unavailableResults = (): CityHomeSearchResults => ({
  ...emptyResults(),
  failed: { products: true, restaurants: true, deals: true },
});

function textRank(query: string, values: Array<string | null | undefined>): number {
  const needle = query.toLowerCase();
  const normalizedValues = values.map((value) => value?.toLowerCase().trim() ?? "");
  if (normalizedValues.some((value) => value === needle)) return 0;
  if (normalizedValues.some((value) => value.startsWith(needle))) return 1;
  if (normalizedValues.some((value) => value.includes(needle))) return 2;
  return 3;
}

/** Bounded, on-demand grouped marketplace search; each section can fail independently. */
export async function searchCityHome(input: unknown): Promise<CityHomeSearchResults> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return emptyResults();
  try {
    if (!(await consumePublicAttempt("search", 120))) return unavailableResults();
  } catch {
    console.error("City marketplace search limiter unavailable.");
    return unavailableResults();
  }
  const { citySlug, query } = parsed.data;
  const smartFilters = {
    product: { spicy: false, sweet: false, vegetarian: false, drinks: false, featured: false, popular: false, isNew: false },
    fulfillment: { delivery: false, pickup: false, dineIn: false },
    availability: { openNow: false },
    location: { nearMe: false },
  } as const;

  const [productsResult, restaurantsResult, dealsResult] = await Promise.allSettled([
    getCityMenuPage({ citySlug, search: query, limit: 12, smartFilters, cursor: null, sort: "recommended", tags: [] }),
    getRestaurantDirectory({ citySlug, search: query, cursor: 0, openNow: false, delivery: false, pickup: false, dineIn: false, sort: "recommended" }),
    getCityDealsPage({ citySlug, search: query, types: [], smartFilters, cursor: null, limit: 12 }),
  ]);
  const results = emptyResults();
  if (productsResult.status === "fulfilled") results.products = [...productsResult.value.items]
    .sort((left, right) => textRank(query, [left.name, left.restaurantName, left.categoryName]) - textRank(query, [right.name, right.restaurantName, right.categoryName])
      || Number(right.canOrder) - Number(left.canOrder)
      || (right.rating ?? 0) - (left.rating ?? 0)
      || right.reviewCount - left.reviewCount)
    .slice(0, 4);
  else results.failed.products = true;
  if (restaurantsResult.status === "fulfilled") {
    results.restaurants = [...restaurantsResult.value.restaurants]
      .sort((left, right) => textRank(query, [left.name, left.headline, left.location]) - textRank(query, [right.name, right.headline, right.location])
        || Number(right.isOpen) - Number(left.isOpen)
        || (right.rating ?? 0) - (left.rating ?? 0)
        || right.reviewCount - left.reviewCount)
      .slice(0, 4).map((restaurant) => ({
      id: restaurant.id, name: restaurant.name, slug: restaurant.slug, citySlug: restaurant.citySlug,
      headline: restaurant.headline, location: restaurant.location, isOpen: restaurant.isOpen,
    }));
  } else results.failed.restaurants = true;
  if (dealsResult.status === "fulfilled") results.deals = [...dealsResult.value.items]
    .sort((left, right) => textRank(query, [left.name, left.restaurantName, left.composition]) - textRank(query, [right.name, right.restaurantName, right.composition])
      || Number(right.canOrder) - Number(left.canOrder)
      || (right.savings ?? 0) - (left.savings ?? 0))
    .slice(0, 4);
  else results.failed.deals = true;
  return results;
}

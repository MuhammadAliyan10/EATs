"use server";

import { z } from "zod";
import { consumePublicAttempt } from "@/lib/auth/rate-limit";
import { getCityDealsPage } from "@/server/actions/city-deals";
import { getCityHomeData } from "@/lib/storefront/city-home-data";
import { getSupportedCities } from "@/lib/storefront/supported-cities";
import type { LandingDiscoveryData } from "@/lib/storefront/landing-discovery-types";

const inputSchema = z.object({
  citySlug: z.string().trim().min(1).max(100),
  latitude: z.number().finite().min(-90).max(90).optional(),
  longitude: z.number().finite().min(-180).max(180).optional(),
}).superRefine((value, context) => {
  if ((value.latitude === undefined) !== (value.longitude === undefined)) {
    context.addIssue({ code: "custom", path: ["latitude"], message: "Both coordinates are required." });
  }
});

export async function getLandingDiscoveryNearLocation(input: unknown): Promise<LandingDiscoveryData | null> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success || !(await consumePublicAttempt("search", 120))) return null;

  const cities = await getSupportedCities();
  const city = cities.find(({ slug }) => slug === parsed.data.citySlug.toLowerCase());
  if (!city) return null;

  try {
    const coordinates = parsed.data.latitude === undefined || parsed.data.longitude === undefined
      ? null
      : { latitude: parsed.data.latitude, longitude: parsed.data.longitude };
    const [home, dealsPage] = await Promise.all([
      getCityHomeData(city.slug, coordinates),
      getCityDealsPage({
        citySlug: city.slug,
        search: "",
        types: [],
        smartFilters: {
          product: { spicy: false, sweet: false, vegetarian: false, drinks: false, featured: false, popular: false, isNew: false },
          fulfillment: { delivery: false, pickup: false, dineIn: false },
          availability: { openNow: false },
          location: { nearMe: false },
        },
        cursor: null,
        limit: 6,
      }),
    ]);
    return {
      citySlug: city.slug,
      cityName: city.name,
      source: coordinates ? "nearby" : "personalized",
      restaurants: home.restaurants.slice(0, 8),
      products: (home.popular.length ? home.popular : home.featured).slice(0, 8),
      deals: dealsPage.items.slice(0, 8),
    };
  } catch (error) {
    console.error("Unable to refresh nearby landing discovery:", error);
    return null;
  }
}

import "server-only";

import { desc, eq } from "drizzle-orm";
import { db } from "@/database/db";
import { customerAddresses, orders, restaurants } from "@/database/schema";
import { getCustomerSession } from "@/lib/auth/customer-session";
import { getCityDealsPage } from "@/server/actions/city-deals";
import { getCityHomeData } from "@/lib/storefront/city-home-data";
import type { LandingDiscoveryData } from "@/lib/storefront/landing-discovery-types";

type City = { slug: string; name: string; mapRegionCode: string | null };
type Coordinates = { latitude: number; longitude: number } | null;

const emptyDiscovery = (source: LandingDiscoveryData["source"]): LandingDiscoveryData => ({
  citySlug: null,
  cityName: null,
  source,
  restaurants: [],
  products: [],
  deals: [],
});

export async function getLandingDiscoveryData(cities: City[]): Promise<LandingDiscoveryData> {
  if (!cities.length) return emptyDiscovery("top-picks");

  const cityBySlug = new Map(cities.map((city) => [city.slug, city]));
  let preferredCitySlug: string | null = null;
  let coordinates: Coordinates = null;
  let source: LandingDiscoveryData["source"] = "top-picks";

  try {
    const customer = await getCustomerSession();
    if (customer) {
      const [address] = await db.select({
        citySlug: customerAddresses.citySlug,
        latitude: customerAddresses.latitude,
        longitude: customerAddresses.longitude,
      }).from(customerAddresses)
        .where(eq(customerAddresses.customerAccountId, customer.id))
        .orderBy(desc(customerAddresses.isDefault), desc(customerAddresses.updatedAt))
        .limit(1);

      if (address?.citySlug && cityBySlug.has(address.citySlug)) {
        preferredCitySlug = address.citySlug;
        const latitude = address.latitude === null ? null : Number(address.latitude);
        const longitude = address.longitude === null ? null : Number(address.longitude);
        if (latitude !== null && longitude !== null && Number.isFinite(latitude) && Number.isFinite(longitude)) {
          coordinates = { latitude, longitude };
        }
      }

      if (!preferredCitySlug) {
        const [recentRestaurant] = await db.select({ citySlug: restaurants.citySlug })
          .from(orders)
          .innerJoin(restaurants, eq(restaurants.id, orders.restaurantId))
          .where(eq(orders.customerAccountId, customer.id))
          .orderBy(desc(orders.createdAt))
          .limit(1);
        if (recentRestaurant?.citySlug && cityBySlug.has(recentRestaurant.citySlug)) preferredCitySlug = recentRestaurant.citySlug;
      }

      if (preferredCitySlug) source = "personalized";
    }
  } catch (error) {
    console.error("Unable to resolve landing discovery city:", error);
  }

  const citySlug = preferredCitySlug ?? cities[0]?.slug;
  const city = citySlug ? cityBySlug.get(citySlug) : undefined;
  if (!city) return emptyDiscovery(source);

  try {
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
      source,
      restaurants: home.restaurants.slice(0, 8),
      products: (home.popular.length ? home.popular : home.featured).slice(0, 8),
      deals: dealsPage.items.slice(0, 8),
    };
  } catch (error) {
    console.error("Unable to load landing discovery items:", error);
    return { ...emptyDiscovery(source), citySlug: city.slug, cityName: city.name };
  }
}

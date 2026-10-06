import "server-only";

import { cache } from "react";
import { and, eq } from "drizzle-orm";
import { db } from "@/database/db";
import { cities, restaurants } from "@/database/schema";

export interface ResolvedPublicRestaurantTenant {
  restaurantId: string;
  citySlug: string;
  restaurantSlug: string;
  restaurantName: string;
}

/** Resolve the public route pair to an active restaurant's trusted database ID. */
const resolveCachedPublicRestaurantTenant = cache(async (
  citySlug: string,
  restaurantSlug: string,
): Promise<ResolvedPublicRestaurantTenant | null> => {
  if (!citySlug.trim() || !restaurantSlug.trim()) return null;

  const [restaurant] = await db
    .select({
      restaurantId: restaurants.id,
      citySlug: restaurants.citySlug,
      restaurantSlug: restaurants.slug,
      restaurantName: restaurants.name,
    })
    .from(restaurants)
    .innerJoin(cities, eq(cities.slug, restaurants.citySlug))
    .where(and(
      eq(restaurants.citySlug, citySlug),
      eq(restaurants.slug, restaurantSlug),
      eq(restaurants.isActive, true),
      eq(cities.isActive, true),
    ))
    .limit(1);

  return restaurant ?? null;
});

export function resolvePublicRestaurantTenant(
  citySlug: string,
  restaurantSlug: string,
): Promise<ResolvedPublicRestaurantTenant | null> {
  return resolveCachedPublicRestaurantTenant(citySlug, restaurantSlug);
}

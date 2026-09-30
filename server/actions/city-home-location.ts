"use server";

import { z } from "zod";
import { getCityHomeData } from "@/lib/storefront/city-home-data";

const inputSchema = z.object({
  citySlug: z.string().trim().min(1).max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
});

/** Returns city-scoped display order only; coordinates are request input, never cached with city data. */
export async function getCityHomeLocationOrder(input: unknown): Promise<{ productIds: string[]; restaurantIds: string[] }> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { productIds: [], restaurantIds: [] };
  const data = await getCityHomeData(parsed.data.citySlug, {
    latitude: parsed.data.latitude,
    longitude: parsed.data.longitude,
  });
  const products = data.popular.length ? data.popular : data.featured;
  return {
    productIds: products.map((product) => product.item.id),
    restaurantIds: data.restaurants.map((restaurant) => restaurant.id),
  };
}

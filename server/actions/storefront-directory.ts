"use server";

import { getRestaurantDirectory, restaurantDiscoveryInputSchema } from "@/lib/storefront/restaurant-directory";

export async function loadRestaurantDirectory(input: unknown) {
  const parsed = restaurantDiscoveryInputSchema.safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Invalid restaurant search or filter settings." };
  try {
    return { success: true as const, data: await getRestaurantDirectory(parsed.data) };
  } catch (error) {
    console.error("Failed to load public restaurant discovery results:", error);
    return { success: false as const, error: "Restaurants could not be loaded. Please try again." };
  }
}

"use server";

import { getRestaurantDirectory, restaurantDiscoveryInputSchema } from "@/lib/storefront/restaurant-directory";
import { consumePublicAttempt } from "@/lib/auth/rate-limit";

export async function loadRestaurantDirectory(input: unknown) {
  const parsed = restaurantDiscoveryInputSchema.safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Invalid restaurant search or filter settings." };
  try {
    if (!(await consumePublicAttempt("search", 120))) {
      return { success: false as const, error: "Too many searches. Please try again shortly." };
    }
    return { success: true as const, data: await getRestaurantDirectory(parsed.data) };
  } catch {
    console.error("Failed to load public restaurant discovery results.");
    return { success: false as const, error: "Restaurants could not be loaded. Please try again." };
  }
}

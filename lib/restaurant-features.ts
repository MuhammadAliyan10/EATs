import { z } from "zod";

/** Shared feature shape for restaurant storage, Admin input, and tenant setup. */
export const restaurantFeaturesSchema = z.object({
  whatsapp: z.boolean(),
  qr: z.boolean(),
  delivery: z.boolean(),
  pickup: z.boolean().default(true),
  dineIn: z.boolean(),
  onlineStore: z.boolean(),
});

export type RestaurantFeatures = z.infer<typeof restaurantFeaturesSchema>;

export const DEFAULT_RESTAURANT_FEATURES = {
  whatsapp: true,
  qr: true,
  delivery: true,
  pickup: true,
  dineIn: true,
  onlineStore: true,
} satisfies RestaurantFeatures;

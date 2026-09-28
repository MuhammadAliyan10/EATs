import { z } from "zod";

export const restaurantSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().min(2, "Name is required"),
  slug: z.string().regex(/^[a-z0-9-]+$/, "Slug must contain only lowercase letters, numbers, and dashes"),
  latitude: z.coerce.number(),
  longitude: z.coerce.number(),
  baseDeliveryFee: z.coerce.number().min(0, "Must be >= 0"),
  baseDeliveryDistanceKm: z.coerce.number().min(0, "Must be >= 0"),
  extraFeePerKm: z.coerce.number().min(0, "Must be >= 0"),
  maxDeliveryRadiusKm: z.coerce.number().min(0, "Must be >= 0"),
  commissionRate: z.coerce.number().min(0).max(100, "Max 100%"),
  fixedFeePerOrder: z.coerce.number().min(0, "Must be >= 0"),
  contactName: z.string().optional().nullable(),
  contactPhone: z.string().optional().nullable(),
  isActive: z.boolean().default(true),
});

export type RestaurantFormValues = z.infer<typeof restaurantSchema>;

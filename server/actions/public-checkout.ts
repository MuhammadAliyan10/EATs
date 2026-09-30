"use server";

import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/database/db";
import { restaurants } from "@/database/schema";
import { restaurantFeaturesSchema } from "@/lib/restaurant-features";
import { paymentOptionsSchema } from "@/lib/validations/restaurant-profile";
import { calculateDistanceKm } from "@/lib/utils/delivery-math";
import { resolvePublicRestaurantTenant } from "@/lib/storefront/resolve-public-restaurant-tenant";
import { resolveTableQrContext } from "@/lib/storefront/resolve-table-qr-context";
import { getBatchStoreAvailability } from "@/lib/storefront/store-availability";

const routeSchema = z.object({
  citySlug: z.string().trim().min(1).max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  restaurantSlug: z.string().trim().min(1).max(150).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
}).strict();

export type PublicCheckoutContext = {
  restaurantName: string;
  citySlug: string;
  restaurantSlug: string;
  location: string | null;
  phoneNumber: string | null;
  latitude: number | null;
  longitude: number | null;
  baseDeliveryFee: number;
  isOpen: boolean;
  capabilities: { delivery: boolean; pickup: boolean; dineIn: boolean };
  paymentOptions: z.infer<typeof paymentOptionsSchema>;
  verifiedTable: { name: string } | null;
};

export async function getPublicCheckoutContext(input: {
  route: { citySlug: string; restaurantSlug: string };
  qrToken?: string;
}): Promise<{ success: true; context: PublicCheckoutContext } | { success: false; error: string }> {
  const route = routeSchema.safeParse(input.route);
  if (!route.success) return { success: false, error: "This restaurant link is invalid." };
  const tenant = await resolvePublicRestaurantTenant(route.data.citySlug, route.data.restaurantSlug);
  if (!tenant) return { success: false, error: "This restaurant is not available for online orders." };

  const [restaurant] = await db.select({
    isActive: restaurants.isActive,
    features: restaurants.features,
    paymentOptions: restaurants.paymentOptions,
    location: restaurants.location,
    phoneNumber: restaurants.phoneNumber,
    latitude: restaurants.latitude,
    longitude: restaurants.longitude,
    baseDeliveryFee: restaurants.baseDeliveryFee,
  }).from(restaurants).where(and(
    eq(restaurants.id, tenant.restaurantId),
    eq(restaurants.citySlug, tenant.citySlug),
    eq(restaurants.slug, tenant.restaurantSlug),
    eq(restaurants.isActive, true),
  )).limit(1);
  if (!restaurant) return { success: false, error: "This restaurant is not available for online orders." };
  const features = restaurantFeaturesSchema.safeParse(restaurant.features);
  const paymentOptions = paymentOptionsSchema.safeParse(restaurant.paymentOptions);
  if (!features.success || !features.data.onlineStore || !paymentOptions.success) {
    return { success: false, error: "This restaurant's ordering settings need attention. Please try again later." };
  }
  const availability = await getBatchStoreAvailability([{ id: tenant.restaurantId, isActive: restaurant.isActive }]);
  const table = input.qrToken
    ? await resolveTableQrContext(input.qrToken, route.data)
    : null;
  if (input.qrToken && (!table || table.tenant.restaurantId !== tenant.restaurantId)) {
    return { success: false, error: "This table QR is invalid or no longer active. Scan the table code again." };
  }

  return {
    success: true,
    context: {
      restaurantName: tenant.restaurantName,
      citySlug: tenant.citySlug,
      restaurantSlug: tenant.restaurantSlug,
      location: restaurant.location,
      phoneNumber: restaurant.phoneNumber,
      latitude: restaurant.latitude === null ? null : Number(restaurant.latitude),
      longitude: restaurant.longitude === null ? null : Number(restaurant.longitude),
      baseDeliveryFee: restaurant.baseDeliveryFee,
      isOpen: availability.get(tenant.restaurantId)?.isOpen ?? false,
      capabilities: {
        delivery: features.data.delivery,
        pickup: features.data.pickup,
        dineIn: features.data.dineIn && features.data.qr,
      },
      paymentOptions: paymentOptions.data,
      verifiedTable: table ? { name: table.tableName } : null,
    },
  };
}

export async function getPublicDeliveryQuote(input: {
  route: { citySlug: string; restaurantSlug: string };
  latitude: number;
  longitude: number;
}): Promise<{ success: true; distanceKm: number; deliveryFee: number } | { success: false; code: "INVALID_LOCATION" | "UNAVAILABLE" | "CLOSED" | "OUTSIDE_RADIUS"; error: string }> {
  const parsed = z.object({ route: routeSchema, latitude: z.number().finite().min(-90).max(90), longitude: z.number().finite().min(-180).max(180) }).strict().safeParse(input);
  if (!parsed.success) return { success: false, code: "INVALID_LOCATION", error: "Choose a valid map location." };
  const route = parsed.data.route;
  const tenant = await resolvePublicRestaurantTenant(route.citySlug, route.restaurantSlug);
  if (!tenant) return { success: false, code: "UNAVAILABLE", error: "This restaurant is not available for delivery." };
  const [restaurant] = await db.select({
    isActive: restaurants.isActive,
    features: restaurants.features,
    latitude: restaurants.latitude,
    longitude: restaurants.longitude,
    baseDeliveryFee: restaurants.baseDeliveryFee,
    baseDeliveryDistanceKm: restaurants.baseDeliveryDistanceKm,
    extraFeePerKm: restaurants.extraFeePerKm,
    maxDeliveryRadiusKm: restaurants.maxDeliveryRadiusKm,
  }).from(restaurants).where(and(
    eq(restaurants.id, tenant.restaurantId),
    eq(restaurants.citySlug, route.citySlug),
    eq(restaurants.slug, route.restaurantSlug),
    eq(restaurants.isActive, true),
  )).limit(1);
  if (!restaurant) return { success: false, code: "UNAVAILABLE", error: "This restaurant is not available for delivery." };
  const features = restaurantFeaturesSchema.safeParse(restaurant.features);
  if (!features.success || !features.data.delivery) return { success: false, code: "UNAVAILABLE", error: "Delivery is not available at this restaurant." };
  const availability = await getBatchStoreAvailability([{ id: tenant.restaurantId, isActive: restaurant.isActive }]);
  if (!availability.get(tenant.restaurantId)?.isOpen) return { success: false, code: "CLOSED", error: "The restaurant is currently closed or paused." };
  const restaurantLatitude = Number(restaurant.latitude);
  const restaurantLongitude = Number(restaurant.longitude);
  const maxRadiusKm = Number(restaurant.maxDeliveryRadiusKm);
  const baseDistanceKm = Number(restaurant.baseDeliveryDistanceKm);
  if (![restaurantLatitude, restaurantLongitude, maxRadiusKm, baseDistanceKm].every(Number.isFinite)
    || maxRadiusKm <= 0 || baseDistanceKm < 0
    || !Number.isSafeInteger(restaurant.baseDeliveryFee) || restaurant.baseDeliveryFee < 0
    || !Number.isSafeInteger(restaurant.extraFeePerKm) || restaurant.extraFeePerKm < 0) {
    return { success: false, code: "UNAVAILABLE", error: "Delivery pricing is not configured correctly. Contact the restaurant." };
  }
  const distanceKm = calculateDistanceKm(parsed.data.latitude, parsed.data.longitude, restaurantLatitude, restaurantLongitude);
  if (!Number.isFinite(distanceKm)) return { success: false, code: "INVALID_LOCATION", error: "Choose a valid map location." };
  if (distanceKm > maxRadiusKm) return { success: false, code: "OUTSIDE_RADIUS", error: "This location is outside the restaurant's delivery area." };
  const feeHundredths = restaurant.baseDeliveryFee * 100
    + Math.max(0, Math.round(distanceKm * 100) - Math.round(baseDistanceKm * 100)) * restaurant.extraFeePerKm;
  const deliveryFee = Math.round(feeHundredths / 1000) * 10;
  if (!Number.isSafeInteger(deliveryFee) || deliveryFee < 0) return { success: false, code: "UNAVAILABLE", error: "Delivery fee could not be calculated. Contact the restaurant." };
  return { success: true, distanceKm: Number(distanceKm.toFixed(2)), deliveryFee };
}

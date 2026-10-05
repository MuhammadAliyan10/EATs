import "server-only";

import { cache } from "react";
import { and, asc, eq } from "drizzle-orm";
import { discoveryTags, orderTypeEnum, restaurantDiscoveryTags, restaurants, users } from "@/database/schema";
import { db } from "@/database/db";
import type { RestaurantFeatures } from "@/lib/restaurant-features";
import { restaurantFeaturesSchema } from "@/lib/restaurant-features";
import type { ResolvedPublicRestaurantTenant } from "@/lib/storefront/resolve-public-restaurant-tenant";
import { getCachedStoreAvailability } from "@/lib/storefront/store-availability";
import { paymentOptionsSchema } from "@/lib/validations/restaurant-profile";
import type { BusinessHours } from "@/lib/store-hours";
import { z } from "zod";

const socialLinksSchema = z.record(z.string(), z.string());
const defaultPaymentOptions = paymentOptionsSchema.safeParse({
  cashOnDelivery: true,
  jazzCash: { enabled: false, accountTitle: "", accountNumber: "" },
  easyPaisa: { enabled: false, accountTitle: "", accountNumber: "" },
  bankTransfer: { enabled: false, accountTitle: "", accountNumber: "", bankName: "", iban: "" },
});

export type StorefrontMode = "commerce" | "digital_menu";
export type StorefrontFulfillmentType = typeof orderTypeEnum.enumValues[number];

export interface StorefrontCapabilities {
  restaurantId: string;
  restaurantName: string;
  restaurantSlug: string;
  citySlug: string;
  logoUrl: string | null;
  themeColor: string;
  bannerUrl: string | null;
  menuImages: string[];
  ownerAdminName: string | null;
  ownerAdminPhone: string | null;
  headline: string | null;
  description: string | null;
  location: string | null;
  phoneNumber: string | null;
  socialLinks: Record<string, string>;
  acceptedPayments: string[];
  discoveryTags: string[];
  businessHours: BusinessHours | null;
  latitude: string;
  longitude: string;
  orderingEnabled: boolean;
  storefrontMode: StorefrontMode;
  supportsDelivery: boolean;
  supportsPickup: boolean;
  supportsDineIn: boolean;
  supportsQrOrdering: boolean;
  supportsWhatsApp: boolean;
  availableFulfillmentTypes: StorefrontFulfillmentType[];
  isOpen: boolean;
  isPaused: boolean;
}

function parseRestaurantFeatures(value: unknown): RestaurantFeatures {
  const parsed = restaurantFeaturesSchema.safeParse(value);
  if (parsed.success) return parsed.data;
  return restaurantFeaturesSchema.parse({
    whatsapp: false,
    qr: false,
    delivery: false,
    pickup: true,
    dineIn: false,
    onlineStore: false,
  });
}

/** Build customer-facing capabilities only from a verified public route tenant. */
const getCachedStorefrontCapabilities = cache(async (
  restaurantId: string,
  restaurantSlug: string,
  citySlug: string,
): Promise<StorefrontCapabilities | null> => {
  const [restaurant] = await db.select({
    id: restaurants.id,
    name: restaurants.name,
    slug: restaurants.slug,
    citySlug: restaurants.citySlug,
    isActive: restaurants.isActive,
    logoUrl: restaurants.logoUrl,
    themeColor: restaurants.themeColor,
    bannerUrl: restaurants.bannerUrl,
    menuImages: restaurants.menuImages,
    headline: restaurants.headline,
    description: restaurants.description,
    location: restaurants.location,
    phoneNumber: restaurants.phoneNumber,
    socialLinks: restaurants.socialLinks,
    paymentOptions: restaurants.paymentOptions,
    latitude: restaurants.latitude,
    longitude: restaurants.longitude,
    features: restaurants.features,
  }).from(restaurants).where(and(
    eq(restaurants.id, restaurantId),
    eq(restaurants.slug, restaurantSlug),
    eq(restaurants.citySlug, citySlug),
    eq(restaurants.isActive, true),
  )).limit(1);

  if (!restaurant) return null;

  const [availabilityResult, ownerAdminResult, discoveryTagRowsResult] = await Promise.allSettled([
    getCachedStoreAvailability(restaurant.id, restaurant.isActive)(),
    db.select({ name: users.name, phone: users.phone })
      .from(users)
      .where(and(eq(users.restaurantId, restaurant.id), eq(users.role, "admin"), eq(users.isActive, true)))
      .orderBy(asc(users.createdAt), asc(users.id))
      .limit(1)
      .then((rows) => rows[0] ?? null),
    db.select({ label: discoveryTags.label })
      .from(restaurantDiscoveryTags)
      .innerJoin(discoveryTags, eq(discoveryTags.slug, restaurantDiscoveryTags.tagSlug))
      .where(and(eq(restaurantDiscoveryTags.restaurantId, restaurant.id), eq(discoveryTags.isActive, true)))
      .orderBy(asc(discoveryTags.sortOrder), asc(discoveryTags.label))
      .limit(5),
  ]);
  if (availabilityResult.status === "rejected") throw availabilityResult.reason;
  const availability = availabilityResult.value;
  const ownerAdmin = ownerAdminResult.status === "fulfilled" ? ownerAdminResult.value : null;
  const discoveryTagRows = discoveryTagRowsResult.status === "fulfilled" ? discoveryTagRowsResult.value : [];
  if (ownerAdminResult.status === "rejected") {
    console.warn("[storefront-capabilities] Owner contact lookup failed; rendering without contact details.", ownerAdminResult.reason);
  }
  if (discoveryTagRowsResult.status === "rejected") {
    console.warn("[storefront-capabilities] Discovery tag lookup failed; rendering without tags.", discoveryTagRowsResult.reason);
  }
  const features = parseRestaurantFeatures(restaurant.features);
  const parsedSocialLinks = socialLinksSchema.safeParse(restaurant.socialLinks);
  const parsedPaymentOptions = paymentOptionsSchema.safeParse(restaurant.paymentOptions);
  const paymentOptions = parsedPaymentOptions.success
    ? parsedPaymentOptions.data
    : defaultPaymentOptions.success ? defaultPaymentOptions.data : null;
  const acceptedPayments = paymentOptions ? [
    ...(paymentOptions.cashOnDelivery ? ["Cash on delivery"] : []),
    ...(paymentOptions.jazzCash.enabled ? ["JazzCash"] : []),
    ...(paymentOptions.easyPaisa.enabled ? ["EasyPaisa"] : []),
    ...(paymentOptions.bankTransfer.enabled ? ["Bank transfer"] : []),
  ] : [];
  const availableFulfillmentTypes: StorefrontFulfillmentType[] = [];
  if (features.delivery) availableFulfillmentTypes.push("delivery");
  if (features.pickup) availableFulfillmentTypes.push("pickup");
  if (features.dineIn) availableFulfillmentTypes.push("dine_in");

  return {
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    restaurantSlug: restaurant.slug,
    citySlug: restaurant.citySlug,
    logoUrl: restaurant.logoUrl,
    themeColor: restaurant.themeColor,
    bannerUrl: restaurant.bannerUrl,
    menuImages: Array.isArray(restaurant.menuImages)
      ? restaurant.menuImages.filter((image): image is string => typeof image === "string")
      : [],
    ownerAdminName: ownerAdmin?.name ?? null,
    ownerAdminPhone: ownerAdmin?.phone ?? null,
    headline: restaurant.headline,
    description: restaurant.description,
    location: restaurant.location,
    phoneNumber: restaurant.phoneNumber,
    socialLinks: parsedSocialLinks.success ? parsedSocialLinks.data : {},
    acceptedPayments,
    discoveryTags: discoveryTagRows.map(({ label }) => label),
    businessHours: availability.businessHours ?? null,
    latitude: restaurant.latitude,
    longitude: restaurant.longitude,
    orderingEnabled: features.onlineStore,
    storefrontMode: features.onlineStore ? "commerce" : "digital_menu",
    supportsDelivery: features.delivery,
    supportsPickup: features.pickup,
    supportsDineIn: features.dineIn,
    supportsQrOrdering: features.qr,
    supportsWhatsApp: features.whatsapp,
    availableFulfillmentTypes,
    isOpen: availability.isOpen,
    isPaused: availability.isPaused,
  };
});

/** Share route data between generateMetadata and the page render for this request. */
export function getStorefrontCapabilities(
  tenant: ResolvedPublicRestaurantTenant,
): Promise<StorefrontCapabilities | null> {
  return getCachedStorefrontCapabilities(tenant.restaurantId, tenant.restaurantSlug, tenant.citySlug);
}

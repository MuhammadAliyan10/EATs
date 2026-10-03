"use server";

import { db } from "@/database/db";
import { menuItems, categories, restaurants } from "@/database/schema";
import { eq, asc, and } from "drizzle-orm";
import { unstable_cache } from "next/cache";
import { DEFAULT_PAYMENT_OPTIONS, paymentOptionsSchema } from "@/lib/validations/restaurant-profile";
import { resolvePublicRestaurantTenant } from "@/lib/storefront/resolve-public-restaurant-tenant";
import { z } from "zod";
import { requireManagerPermission } from "@/lib/auth/session";
import { consumePublicAttempt } from "@/lib/auth/rate-limit";

const defaultPublicPaymentOptions = paymentOptionsSchema.parse(DEFAULT_PAYMENT_OPTIONS);

const getCachedPublicStorefrontSettings = (restaurantId: string) => unstable_cache(
  async () => {
    const [restaurant] = await db.select({
      themeColor: restaurants.themeColor,
      paymentOptions: restaurants.paymentOptions,
    }).from(restaurants).where(eq(restaurants.id, restaurantId)).limit(1);
    const parsedOptions = paymentOptionsSchema.safeParse(restaurant?.paymentOptions);
    return {
      themeColor: restaurant?.themeColor ?? "#FF5733",
      paymentOptions: parsedOptions.success ? parsedOptions.data : defaultPublicPaymentOptions,
    };
  },
  [`public-storefront-settings-${restaurantId}`],
  { revalidate: 3600, tags: [`restaurant-theme-${restaurantId}`, `public-payment-options-${restaurantId}`] },
);

export async function getPublicStorefrontSettings(route?: { citySlug: string; restaurantSlug: string }) {
  if (!route) return { themeColor: "#FF5733", paymentOptions: defaultPublicPaymentOptions };
  try {
    const tenant = await resolvePublicRestaurantTenant(route.citySlug, route.restaurantSlug);
    if (!tenant) return { themeColor: "#FF5733", paymentOptions: defaultPublicPaymentOptions };
    return await getCachedPublicStorefrontSettings(tenant.restaurantId)();
  } catch (error) {
    console.error("Failed to load public storefront settings:", error);
    return { themeColor: "#FF5733", paymentOptions: defaultPublicPaymentOptions };
  }
}

// ─── Public Menu ─────────────────────────────────────────────────────────────
// Cached per-restaurant for 60s. Invalidated by revalidateTag on menu mutations.

const getCachedDealMenu = (restaurantId: string) =>
  unstable_cache(
    async () => {
      try {
        const [activeCategories, availableItems] = await Promise.all([
          db
            .select({ id: categories.id, name: categories.name, sortOrder: categories.sortOrder })
            .from(categories)
            .where(and(eq(categories.isActive, true), eq(categories.restaurantId, restaurantId)))
            .orderBy(asc(categories.sortOrder)),
          db
            .select({ id: menuItems.id, name: menuItems.name, basePrice: menuItems.basePrice, categoryId: menuItems.categoryId })
            .from(menuItems)
            .where(and(eq(menuItems.isAvailable, true), eq(menuItems.isArchived, false), eq(menuItems.restaurantId, restaurantId)))
            .orderBy(asc(menuItems.name)),
        ]);

        if (activeCategories.length === 0) return { success: true, data: [] };
        if (availableItems.length === 0) {
          return { success: true, data: activeCategories.map(c => ({ ...c, items: [] })) };
        }

        const itemIds = availableItems.map(i => i.id);

        // Single parallel fetch — no per-chunk loop
        const allVariants = await db.query.itemVariants.findMany({
            where: (t, { and, eq, inArray }) => and(inArray(t.menuItemId, itemIds), eq(t.isAvailable, true), eq(t.isArchived, false)),
            columns: { id: true, menuItemId: true, name: true, price: true, isAvailable: true },
          });

        const formattedCategories = activeCategories.map(category => {
          const catItems = availableItems.filter(item => item.categoryId === category.id);
          const populatedItems = catItems.map(item => ({
            ...item,
            variants: allVariants.filter(v => v.menuItemId === item.id),
          }));
          return { ...category, items: populatedItems };
        });

        return { success: true, data: formattedCategories };
      } catch (error) {
        console.error("Error fetching public menu:", error);
        return { success: false, error: "Failed to load menu" };
      }
    },
    [`public-menu-${restaurantId}`],
    { tags: [`public-menu-${restaurantId}`], revalidate: 60 }
  )();

export async function getDealMenuOptions() {
  const session = await requireManagerPermission("menu", "read");
  if (!session.restaurantId) return { success: false as const, error: "No restaurant context" };
  return getCachedDealMenu(session.restaurantId);
}

// ─── City/Geo Data ────────────────────────────────────────────────────────────
// Fetch all active restaurant geo coords once, cache 1 hour.
// Used by findCityByLocation — avoids full-table scan on every GPS ping.

const getActiveRestaurantGeoData = unstable_cache(
  async () => {
    const rows = await db.query.restaurants.findMany({
      where: eq(restaurants.isActive, true),
      columns: {
        citySlug: true,
        latitude: true,
        longitude: true,
        maxDeliveryRadiusKm: true,
      },
    });
    return rows;
  },
  ["restaurant-geo"],
  { tags: ["restaurant-geo", "restaurants"], revalidate: 3600 }
);

export async function findCityByLocation(lat: number, lng: number) {
  const parsedCoordinates = z.object({
    lat: z.number().finite().min(-90).max(90),
    lng: z.number().finite().min(-180).max(180),
  }).safeParse({ lat, lng });
  if (!parsedCoordinates.success) return { success: false, error: "Enter a valid location." };
  try {
    if (!(await consumePublicAttempt("geo", 60))) {
      return { success: false, error: "Too many location requests. Please try again later." };
    }
    const { calculateDistanceKm } = await import("@/lib/utils/delivery-math");

    // Hits cache — no DB query after first call within the hour
    const allRestaurants = await getActiveRestaurantGeoData();

    let closestCitySlug: string | null = null;
    let minDistance = Infinity;

    for (const rest of allRestaurants) {
      const distance = calculateDistanceKm(parsedCoordinates.data.lat, parsedCoordinates.data.lng, Number(rest.latitude), Number(rest.longitude));
      if (distance <= Number(rest.maxDeliveryRadiusKm) && distance < minDistance) {
        minDistance = distance;
        closestCitySlug = rest.citySlug;
      }
    }

    if (closestCitySlug) return { success: true, citySlug: closestCitySlug };
    return { success: false, error: "Out of delivery zone for all cities." };
  } catch (error) {
    console.error("Error finding city by location:", error);
    return { success: false, error: "Failed to find location" };
  }
}

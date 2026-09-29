"use server";

import { db } from "@/database/db";
import { menuItems, categories, orders, restaurants } from "@/database/schema";
import { eq, asc, and } from "drizzle-orm";
import { unstable_cache } from "next/cache";
import { STORE_CONSTANTS } from "@/lib/constants";
import { DEFAULT_PAYMENT_OPTIONS, paymentOptionsSchema } from "@/lib/validations/restaurant-profile";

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

export async function getPublicStorefrontSettings() {
  const restaurantId = STORE_CONSTANTS.RESTAURANT_ID;
  if (!restaurantId) return { themeColor: "#FF5733", paymentOptions: defaultPublicPaymentOptions };
  try {
    return await getCachedPublicStorefrontSettings(restaurantId)();
  } catch (error) {
    console.error("Failed to load public storefront settings:", error);
    return { themeColor: "#FF5733", paymentOptions: defaultPublicPaymentOptions };
  }
}

// ─── Public Menu ─────────────────────────────────────────────────────────────
// Cached per-restaurant for 60s. Invalidated by revalidateTag on menu mutations.

const getCachedMenu = (restaurantId: string) =>
  unstable_cache(
    async () => {
      try {
        const [activeCategories, availableItems] = await Promise.all([
          db
            .select()
            .from(categories)
            .where(and(eq(categories.isActive, true), eq(categories.restaurantId, restaurantId)))
            .orderBy(asc(categories.sortOrder)),
          db
            .select()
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
        const [allVariants, allAddOns] = await Promise.all([
          db.query.itemVariants.findMany({
            where: (t, { inArray }) => inArray(t.menuItemId, itemIds),
          }),
          db.query.itemAddOns.findMany({
            where: (t, { inArray }) => inArray(t.menuItemId, itemIds),
          }),
        ]);

        const formattedCategories = activeCategories.map(category => {
          const catItems = availableItems.filter(item => item.categoryId === category.id);
          const populatedItems = catItems.map(item => ({
            ...item,
            variants: allVariants.filter(v => v.menuItemId === item.id),
            addOns:   allAddOns.filter(a => a.menuItemId === item.id),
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

export async function getPublicMenu(restaurantId: string) {
  return getCachedMenu(restaurantId);
}

// ─── Restaurant by Slug ───────────────────────────────────────────────────────
// Cached for 1 hour. Restaurants change rarely. Invalidate on admin edit.

export async function getRestaurantBySlug(slug: string) {
  return unstable_cache(
    async () => {
      try {
        const restaurant = await db.query.restaurants.findFirst({
          where: eq(restaurants.slug, slug),
        });
        return restaurant ?? null;
      } catch (error) {
        console.error("Error fetching restaurant by slug:", error);
        return null;
      }
    },
    [`restaurant-slug-${slug}`],
    { tags: [`restaurant-slug-${slug}`, "restaurants"], revalidate: 3600 }
  )();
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
  try {
    const { calculateDistanceKm } = await import("@/lib/utils/delivery-math");

    // Hits cache — no DB query after first call within the hour
    const allRestaurants = await getActiveRestaurantGeoData();

    let closestCitySlug: string | null = null;
    let minDistance = Infinity;

    for (const rest of allRestaurants) {
      const distance = calculateDistanceKm(lat, lng, Number(rest.latitude), Number(rest.longitude));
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

// ─── Order Status ─────────────────────────────────────────────────────────────

export async function getOrderStatus(orderId: string) {
  try {
    const order = await db.query.orders.findFirst({
      where: eq(orders.id, orderId),
      columns: { id: true, status: true, customerName: true, totalAmount: true, createdAt: true },
    });
    if (!order) return { success: false, error: "Order not found" };
    return { success: true, data: order };
  } catch (error) {
    console.error("Error fetching order status:", error);
    return { success: false, error: "Failed to fetch order status" };
  }
}

export async function getOrderDetails(orderId: string) {
  try {
    const orderData = await db.query.orders.findFirst({
      where: eq(orders.id, orderId),
      with: { items: true },
    });
    if (!orderData) return { success: false, error: "Order not found" };
    return { success: true, data: orderData };
  } catch (error) {
    console.error("Error fetching order details:", error);
    return { success: false, error: "Failed to fetch order details" };
  }
}

export async function cancelOrder(orderId: string) {
  try {
    const order = await db.query.orders.findFirst({
      where: eq(orders.id, orderId),
      columns: { status: true },
    });
    if (!order) return { success: false, error: "Order not found" };
    if (order.status !== "pending") {
      return { success: false, error: "Order can no longer be cancelled because it is " + order.status };
    }
    await db.update(orders).set({ status: "cancelled" }).where(eq(orders.id, orderId));
    return { success: true };
  } catch (error) {
    console.error("Error cancelling order:", error);
    return { success: false, error: "Failed to cancel order" };
  }
}

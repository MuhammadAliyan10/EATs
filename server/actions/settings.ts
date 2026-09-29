"use server";

import { db } from "@/database/db";
import { storeSettings, restaurants, users } from "@/database/schema";
import { eq } from "drizzle-orm";
import { revalidatePath, updateTag, unstable_cache } from "next/cache";
import { requireAdmin, getSession } from "@/lib/auth/session";
import { STORE_CONSTANTS } from "@/lib/constants";

const _getStoreStatus = unstable_cache(
  async () => {
    try {
      const setting = await db.query.storeSettings.findFirst({
        where: eq(storeSettings.key, "is_store_open"),
      });
      if (!setting) return true;
      return setting.value === "true";
    } catch (error) {
      console.error("Failed to get store status:", error);
      return true; // Fail open
    }
  },
  ["store-status"],
  { revalidate: 30, tags: ["store-status"] }
);

export async function getStoreStatus() {
  return _getStoreStatus();
}

export async function toggleStoreStatus(isOpen: boolean) {
  const session = await getSession();
  if (!session?.restaurantId) return { success: false, error: "Unauthorized" };
  try {
    const existing = await db.query.storeSettings.findFirst({
      where: eq(storeSettings.key, "is_store_open"),
    });

    if (existing) {
      await db.update(storeSettings)
        .set({ value: isOpen.toString(), updatedAt: new Date() })
        .where(eq(storeSettings.key, "is_store_open"));
    } else {
      await db.insert(storeSettings).values({
        restaurantId: session.restaurantId,
        key: "is_store_open",
        value: isOpen.toString(),
      });
    }

    // Invalidate the store-status cache so the storefront reflects the change immediately
    updateTag("store-status");
    revalidatePath("/", "layout");

    return { success: true };
  } catch (error) {
    console.error("Failed to toggle store status:", error);
    return { success: false, error: "Failed to update store status." };
  }
}

export async function getAllSettings() {
  try {
    const settings = await db.query.storeSettings.findMany();
    const settingsMap = settings.reduce((acc, curr) => {
      acc[curr.key] = curr.value;
      return acc;
    }, {} as Record<string, string>);
    return { success: true, data: settingsMap };
  } catch (error) {
    console.error("Failed to get all settings:", error);
    return { success: false, error: "Failed to load settings." };
  }
}

export async function bulkUpdateSettings(updates: Record<string, string>) {
  await requireAdmin();
  const session = await getSession();
  if (!session?.restaurantId) return { success: false, error: "Unauthorized" };
  try {
    const promises = Object.entries(updates).map(async ([key, value]) => {
      const existing = await db.query.storeSettings.findFirst({
        where: eq(storeSettings.key, key),
      });

      if (existing) {
        return db.update(storeSettings)
          .set({ value, updatedAt: new Date() })
          .where(eq(storeSettings.key, key));
      } else {
        return db.insert(storeSettings).values({
          restaurantId: session.restaurantId!,
          key,
          value,
        });
      }
    });

    await Promise.all(promises);
    revalidatePath("/", "layout");
    
    return { success: true };
  } catch (error) {
    console.error("Failed to bulk update settings:", error);
    return { success: false, error: "Failed to update settings." };
  }
}

export async function updateRestaurantProfile(data: {
  logoUrl?: string | null;
  bannerUrl?: string | null;
  headline?: string | null;
  description?: string | null;
  location?: string | null;
  phoneNumber?: string | null;
  contactEmail?: string | null;
  contactName?: string | null;
  contactPhone?: string | null;
  socialLinks?: Record<string, string> | null;
  baseDeliveryFee?: number | null;
  baseDeliveryDistanceKm?: string | null;
  extraFeePerKm?: number | null;
  maxDeliveryRadiusKm?: string | null;
  features?: {
    qr: boolean;
    dineIn: boolean;
    delivery: boolean;
    whatsapp: boolean;
    onlineStore: boolean;
  };
}) {
  try {
    const session = await requireAdmin();
    if (!session.restaurantId) throw new Error("No restaurant context");

    await db.update(restaurants)
      .set({
        logoUrl: data.logoUrl,
        bannerUrl: data.bannerUrl,
        headline: data.headline,
        description: data.description,
        location: data.location,
        phoneNumber: data.phoneNumber,
        contactEmail: data.contactEmail,
        contactName: data.contactName,
        contactPhone: data.contactPhone,
        socialLinks: data.socialLinks,
        baseDeliveryFee: data.baseDeliveryFee ?? undefined,
        baseDeliveryDistanceKm: data.baseDeliveryDistanceKm ?? undefined,
        extraFeePerKm: data.extraFeePerKm ?? undefined,
        maxDeliveryRadiusKm: data.maxDeliveryRadiusKm ?? undefined,
        features: data.features,
      })
      .where(eq(restaurants.id, session.restaurantId));

    revalidatePath("/", "layout");
    return { success: true };
  } catch (error) {
    console.error("Failed to update restaurant profile:", error);
    const msg = error instanceof Error ? error.message : "Failed to update restaurant profile";
    return { success: false, error: msg };
  }
}

export async function updateAdminProfile(data: {
  name: string;
  phoneNumber?: string | null;
  profilePictureUrl?: string | null;
}) {
  try {
    const session = await requireAdmin();
    
    // session is guaranteed to have id by BaseSession definition
    const userId = session.id;
    if (!userId) throw new Error("No user context");
    
    await db.update(users)
      .set({
        name: data.name,
        phoneNumber: data.phoneNumber?.trim() || null,
        profilePictureUrl: data.profilePictureUrl,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));

    revalidatePath("/", "layout");
    return { success: true };
  } catch (error) {
    console.error("Failed to update admin profile:", error);
    const msg = error instanceof Error ? error.message : "Failed to update admin profile";
    return { success: false, error: msg };
  }
}

"use server";

import { db } from "@/database/db";
import { tenantSettings, restaurants, users } from "@/database/schema";
import { eq, and } from "drizzle-orm";
import { revalidatePath, updateTag, unstable_cache } from "next/cache";
import { getSession, requireAdmin, requireRole } from "@/lib/auth/session";
import { STORE_CONSTANTS } from "@/lib/constants";
import { businessHoursSchema, isWithinBusinessHours, type BusinessHours } from "@/lib/store-hours";

const getCachedStoreStatus = (restaurantId: string) => unstable_cache(
  async () => {
    try {
      const setting = await db.query.tenantSettings.findFirst({
        where: and(eq(tenantSettings.restaurantId, restaurantId), eq(tenantSettings.key, "is_store_open")),
      });
      if (setting?.value === "false") return false;
      const restaurant = await db.query.restaurants.findFirst({
        where: eq(restaurants.id, restaurantId),
        columns: { isActive: true },
      });
      if (!restaurant?.isActive) return false;
      const pause = await db.query.tenantSettings.findFirst({
        where: and(eq(tenantSettings.restaurantId, restaurantId), eq(tenantSettings.key, "store_pause_until")),
      });
      if (pause && Date.parse(pause.value) > Date.now()) return false;
      const hoursSetting = await db.query.tenantSettings.findFirst({
        where: and(eq(tenantSettings.restaurantId, restaurantId), eq(tenantSettings.key, "business_hours")),
      });
      if (!hoursSetting) return true;
      const hours = businessHoursSchema.safeParse(JSON.parse(hoursSetting.value));
      return hours.success && isWithinBusinessHours(hours.data);
    } catch (error) {
      console.error("Failed to get store status:", error);
      return false;
    }
  },
  [`store-status-${restaurantId}`],
  { revalidate: 30, tags: [`store-status-${restaurantId}`] }
);

export async function getStoreStatus(restaurantId?: string) {
  const tenantId = restaurantId ?? (await getSession())?.restaurantId ?? STORE_CONSTANTS.RESTAURANT_ID;
  if (!tenantId) return false;
  return getCachedStoreStatus(tenantId)();
}

export async function toggleStoreStatus(isOpen: boolean) {
  const session = await requireRole(["admin"]);
  if (!session.restaurantId) return { success: false, error: "Unauthorized" };
  try {
    await db.transaction(async (tx) => {
      await tx.insert(tenantSettings).values({
        restaurantId: session.restaurantId!, key: "is_store_open", value: isOpen.toString(), updatedAt: new Date(),
      }).onConflictDoUpdate({
        target: [tenantSettings.restaurantId, tenantSettings.key],
        set: { value: isOpen.toString(), updatedAt: new Date() },
      });
      if (isOpen) {
        await tx.insert(tenantSettings).values({
          restaurantId: session.restaurantId!, key: "store_pause_until", value: "", updatedAt: new Date(),
        }).onConflictDoUpdate({
          target: [tenantSettings.restaurantId, tenantSettings.key], set: { value: "", updatedAt: new Date() },
        });
      }
    });

    // Invalidate the store-status cache so the storefront reflects the change immediately
    updateTag(`store-status-${session.restaurantId}`);
    revalidatePath("/", "layout");

    const effectiveIsOpen = await getCachedStoreStatus(session.restaurantId)();
    return { success: true, isOpen: effectiveIsOpen };
  } catch (error) {
    console.error("Failed to toggle store status:", error);
    return { success: false, error: "Failed to update store status." };
  }
}

export async function pauseStoreFor(minutes: number) {
  const session = await requireRole(["admin"]);
  if (!session.restaurantId) return { success: false, error: "No restaurant context." };
  if (![15, 30, 60, 120].includes(minutes)) return { success: false, error: "Choose a supported pause duration." };
  try {
    const until = new Date(Date.now() + minutes * 60_000).toISOString();
    await db.insert(tenantSettings).values({
      restaurantId: session.restaurantId, key: "store_pause_until", value: until, updatedAt: new Date(),
    }).onConflictDoUpdate({
      target: [tenantSettings.restaurantId, tenantSettings.key], set: { value: until, updatedAt: new Date() },
    });
    updateTag(`store-status-${session.restaurantId}`);
    revalidatePath("/", "layout");
    revalidatePath("/admin/dashboard");
    return { success: true, until };
  } catch (error) {
    console.error("Failed to pause store:", error);
    return { success: false, error: "Could not temporarily pause orders." };
  }
}

export async function saveBusinessHours(input: unknown) {
  const session = await requireRole(["admin"]);
  if (!session.restaurantId) return { success: false, error: "No restaurant context." };
  const parsed = businessHoursSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid business hours." };
  try {
    await db.insert(tenantSettings).values({
      restaurantId: session.restaurantId,
      key: "business_hours",
      value: JSON.stringify(parsed.data),
      updatedAt: new Date(),
    }).onConflictDoUpdate({
      target: [tenantSettings.restaurantId, tenantSettings.key],
      set: { value: JSON.stringify(parsed.data), updatedAt: new Date() },
    });
    updateTag(`store-status-${session.restaurantId}`);
    revalidatePath("/", "layout");
    revalidatePath("/admin/settings");
    return { success: true };
  } catch (error) {
    console.error("Failed to save business hours:", error);
    return { success: false, error: "Failed to save business hours." };
  }
}

export async function getBusinessHours(): Promise<BusinessHours> {
  const session = await requireRole(["admin"]);
  if (!session.restaurantId) throw new Error("No restaurant context");
  const setting = await db.query.tenantSettings.findFirst({
    where: and(eq(tenantSettings.restaurantId, session.restaurantId), eq(tenantSettings.key, "business_hours")),
  });
  if (setting) {
    try {
      const parsed = businessHoursSchema.safeParse(JSON.parse(setting.value));
      if (parsed.success) return parsed.data;
    } catch { /* Invalid persisted value falls back to a disabled schedule for repair. */ }
  }
  const closedDay = { enabled: false, opensAt: "09:00", closesAt: "17:00" };
  return {
    enabled: false,
    timeZone: "Asia/Karachi",
    days: { sun: { ...closedDay }, mon: { ...closedDay }, tue: { ...closedDay }, wed: { ...closedDay }, thu: { ...closedDay }, fri: { ...closedDay }, sat: { ...closedDay } },
    closedDates: [],
  };
}

export async function getAllSettings() {
  try {
    const session = await requireRole(["admin"]);
    if (!session.restaurantId) throw new Error("No restaurant context");
    const settings = await db.query.tenantSettings.findMany({ where: eq(tenantSettings.restaurantId, session.restaurantId) });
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
  const session = await requireRole(["admin"]);
  if (!session.restaurantId) return { success: false, error: "Unauthorized" };
  const entries = Object.entries(updates);
  const reservedKeys = new Set(["is_store_open", "business_hours", "store_pause_until"]);
  if (entries.length > 50 || entries.some(([key, value]) => reservedKeys.has(key) || !/^[a-zA-Z0-9_.-]{1,100}$/.test(key) || typeof value !== "string" || value.length > 10_000)) {
    return { success: false, error: "Invalid settings payload." };
  }
  try {
    await db.transaction(async (tx) => {
      for (const [key, value] of entries) {
        await tx.insert(tenantSettings).values({
          restaurantId: session.restaurantId!,
          key,
          value,
          updatedAt: new Date(),
        }).onConflictDoUpdate({
          target: [tenantSettings.restaurantId, tenantSettings.key],
          set: { value, updatedAt: new Date() },
        });
      }
    });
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

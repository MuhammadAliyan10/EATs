"use server";

import { db } from "@/database/db";
import { tenantSettings, restaurants, users, activityLog, restaurantDiscoveryTags } from "@/database/schema";
import { eq, and, sql } from "drizzle-orm";
import { revalidatePath, updateTag } from "next/cache";
import { requireRole } from "@/lib/auth/session";
import { businessHoursSchema, type BusinessHours } from "@/lib/store-hours";
import { restaurantProfileSchema } from "@/lib/validations/restaurant-profile";
import { getCachedStoreAvailability, lockStorefrontSettings } from "@/lib/storefront/store-availability";
import { verifyPassword, hashPassword } from "@/lib/auth/password";
import { deleteSession } from "@/lib/auth/session";
import { z } from "zod";
import { getVerifiedTenantAssetKey, isVerifiedTenantAssetUrl } from "@/lib/storage/tenant-assets";
import { deleteTenantAssetIfUnused } from "@/lib/storage/delete-tenant-asset-if-unused";
import { deleteTenantAsset } from "@/lib/s3";
import { isDiscoveryTag } from "@/lib/discovery/taxonomy";

export async function getStoreStatus() {
  const session = await requireRole(["admin", "manager"]);
  const tenantId = session.restaurantId;
  if (!tenantId) return false;
  const [restaurant] = await db.select({ isActive: restaurants.isActive })
    .from(restaurants).where(eq(restaurants.id, tenantId)).limit(1);
  if (!restaurant) return false;
  return (await getCachedStoreAvailability(tenantId, restaurant.isActive)()).isOpen;
}

export async function toggleStoreStatus(isOpen: boolean) {
  const session = await requireRole(["admin"]);
  if (!session.restaurantId) return { success: false, error: "Unauthorized" };
  if (typeof isOpen !== "boolean") return { success: false, error: "Invalid store status." };
  try {
    await db.transaction(async (tx) => {
      await lockStorefrontSettings(tx, session.restaurantId!);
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
      await tx.insert(activityLog).values({
        userId: session.id,
        restaurantId: session.restaurantId,
        action: isOpen ? "store.orders_enabled" : "store.orders_disabled",
        targetType: "restaurant",
        targetId: session.restaurantId!,
        metadata: {},
      });
    });

    // Invalidate the store-status cache so the storefront reflects the change immediately
    updateTag(`store-status-${session.restaurantId}`);
    revalidatePath("/", "layout");

    const [restaurant] = await db.select({ isActive: restaurants.isActive })
      .from(restaurants).where(eq(restaurants.id, session.restaurantId)).limit(1);
    const effectiveIsOpen = restaurant
      ? (await getCachedStoreAvailability(session.restaurantId, restaurant.isActive)()).isOpen
      : false;
    return { success: true, isOpen: effectiveIsOpen };
  } catch (error) {
    console.error("Failed to toggle store status:", error);
    return { success: false, error: "Failed to update store status." };
  }
}

export async function pauseStoreFor(minutes: number) {
  const session = await requireRole(["admin"]);
  if (!session.restaurantId) return { success: false, error: "No restaurant context." };
  if (![10, 30].includes(minutes)) return { success: false, error: "Choose a 10 or 30 minute pause." };
  try {
    const until = new Date(Date.now() + minutes * 60_000).toISOString();
    await db.transaction(async (tx) => {
      await lockStorefrontSettings(tx, session.restaurantId!);
      await tx.insert(tenantSettings).values({
        restaurantId: session.restaurantId!, key: "store_pause_until", value: until, updatedAt: new Date(),
      }).onConflictDoUpdate({
        target: [tenantSettings.restaurantId, tenantSettings.key], set: { value: until, updatedAt: new Date() },
      });
      await tx.insert(activityLog).values({
        userId: session.id,
        restaurantId: session.restaurantId,
        action: "store.orders_paused",
        targetType: "restaurant",
        targetId: session.restaurantId!,
        metadata: { minutes, until },
      });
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
    await db.transaction(async (tx) => {
      await lockStorefrontSettings(tx, session.restaurantId!);
      await tx.insert(tenantSettings).values({
        restaurantId: session.restaurantId!,
        key: "business_hours",
        value: JSON.stringify(parsed.data),
        updatedAt: new Date(),
      }).onConflictDoUpdate({
        target: [tenantSettings.restaurantId, tenantSettings.key],
        set: { value: JSON.stringify(parsed.data), updatedAt: new Date() },
      });
      await tx.insert(activityLog).values({
        userId: session.id,
        restaurantId: session.restaurantId,
        action: "store.business_hours_updated",
        targetType: "restaurant",
        targetId: session.restaurantId!,
        metadata: {},
      });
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

export async function updateRestaurantProfile(input: unknown) {
  try {
    const session = await requireRole(["admin"]);
    if (!session.restaurantId) throw new Error("No restaurant context");
    const parsed = restaurantProfileSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid restaurant profile." };
    const data = parsed.data;

    const profileAssets = [...data.menuImages, ...(data.logoUrl ? [data.logoUrl] : []), ...(data.bannerUrl ? [data.bannerUrl] : [])];
    if (profileAssets.some((url) => !isVerifiedTenantAssetUrl(url, session.restaurantId))) {
      return { success: false, error: "Profile images must be uploaded to this restaurant's secure image storage." };
    }

    const [existing] = await db.select({
      menuImages: restaurants.menuImages,
      logoUrl: restaurants.logoUrl,
      bannerUrl: restaurants.bannerUrl,
    }).from(restaurants).where(eq(restaurants.id, session.restaurantId)).limit(1);
    if (!existing) return { success: false, error: "Restaurant profile not found." };

    const updated = await db.transaction(async (tx) => {
      const [row] = await tx.update(restaurants)
      .set({
        logoUrl: data.logoUrl,
        bannerUrl: data.bannerUrl,
        menuImages: data.menuImages,
        discoveryKeywords: data.discoveryKeywords,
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
        themeColor: data.themeColor,
        paymentOptions: data.paymentOptions,
        features: data.features,
      })
      .where(eq(restaurants.id, session.restaurantId))
      .returning({ slug: restaurants.slug });

      if (!row) return null;
      await tx.delete(restaurantDiscoveryTags).where(eq(restaurantDiscoveryTags.restaurantId, session.restaurantId));
      const tagSlugs = [...new Set(data.discoveryKeywords.map((keyword) => keyword.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")).filter(isDiscoveryTag))];
      if (tagSlugs.length) await tx.insert(restaurantDiscoveryTags).values(tagSlugs.map((tagSlug) => ({ restaurantId: session.restaurantId!, tagSlug })));
      return row;
    });

    if (!updated) return { success: false, error: "Restaurant profile not found." };

    const retainedAssets = new Set([
      ...data.menuImages,
      ...(data.logoUrl ? [data.logoUrl] : []),
      ...(data.bannerUrl ? [data.bannerUrl] : []),
    ]);
    const previousAssets = [...existing.menuImages, ...(existing.logoUrl ? [existing.logoUrl] : []), ...(existing.bannerUrl ? [existing.bannerUrl] : [])];
    const removedAssets = previousAssets.filter((url) => !retainedAssets.has(url));
    await Promise.all(removedAssets.map((url) => deleteTenantAssetIfUnused(session.restaurantId!, url)));

    updateTag("restaurants");
    updateTag(`restaurant-theme-${session.restaurantId}`);
    updateTag(`public-payment-options-${session.restaurantId}`);
    if (updated) updateTag(`restaurant-slug-${updated.slug}`);
    revalidatePath("/", "layout");
    revalidatePath("/admin/accounts/restaurant");
    return { success: true };
  } catch (error) {
    console.error("Failed to update restaurant profile:", error);
    const msg = error instanceof Error ? error.message : "Failed to update restaurant profile";
    return { success: false, error: msg };
  }
}

/** Save only restaurant profile images, leaving any unsaved text/settings untouched. */
export async function updateRestaurantProfileImage(input: unknown) {
  const session = await requireRole(["admin"]);
  if (!session.restaurantId) return { success: false, error: "No restaurant context." };
  const parsed = z.object({
    type: z.enum(["logo", "banner", "menu"]),
    action: z.enum(["add", "remove", "set"]),
    url: z.string().url().nullable(),
  }).safeParse(input);
  if (!parsed.success) return { success: false, error: "Invalid image update." };
  const { type, action, url } = parsed.data;
  if (type === "menu" && (action === "set" || !url)) return { success: false, error: "Invalid menu image update." };
  if (type !== "menu" && action === "add") return { success: false, error: "Invalid profile image update." };
  if (url && !isVerifiedTenantAssetUrl(url, session.restaurantId)) {
    return { success: false, error: "Image must belong to this restaurant's secure image storage." };
  }

  try {
    const result = await db.transaction(async (tx) => {
      const [existing] = await tx.select({ slug: restaurants.slug, logoUrl: restaurants.logoUrl, bannerUrl: restaurants.bannerUrl, menuImages: restaurants.menuImages })
        .from(restaurants).where(eq(restaurants.id, session.restaurantId!)).limit(1).for("update");
      if (!existing) return { error: "Restaurant profile not found." } as const;
      let logoUrl = existing.logoUrl;
      let bannerUrl = existing.bannerUrl;
      let menuImages = [...existing.menuImages];
      if (type === "logo") logoUrl = action === "remove" ? null : url;
      else if (type === "banner") bannerUrl = action === "remove" ? null : url;
      else if (action === "add" && url) {
        if (menuImages.includes(url)) return { error: "This menu image is already in the gallery." } as const;
        if (menuImages.length >= 3) return { error: "You can upload up to 3 menu images." } as const;
        menuImages.push(url);
      } else if (action === "remove" && url) {
        if (!menuImages.includes(url)) return { error: "This menu image is no longer in the gallery." } as const;
        menuImages = menuImages.filter((imageUrl) => imageUrl !== url);
      }

      await tx.update(restaurants).set({ logoUrl, bannerUrl, menuImages }).where(eq(restaurants.id, session.restaurantId!));
      return { slug: existing.slug, logoUrl, bannerUrl, menuImages, removedUrl: action === "remove" ? url : type === "logo" ? existing.logoUrl : type === "banner" ? existing.bannerUrl : null } as const;
    });
    if ("error" in result) return { success: false, error: result.error };

    let cleanupWarning = false;
    if (result.removedUrl) {
      try {
        await deleteTenantAssetIfUnused(session.restaurantId, result.removedUrl);
      } catch (error) {
        cleanupWarning = true;
        console.error("Failed to clean up removed restaurant image:", error);
      }
    }
    updateTag("restaurants");
    updateTag(`restaurant-theme-${session.restaurantId}`);
    updateTag(`restaurant-slug-${result.slug}`);
    revalidatePath("/", "layout");
    revalidatePath("/admin/accounts/restaurant");
    return { success: true, cleanupWarning, logoUrl: result.logoUrl, bannerUrl: result.bannerUrl, menuImages: result.menuImages };
  } catch (error) {
    console.error("Failed to update restaurant profile image:", error);
    return { success: false, error: error instanceof Error ? error.message : "Could not update restaurant image." };
  }
}

export async function updateAdminProfile(data: {
  name: string;
  phone: string;
  phoneNumber?: string | null;
  profilePictureUrl?: string | null;
}) {
  try {
    const session = await requireRole(["admin"]);
    if (!session.restaurantId) return { success: false, error: "Your account is not linked to a restaurant." };
    const parsed = z.object({
      name: z.string().trim().min(2).max(120),
      phone: z.string().trim().regex(/^\+?[0-9]{10,15}$/),
      phoneNumber: z.string().trim().max(20).nullable().optional(),
      profilePictureUrl: z.string().url().nullable().optional(),
    }).safeParse(data);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid profile details." };
    
    // session is guaranteed to have id by BaseSession definition
    const userId = session.id;
    if (!userId) throw new Error("No user context");

    const nextPicture = parsed.data.profilePictureUrl ?? null;
    if (nextPicture) {
      const key = getVerifiedTenantAssetKey(nextPicture, session.restaurantId);
      if (!key?.startsWith(`tenants/${session.restaurantId}/profiles/${userId}/`)) {
        return { success: false, error: "Profile picture must use your secure account image storage path." };
      }
    }
    const [currentUser] = await db.select({ profilePictureUrl: users.profilePictureUrl }).from(users).where(eq(users.id, userId)).limit(1);
    if (!currentUser) return { success: false, error: "Account not found." };

    const [existingPhone] = await db.select({ id: users.id }).from(users).where(and(
      eq(users.phone, parsed.data.phone), sql`${users.id} <> ${userId}`,
    )).limit(1);
    if (existingPhone) return { success: false, error: "That phone number is already in use." };

    await db.update(users)
      .set({
        name: parsed.data.name,
        phone: parsed.data.phone,
        phoneNumber: parsed.data.phoneNumber?.trim() || null,
        profilePictureUrl: parsed.data.profilePictureUrl,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));

    if (currentUser.profilePictureUrl && currentUser.profilePictureUrl !== nextPicture) {
      const oldKey = getVerifiedTenantAssetKey(currentUser.profilePictureUrl, session.restaurantId);
      if (oldKey?.startsWith(`tenants/${session.restaurantId}/profiles/${userId}/`)) {
        await deleteTenantAsset({ restaurantId: session.restaurantId, key: oldKey });
      }
    }

    revalidatePath("/", "layout");
    return { success: true };
  } catch (error) {
    console.error("Failed to update admin profile:", error);
    const msg = error instanceof Error ? error.message : "Failed to update admin profile";
    return { success: false, error: msg };
  }
}

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(12, "Use at least 12 characters.").max(128),
}).refine(({ currentPassword, newPassword }) => currentPassword !== newPassword, {
  message: "Choose a password different from your current one.",
  path: ["newPassword"],
});

export async function changeAdminPassword(input: unknown) {
  const session = await requireRole(["admin"]);
  if (!session.restaurantId) return { success: false, error: "No restaurant context." };
  const parsed = changePasswordSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid password request." };
  try {
    const [user] = await db.select({ passwordHash: users.passwordHash }).from(users).where(and(
      eq(users.id, session.id), eq(users.restaurantId, session.restaurantId), eq(users.role, "admin"),
    )).limit(1);
    if (!user?.passwordHash || !(await verifyPassword(parsed.data.currentPassword, user.passwordHash))) {
      return { success: false, error: "Current password is incorrect." };
    }
    const passwordHash = await hashPassword(parsed.data.newPassword);
    await db.transaction(async (tx) => {
      await tx.update(users).set({
        passwordHash,
        sessionVersion: sql`${users.sessionVersion} + 1`,
        updatedAt: new Date(),
      }).where(and(eq(users.id, session.id), eq(users.restaurantId, session.restaurantId), eq(users.role, "admin")));
      await tx.insert(activityLog).values({
        userId: session.id,
        restaurantId: session.restaurantId,
        action: "admin.password_changed",
        targetType: "user",
        targetId: session.id,
        metadata: {},
      });
    });
    await deleteSession();
    return { success: true };
  } catch (error) {
    console.error("Failed to change admin password:", error);
    return { success: false, error: "Could not update the password." };
  }
}

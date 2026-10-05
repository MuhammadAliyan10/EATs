"use server";

import { requireRole } from "@/lib/auth/session";
import { deleteTenantAsset } from "@/lib/s3";
import { getVerifiedTenantAssetKey } from "@/lib/storage/tenant-assets";
import { db } from "@/database/db";
import { restaurants } from "@/database/schema";
import { eq } from "drizzle-orm";
import { z } from "zod";

export async function discardUnattachedRestaurantProfileImage(input: unknown) {
  const session = await requireRole(["admin"]);
  if (!session.restaurantId) throw new Error("Unauthorized: No restaurant context");
  const parsed = z.string().url().safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Invalid image URL." };

  const url = parsed.data;
  const key = getVerifiedTenantAssetKey(url, session.restaurantId);
  if (!key || !key.startsWith(`tenants/${session.restaurantId}/restaurant/`)) {
    return { success: false as const, error: "Image does not belong to this restaurant." };
  }

  const [restaurant] = await db.select({
    logoUrl: restaurants.logoUrl,
    bannerUrl: restaurants.bannerUrl,
    menuImages: restaurants.menuImages,
  }).from(restaurants).where(eq(restaurants.id, session.restaurantId)).limit(1);
  if (!restaurant) return { success: false as const, error: "Restaurant profile not found." };
  if (restaurant.logoUrl === url || restaurant.bannerUrl === url || restaurant.menuImages.includes(url)) {
    return { success: false as const, error: "This image is already in use." };
  }

  await deleteTenantAsset({ restaurantId: session.restaurantId, key });
  return { success: true as const };
}

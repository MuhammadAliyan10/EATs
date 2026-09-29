"use server";

import { db } from "@/database/db";
import { restaurants, restaurantTableCategories, activityLog } from "@/database/schema";
import { getSession } from "@/lib/auth/session";
import { eq, desc, inArray } from "drizzle-orm";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { restaurantSchema, type RestaurantFormValues } from "@/app/super-admin/restaurants/schema";

async function checkGodMode() {
  const session = await getSession();
  if (!session || session.role !== "super-admin") {
    throw new Error("Unauthorized: God Mode Required");
  }
  return session;
}

export async function getRestaurants() {
  await checkGodMode();
  return await db.query.restaurants.findMany({
    orderBy: [desc(restaurants.createdAt)],
  });
}

export async function upsertRestaurant(data: RestaurantFormValues) {
  await checkGodMode();
  
  const parsed = restaurantSchema.parse(data);

  if (parsed.id) {
    // Update existing
    await db.update(restaurants).set({
      name: parsed.name,
      slug: parsed.slug,
      latitude: parsed.latitude.toString(),
      longitude: parsed.longitude.toString(),
      baseDeliveryFee: parsed.baseDeliveryFee,
      baseDeliveryDistanceKm: parsed.baseDeliveryDistanceKm.toString(),
      extraFeePerKm: parsed.extraFeePerKm,
      maxDeliveryRadiusKm: parsed.maxDeliveryRadiusKm.toString(),
      commissionRate: parsed.commissionRate.toString(),
      fixedFeePerOrder: parsed.fixedFeePerOrder,
      contactName: parsed.contactName,
      contactPhone: parsed.contactPhone,
      isActive: parsed.isActive,
    }).where(eq(restaurants.id, parsed.id));
  } else {
    // Insert new
    // First ensure slug is unique
    const existing = await db.query.restaurants.findFirst({
      where: eq(restaurants.slug, parsed.slug)
    });
    
    if (existing) {
      throw new Error(`A restaurant with slug "${parsed.slug}" already exists.`);
    }

    const [createdRestaurant] = await db.insert(restaurants).values({
      name: parsed.name,
      slug: parsed.slug,
      latitude: parsed.latitude.toString(),
      longitude: parsed.longitude.toString(),
      baseDeliveryFee: parsed.baseDeliveryFee,
      baseDeliveryDistanceKm: parsed.baseDeliveryDistanceKm.toString(),
      extraFeePerKm: parsed.extraFeePerKm,
      maxDeliveryRadiusKm: parsed.maxDeliveryRadiusKm.toString(),
      commissionRate: parsed.commissionRate.toString(),
      fixedFeePerOrder: parsed.fixedFeePerOrder,
      contactName: parsed.contactName,
      contactPhone: parsed.contactPhone,
      isActive: parsed.isActive,
      currentBalance: 0,
    }).returning({ id: restaurants.id });
    if (!createdRestaurant) throw new Error("Restaurant could not be created.");
    await db.insert(restaurantTableCategories).values({ restaurantId: createdRestaurant.id, name: "General" });
  }

  revalidatePath("/super-admin/restaurants");
  return { success: true };
}

export async function toggleRestaurantStatus(id: string, isActive: boolean) {
  const actor = await checkGodMode();
  const parsed = z.object({ id: z.string().uuid(), isActive: z.boolean() }).parse({ id, isActive });
  const updated = await db.update(restaurants).set({ isActive: parsed.isActive }).where(eq(restaurants.id, parsed.id)).returning({ id: restaurants.id });
  if (!updated.length) throw new Error("Restaurant not found.");
  await db.insert(activityLog).values({ userId: null, action: parsed.isActive ? "platform.tenant.activated" : "platform.tenant.suspended", targetType: "restaurant", targetId: parsed.id, metadata: { actorPlatformAdminId: actor.id } });
  revalidatePath("/super-admin/restaurants");
  return { success: true };
}

export async function bulkToggleRestaurants(ids: string[], isActive: boolean) {
  const actor = await checkGodMode();
  const parsed = z.object({ ids: z.array(z.string().uuid()).max(100), isActive: z.boolean() }).parse({ ids, isActive });
  if (parsed.ids.length === 0) return { success: true };
  
  await db.transaction(async (tx) => {
    await tx.update(restaurants).set({ isActive: parsed.isActive }).where(inArray(restaurants.id, parsed.ids));
    await tx.insert(activityLog).values({ userId: null, action: parsed.isActive ? "platform.tenant.bulk_activated" : "platform.tenant.bulk_suspended", targetType: "restaurant", targetId: "bulk", metadata: { actorPlatformAdminId: actor.id, count: parsed.ids.length, restaurantIds: parsed.ids } });
  });
  
  revalidatePath("/super-admin/restaurants");
  return { success: true };
}

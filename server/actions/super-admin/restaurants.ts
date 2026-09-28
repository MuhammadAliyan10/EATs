"use server";

import { db } from "@/database/db";
import { restaurants } from "@/database/schema";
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

    await db.insert(restaurants).values({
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
    });
  }

  revalidatePath("/super-admin/restaurants");
  return { success: true };
}

export async function toggleRestaurantStatus(id: string, isActive: boolean) {
  await checkGodMode();
  await db.update(restaurants).set({ isActive }).where(eq(restaurants.id, id));
  revalidatePath("/super-admin/restaurants");
  return { success: true };
}

export async function bulkToggleRestaurants(ids: string[], isActive: boolean) {
  await checkGodMode();
  
  if (ids.length === 0) return { success: true };
  
  await db.update(restaurants).set({ isActive }).where(inArray(restaurants.id, ids));
  
  revalidatePath("/super-admin/restaurants");
  return { success: true };
}

"use server";

import { db } from "@/database/db";
import { getSession } from "@/lib/auth/session";
import { users, restaurants } from "@/database/schema";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { hash } from "bcryptjs";

async function checkGodMode() {
  const session = await getSession();
  if (!session || session.role !== "super-admin") {
    throw new Error("Unauthorized: God Mode Required");
  }
  return session;
}

export type TenantOnboardingInput = {
  // Restaurant
  name: string;
  slug: string;
  latitude: string;
  longitude: string;
  baseDeliveryFee: number;
  maxDeliveryRadiusKm: string;
  commissionRate: string;
  fixedFeePerOrder: number;
  subscriptionTier: "starter" | "pro" | "enterprise";
  contactName: string;
  contactPhone: string;
  // First Admin
  adminName: string;
  adminEmail: string;
  adminPhone: string;
  adminPassword: string;
};

export async function onboardNewTenant(input: TenantOnboardingInput) {
  await checkGodMode();

  return await db.transaction(async (tx) => {
    // 1. Create the restaurant
    const [restaurant] = await tx.insert(restaurants).values({
      name:                   input.name,
      slug:                   input.slug,
      latitude:               input.latitude,
      longitude:              input.longitude,
      baseDeliveryFee:        input.baseDeliveryFee,
      maxDeliveryRadiusKm:    input.maxDeliveryRadiusKm,
      commissionRate:         input.commissionRate,
      fixedFeePerOrder:       input.fixedFeePerOrder,
      subscriptionTier:       input.subscriptionTier,
      contactName:            input.contactName,
      contactPhone:           input.contactPhone,
      isActive:               true,
      currentBalance:         0,
    }).returning();

    // 2. Create the first admin user, atomically linked to the restaurant
    const passwordHash = await hash(input.adminPassword, 12);

    const [adminUser] = await tx.insert(users).values({
      name:           input.adminName,
      email:          input.adminEmail,
      phone:          input.adminPhone,
      passwordHash,
      role:           "admin",
      restaurantId:   restaurant.id,
      isActive:       true,
      sessionVersion: 1,
    }).returning();

    return { restaurant, adminUser };
  }).then((res) => {
    revalidatePath("/super-admin/restaurants");
    revalidatePath("/super-admin/users");
    return res;
  });
}

export type FeatureFlagsInput = {
  restaurantId: string;
  features: {
    whatsapp:    boolean;
    qr:          boolean;
    delivery:    boolean;
    dineIn:      boolean;
    onlineStore: boolean;
  };
  subscriptionTier: "starter" | "pro" | "enterprise";
};

export async function updateTenantFeatures(input: FeatureFlagsInput) {
  await checkGodMode();

  await db.update(restaurants)
    .set({ features: input.features, subscriptionTier: input.subscriptionTier })
    .where(eq(restaurants.id, input.restaurantId));

  revalidatePath("/super-admin/restaurants");
  return { success: true };
}

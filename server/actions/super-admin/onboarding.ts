"use server";

import { db } from "@/database/db";
import { getSession } from "@/lib/auth/session";
import { users, restaurants, restaurantTableCategories } from "@/database/schema";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { hash } from "bcryptjs";
import { z } from "zod";

const tenantOnboardingSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: z.string().trim().min(2).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  latitude: z.coerce.number().min(-90).max(90).transform(String),
  longitude: z.coerce.number().min(-180).max(180).transform(String),
  baseDeliveryFee: z.number().int().min(0).max(100_000_000),
  maxDeliveryRadiusKm: z.coerce.number().positive().max(500).transform(String),
  commissionRate: z.coerce.number().min(0).max(100).transform(String),
  fixedFeePerOrder: z.number().int().min(0).max(100_000_000),
  subscriptionTier: z.enum(["starter", "pro", "enterprise"]),
  contactName: z.string().trim().min(1).max(120),
  contactPhone: z.string().trim().min(7).max(20),
  adminName: z.string().trim().min(1).max(120),
  adminEmail: z.string().trim().email().max(255),
  adminPhone: z.string().trim().min(7).max(20),
  adminPassword: z.string().min(12).max(200),
});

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
  const parsed = tenantOnboardingSchema.parse(input);

  return await db.transaction(async (tx) => {
    // 1. Create the restaurant
    const [restaurant] = await tx.insert(restaurants).values({
      name:                   parsed.name,
      slug:                   parsed.slug,
      latitude:               parsed.latitude,
      longitude:              parsed.longitude,
      baseDeliveryFee:        parsed.baseDeliveryFee,
      maxDeliveryRadiusKm:    parsed.maxDeliveryRadiusKm,
      commissionRate:         parsed.commissionRate,
      fixedFeePerOrder:       parsed.fixedFeePerOrder,
      subscriptionTier:       parsed.subscriptionTier,
      contactName:            parsed.contactName,
      contactPhone:           parsed.contactPhone,
      isActive:               true,
      currentBalance:         0,
    }).returning();

    await tx.insert(restaurantTableCategories).values({ restaurantId: restaurant.id, name: "General" });

    // 2. Create the first admin user, atomically linked to the restaurant
    const passwordHash = await hash(parsed.adminPassword, 12);

    const [adminUser] = await tx.insert(users).values({
      name:           parsed.adminName,
      email:          parsed.adminEmail,
      phone:          parsed.adminPhone,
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
  const parsed = z.object({
    restaurantId: z.string().uuid(),
    features: z.object({ whatsapp: z.boolean(), qr: z.boolean(), delivery: z.boolean(), dineIn: z.boolean(), onlineStore: z.boolean() }),
    subscriptionTier: z.enum(["starter", "pro", "enterprise"]),
  }).parse(input);

  await db.update(restaurants)
    .set({ features: parsed.features, subscriptionTier: parsed.subscriptionTier })
    .where(eq(restaurants.id, parsed.restaurantId));

  revalidatePath("/super-admin/restaurants");
  return { success: true };
}

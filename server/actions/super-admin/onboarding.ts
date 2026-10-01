"use server";

import { db } from "@/database/db";
import { getSession } from "@/lib/auth/session";
import { users, restaurants, restaurantTableCategories, activityLog, cities } from "@/database/schema";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { hash } from "bcryptjs";
import { z } from "zod";
import { restaurantFeaturesSchema } from "@/lib/restaurant-features";
import { getRestaurantReadinessForFeatures } from "@/server/actions/super-admin/restaurants";

const tenantOnboardingSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: z.string().trim().min(2).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  citySlug: z.string().trim().min(2).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).optional(),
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
  citySlug?: string;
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
    const activeCities = await tx.select({ slug: cities.slug, isActive: cities.isActive }).from(cities)
      .where(parsed.citySlug ? and(eq(cities.slug, parsed.citySlug), eq(cities.isActive, true)) : eq(cities.isActive, true))
      .orderBy(cities.name).limit(parsed.citySlug ? 1 : 2).for("share");
    const city = parsed.citySlug ? activeCities[0] : activeCities.length === 1 ? activeCities[0] : null;
    if (!city?.isActive) throw new Error("Choose an active city before creating a restaurant.");
    // 1. Create the restaurant
    const [restaurant] = await tx.insert(restaurants).values({
      name:                   parsed.name,
      slug:                   parsed.slug,
      citySlug:               city.slug,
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
    pickup?:     boolean;
    dineIn:      boolean;
    onlineStore: boolean;
  };
  subscriptionTier: "starter" | "pro" | "enterprise";
};

export async function updateTenantFeatures(input: FeatureFlagsInput) {
  const actor = await checkGodMode();
  const parsed = z.object({
    restaurantId: z.string().uuid(),
    features: restaurantFeaturesSchema,
    subscriptionTier: z.enum(["starter", "pro", "enterprise"]),
  }).parse(input);

  if (!parsed.features.onlineStore && (parsed.features.delivery || parsed.features.pickup || parsed.features.dineIn || parsed.features.qr)) {
    throw new Error("Delivery, pickup, dine-in and QR require the online storefront.");
  }
  const tenant = await db.query.restaurants.findFirst({ where: eq(restaurants.id, parsed.restaurantId), columns: { isActive: true } });
  if (!tenant) throw new Error("Restaurant not found.");
  if (tenant.isActive) {
    const readiness = await getRestaurantReadinessForFeatures(parsed.restaurantId, parsed.features);
    if (!readiness.ready) throw new Error(`Keep the active tenant launch-ready: ${readiness.blockers.join(" · ")}`);
  }

  await db.transaction(async (tx) => {
    const [updated] = await tx.update(restaurants)
      .set({ features: parsed.features, subscriptionTier: parsed.subscriptionTier })
      .where(eq(restaurants.id, parsed.restaurantId)).returning({ id: restaurants.id });
    if (!updated) throw new Error("Restaurant not found.");
    await tx.insert(activityLog).values({ userId: null, action: "platform.tenant.capabilities_updated", targetType: "restaurant", targetId: updated.id, metadata: { actorPlatformAdminId: actor.id } });
  });

  revalidatePath("/super-admin/restaurants");
  return { success: true };
}

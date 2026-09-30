import "server-only";

import { and, eq } from "drizzle-orm";
import { db } from "@/database/db";
import { restaurantTables, restaurants } from "@/database/schema";
import { restaurantFeaturesSchema } from "@/lib/restaurant-features";
import type { ResolvedPublicRestaurantTenant } from "@/lib/storefront/resolve-public-restaurant-tenant";

export interface ResolvedTableQrContext {
  tenant: ResolvedPublicRestaurantTenant;
  tableId: string;
  tableName: string;
}

const qrTokenPattern = /^[A-Za-z0-9_-]{43}$/;

/** Resolve an opaque table QR credential and bind it to the route's restaurant tenant. */
export async function resolveTableQrContext(
  rawToken: unknown,
  route: { citySlug: string; restaurantSlug: string },
): Promise<ResolvedTableQrContext | null> {
  if (typeof rawToken !== "string" || !qrTokenPattern.test(rawToken)) return null;

  const [row] = await db.select({
    restaurantId: restaurants.id,
    restaurantName: restaurants.name,
    restaurantSlug: restaurants.slug,
    citySlug: restaurants.citySlug,
    restaurantActive: restaurants.isActive,
    restaurantFeatures: restaurants.features,
    tableId: restaurantTables.id,
    tableName: restaurantTables.name,
    tableActive: restaurantTables.isActive,
  }).from(restaurantTables)
    .innerJoin(restaurants, eq(restaurantTables.restaurantId, restaurants.id))
    .where(and(
      eq(restaurantTables.qrToken, rawToken),
      eq(restaurantTables.isActive, true),
      eq(restaurants.isActive, true),
      eq(restaurants.citySlug, route.citySlug),
      eq(restaurants.slug, route.restaurantSlug),
    ))
    .limit(1);

  if (!row) return null;
  const features = restaurantFeaturesSchema.safeParse(row.restaurantFeatures);
  if (!features.success || !features.data.qr || !features.data.dineIn) return null;

  return {
    tenant: {
      restaurantId: row.restaurantId,
      restaurantName: row.restaurantName,
      restaurantSlug: row.restaurantSlug,
      citySlug: row.citySlug,
    },
    tableId: row.tableId,
    tableName: row.tableName,
  };
}

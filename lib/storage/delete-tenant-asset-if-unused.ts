import "server-only";

import { and, eq, or, sql } from "drizzle-orm";
import { db } from "@/database/db";
import { deals, menuItems, restaurants } from "@/database/schema";
import { deleteTenantAsset } from "@/lib/s3";
import { getVerifiedTenantAssetKey } from "@/lib/storage/tenant-assets";

/** Deletes a tenant-owned R2 image only after every database reference is gone. */
export async function deleteTenantAssetIfUnused(restaurantId: string, url: string): Promise<void> {
  const key = getVerifiedTenantAssetKey(url, restaurantId);
  if (!key) return;

  const [menuReference, dealReference, profileReference] = await Promise.all([
    db.query.menuItems.findFirst({ where: and(eq(menuItems.restaurantId, restaurantId), eq(menuItems.imageUrl, url)), columns: { id: true } }),
    db.query.deals.findFirst({ where: and(eq(deals.restaurantId, restaurantId), eq(deals.imageUrl, url)), columns: { id: true } }),
    db.query.restaurants.findFirst({
      where: and(eq(restaurants.id, restaurantId), or(
        eq(restaurants.logoUrl, url),
        eq(restaurants.bannerUrl, url),
        sql`${restaurants.menuImages} @> ARRAY[${url}]::text[]`,
      )),
      columns: { id: true },
    }),
  ]);

  if (menuReference || dealReference || profileReference) return;
  await deleteTenantAsset({ restaurantId, key });
}

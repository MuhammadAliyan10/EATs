import "server-only";

import { unstable_cache } from "next/cache";
import { and, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/database/db";
import { itemVariants, reviews } from "@/database/schema";
import type { ResolvedPublicRestaurantTenant } from "@/lib/storefront/resolve-public-restaurant-tenant";
import type { StorefrontMenuNavigationCategory } from "@/lib/storefront/menu-navigation-types";
import { isPubliclyVisibleReview } from "@/lib/reviews/visibility";

function getCachedPublicMenuNavigation(restaurantId: string) {
  return unstable_cache(
    async (): Promise<StorefrontMenuNavigationCategory[]> => {
      const initialItemLimit = 4;
      const result = await db.execute(sql`
        WITH active_categories AS (
          SELECT c.id, c.name, c.sort_order
          FROM categories c
          WHERE c.restaurant_id = ${restaurantId}
            AND c.is_active = true
            AND c.is_archived = false
          ORDER BY c.sort_order ASC, c.name ASC, c.id ASC
          LIMIT 32
        ), ranked_items AS (
          SELECT
            mi.id,
            mi.category_id AS "categoryId",
            mi.name,
            mi.description,
            mi.image_url AS "imageUrl",
            mi.base_price AS "basePrice",
            c.name AS "categoryName",
            c.sort_order AS "categorySortOrder",
            row_number() OVER (PARTITION BY mi.category_id ORDER BY mi.name ASC, mi.id ASC)::int AS "itemRank",
            count(*) OVER (PARTITION BY mi.category_id)::int AS "itemCount"
          FROM menu_items mi
          INNER JOIN active_categories c ON c.id = mi.category_id
          WHERE mi.restaurant_id = ${restaurantId}
            AND mi.is_available = true
            AND mi.is_archived = false
        )
        SELECT * FROM ranked_items
        WHERE "itemRank" <= ${initialItemLimit}
        ORDER BY "categorySortOrder" ASC, "categoryName" ASC, "itemRank" ASC
      `);
      const rowSchema = z.object({
        id: z.string().uuid(), categoryId: z.string().uuid(), name: z.string(), description: z.string().nullable(),
        imageUrl: z.string().nullable(), basePrice: z.coerce.number().int().nonnegative(), categoryName: z.string(),
        categorySortOrder: z.coerce.number().int(), itemRank: z.coerce.number().int().positive(), itemCount: z.coerce.number().int().nonnegative(),
      });
      const parsedRows = z.array(rowSchema).safeParse(result.rows);
      if (!parsedRows.success) {
        console.error("Invalid public restaurant menu rows:", parsedRows.error.issues[0]?.message);
        return [];
      }
      const availableItems = parsedRows.data;
      if (availableItems.length === 0) return [];

      const itemIds = availableItems.map((item) => item.id);
      const [variantStats, ratingRows] = itemIds.length > 0
        ? await Promise.all([
            db.select({
              menuItemId: itemVariants.menuItemId,
              configuredCount: sql<number>`count(*)::int`,
              availableCount: sql<number>`count(*) filter (where ${itemVariants.isAvailable} = true and ${itemVariants.isArchived} = false)::int`,
              minimumPrice: sql<number | null>`min(${itemVariants.price}) filter (where ${itemVariants.isAvailable} = true and ${itemVariants.isArchived} = false)`,
            }).from(itemVariants)
              .where(and(inArray(itemVariants.menuItemId, itemIds), eq(itemVariants.isArchived, false)))
              .groupBy(itemVariants.menuItemId),
            db.select({
              menuItemId: reviews.menuItemId,
              rating: sql<number>`avg(${reviews.rating})::numeric(3,2)`,
              reviewCount: sql<number>`count(*)::int`,
            }).from(reviews)
              .where(and(
                inArray(reviews.menuItemId, itemIds),
                eq(reviews.verifiedPurchase, true),
                await isPubliclyVisibleReview(reviews.id),
                gte(reviews.rating, 1),
                lte(reviews.rating, 5),
              ))
              .groupBy(reviews.menuItemId),
          ])
        : [[], []];

      const variantsByItem = new Map(variantStats.map((row) => [row.menuItemId, {
        configuredCount: Number(row.configuredCount),
        availableCount: Number(row.availableCount),
        minimumPrice: row.minimumPrice === null ? null : Number(row.minimumPrice),
      }]));
      const ratingsByItem = new Map(ratingRows.map((row) => [row.menuItemId, {
        rating: Number(row.rating),
        reviewCount: Number(row.reviewCount),
      }]));

      const itemsByCategory = new Map<string, StorefrontMenuNavigationCategory["items"]>();
      const categoryMeta = new Map<string, { name: string; count: number }>();
      for (const item of availableItems) {
        const categoryItems = itemsByCategory.get(item.categoryId) ?? [];
        const itemVariantStats = variantsByItem.get(item.id);
        const hasVariants = (itemVariantStats?.configuredCount ?? 0) > 0;
        const isAvailable = !hasVariants || (itemVariantStats?.availableCount ?? 0) > 0;
        categoryItems.push({
          id: item.id,
          name: item.name,
          description: item.description,
          imageUrl: item.imageUrl,
          basePrice: item.basePrice,
          displayPrice: isAvailable ? (itemVariantStats?.minimumPrice ?? item.basePrice) : null,
          displayPriceFrom: (itemVariantStats?.availableCount ?? 0) > 1,
          isAvailable,
          rating: ratingsByItem.get(item.id)?.rating ?? null,
          reviewCount: ratingsByItem.get(item.id)?.reviewCount ?? 0,
        });
        itemsByCategory.set(item.categoryId, categoryItems);
        categoryMeta.set(item.categoryId, { name: item.categoryName, count: item.itemCount });
      }

      return [...itemsByCategory].flatMap(([categoryId, categoryItems]) => {
        const meta = categoryMeta.get(categoryId);
        return meta && categoryItems.length ? [{
          id: categoryId,
          name: meta.name,
          itemCount: meta.count,
          hasMore: meta.count > categoryItems.length,
          items: [...categoryItems].sort((first, second) =>
            (second.rating ?? -1) - (first.rating ?? -1)
            || second.reviewCount - first.reviewCount
            || first.name.localeCompare(second.name),
          ),
        }] : [];
      });
    },
    [`public-menu-navigation-${restaurantId}`],
    { tags: [`public-menu-${restaurantId}`], revalidate: 60 },
  )();
}

/** Read only the public menu fields needed by the verified tenant's navigation UI. */
export function getPublicMenuNavigation(
  tenant: ResolvedPublicRestaurantTenant,
): Promise<StorefrontMenuNavigationCategory[]> {
  return getCachedPublicMenuNavigation(tenant.restaurantId);
}

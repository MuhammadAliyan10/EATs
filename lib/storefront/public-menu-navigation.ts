import "server-only";

import { unstable_cache } from "next/cache";
import { and, asc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { db } from "@/database/db";
import { categories, itemVariants, menuItems, reviews } from "@/database/schema";
import type { ResolvedPublicRestaurantTenant } from "@/lib/storefront/resolve-public-restaurant-tenant";
import type { StorefrontMenuNavigationCategory } from "@/lib/storefront/menu-navigation-types";

function getCachedPublicMenuNavigation(restaurantId: string) {
  return unstable_cache(
    async (): Promise<StorefrontMenuNavigationCategory[]> => {
      const activeCategories = await db
        .select({ id: categories.id, name: categories.name })
        .from(categories)
        .where(and(
          eq(categories.restaurantId, restaurantId),
          eq(categories.isActive, true),
          eq(categories.isArchived, false),
        ))
        .orderBy(asc(categories.sortOrder), asc(categories.name), asc(categories.id));

      if (activeCategories.length === 0) return [];

      const availableItems = await db
        .select({
          id: menuItems.id,
          categoryId: menuItems.categoryId,
          name: menuItems.name,
          description: menuItems.description,
          imageUrl: menuItems.imageUrl,
          basePrice: menuItems.basePrice,
        })
        .from(menuItems)
        .where(and(
          eq(menuItems.restaurantId, restaurantId),
          eq(menuItems.isAvailable, true),
          eq(menuItems.isArchived, false),
          inArray(menuItems.categoryId, activeCategories.map((category) => category.id)),
        ))
        .orderBy(asc(menuItems.name), asc(menuItems.id));

      const itemIds = availableItems.map((item) => item.id);
      const [variantStats, ratingRows] = itemIds.length > 0
        ? await Promise.all([
            db.select({
              menuItemId: itemVariants.menuItemId,
              configuredCount: sql<number>`count(*) filter (where ${itemVariants.isArchived} = false)::int`,
              availableCount: sql<number>`count(*) filter (where ${itemVariants.isAvailable} = true and ${itemVariants.isArchived} = false)::int`,
              minimumPrice: sql<number | null>`min(${itemVariants.price}) filter (where ${itemVariants.isAvailable} = true and ${itemVariants.isArchived} = false)`,
            }).from(itemVariants)
              .where(inArray(itemVariants.menuItemId, itemIds))
              .groupBy(itemVariants.menuItemId),
            db.select({
              menuItemId: reviews.menuItemId,
              rating: sql<number>`avg(${reviews.rating})::numeric(3,2)`,
              reviewCount: sql<number>`count(*)::int`,
            }).from(reviews)
              .where(and(
                inArray(reviews.menuItemId, itemIds),
                eq(reviews.verifiedPurchase, true),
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
      }

      return activeCategories.flatMap((category) => {
        const items = itemsByCategory.get(category.id);
        return items?.length ? [{
          id: category.id,
          name: category.name,
          items: [...items].sort((first, second) =>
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

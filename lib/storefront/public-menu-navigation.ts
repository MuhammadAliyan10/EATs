import "server-only";

import { unstable_cache } from "next/cache";
import { and, asc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { db } from "@/database/db";
import { categories, itemAddOns, itemVariants, menuItems, reviews } from "@/database/schema";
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
      const [allVariants, availableAddOns, ratingRows] = itemIds.length > 0
        ? await Promise.all([
            db.select({
              id: itemVariants.id,
              menuItemId: itemVariants.menuItemId,
              name: itemVariants.name,
              price: itemVariants.price,
              isAvailable: itemVariants.isAvailable,
              isArchived: itemVariants.isArchived,
            }).from(itemVariants)
              .where(inArray(itemVariants.menuItemId, itemIds))
              .orderBy(asc(itemVariants.price), asc(itemVariants.name)),
            db.select({
              id: itemAddOns.id,
              menuItemId: itemAddOns.menuItemId,
              name: itemAddOns.name,
              price: itemAddOns.price,
            }).from(itemAddOns).where(and(
              inArray(itemAddOns.menuItemId, itemIds),
              eq(itemAddOns.isAvailable, true),
              eq(itemAddOns.isArchived, false),
            )).orderBy(asc(itemAddOns.name)),
            db.select({
              menuItemId: reviews.menuItemId,
              rating: sql<number>`avg(${reviews.rating})::numeric(3,2)`,
              reviewCount: sql<number>`count(*)::int`,
            }).from(reviews)
              .where(and(
                inArray(reviews.menuItemId, itemIds),
                gte(reviews.rating, 1),
                lte(reviews.rating, 5),
              ))
              .groupBy(reviews.menuItemId),
          ])
        : [[], [], []];

      const variantsByItem = new Map<string, typeof allVariants>();
      for (const variant of allVariants) {
        const rows = variantsByItem.get(variant.menuItemId) ?? [];
        rows.push(variant);
        variantsByItem.set(variant.menuItemId, rows);
      }
      const addOnsByItem = new Map<string, typeof availableAddOns>();
      for (const addOn of availableAddOns) {
        const rows = addOnsByItem.get(addOn.menuItemId) ?? [];
        rows.push(addOn);
        addOnsByItem.set(addOn.menuItemId, rows);
      }
      const ratingsByItem = new Map(ratingRows.map((row) => [row.menuItemId, {
        rating: Number(row.rating),
        reviewCount: Number(row.reviewCount),
      }]));

      const itemsByCategory = new Map<string, StorefrontMenuNavigationCategory["items"]>();
      for (const item of availableItems) {
        const categoryItems = itemsByCategory.get(item.categoryId) ?? [];
        const itemVariantRows = variantsByItem.get(item.id) ?? [];
        const variants = itemVariantRows
          .filter((variant) => variant.isAvailable && !variant.isArchived)
          .map(({ id, name, price }) => ({ id, name, price }));
        const addOns = (addOnsByItem.get(item.id) ?? [])
          .map(({ id, name, price }) => ({ id, name, price }));
        const prices = [...new Set(variants.map((variant) => variant.price))].sort((first, second) => first - second);
        const hasVariants = itemVariantRows.length > 0;
        const isAvailable = !hasVariants || variants.length > 0;
        categoryItems.push({
          id: item.id,
          name: item.name,
          description: item.description,
          imageUrl: item.imageUrl,
          basePrice: item.basePrice,
          displayPrice: isAvailable ? (prices[0] ?? item.basePrice) : null,
          displayPriceFrom: prices.length > 1,
          isAvailable,
          rating: ratingsByItem.get(item.id)?.rating ?? null,
          reviewCount: ratingsByItem.get(item.id)?.reviewCount ?? 0,
          variants,
          addOns,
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

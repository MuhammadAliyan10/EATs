"use server";

import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { unstable_cache } from "next/cache";
import { db } from "@/database/db";
import { categories, menuItems } from "@/database/schema";
import { consumePublicAttempt } from "@/lib/auth/rate-limit";

const itemIdSchema = z.string().uuid();

const getCachedCrossSellDrinks = unstable_cache(
  async (itemId: string) => {
    const [source] = await db.select({
      restaurantId: menuItems.restaurantId,
      categoryName: categories.name,
    }).from(menuItems)
      .innerJoin(categories, and(eq(categories.id, menuItems.categoryId), eq(categories.restaurantId, menuItems.restaurantId)))
      .where(and(
        eq(menuItems.id, itemId), eq(menuItems.isAvailable, true), eq(menuItems.isArchived, false),
        eq(categories.isActive, true), eq(categories.isArchived, false),
      )).limit(1);
    if (!source) return { success: true as const, data: [] };
    const excluded = /drink|beverage|ice cream|cake|dessert|sweet/i.test(source.categoryName);
    if (excluded) return { success: true as const, data: [] };

    const tenantCategories = await db.select({ id: categories.id, name: categories.name })
      .from(categories).where(and(
        eq(categories.restaurantId, source.restaurantId),
        eq(categories.isActive, true), eq(categories.isArchived, false),
      ));
    const drinkCategory = tenantCategories.find((category) => /drink|beverage/i.test(category.name));
    if (!drinkCategory) return { success: true as const, data: [] };

    const drinks = await db.query.menuItems.findMany({
      where: (item, { and, eq }) => and(
        eq(item.restaurantId, source.restaurantId), eq(item.categoryId, drinkCategory.id),
        eq(item.isAvailable, true), eq(item.isArchived, false),
      ),
      columns: { id: true, name: true, imageUrl: true, basePrice: true },
      with: {
        variants: {
          where: (variant, { and, eq }) => and(eq(variant.isAvailable, true), eq(variant.isArchived, false)),
          columns: { id: true, name: true, price: true, isAvailable: true },
        },
      },
      orderBy: (item, { asc }) => asc(item.name),
      limit: 10,
    });
    return { success: true as const, data: drinks };
  },
  ["tenant-cross-sell-drinks-v4"],
  { revalidate: 60 },
);

/** The source item is the only client reference; tenant scope is resolved from its DB row. */
export async function getCrossSellDrinks(rawMenuItemId: unknown) {
  const parsed = itemIdSchema.safeParse(rawMenuItemId);
  if (!parsed.success) return { success: false as const, error: "Menu item is unavailable." };
  try {
    if (!(await consumePublicAttempt("search", 120))) return { success: false as const, error: "Too many requests." };
    return getCachedCrossSellDrinks(parsed.data);
  } catch {
    console.error("Cross-sell drinks lookup failed.");
    return { success: false as const, error: "Drinks could not be loaded." };
  }
}

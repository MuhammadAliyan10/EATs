"use server";

import { db } from "@/database/db";
import { reviews, categories } from "@/database/schema";
import { eq, desc, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";

export async function getProductDetails(id: string) {
  try {
    const item = await db.query.menuItems.findFirst({
      where: (item, { eq, and }) => and(eq(item.id, id), eq(item.isAvailable, true), eq(item.isArchived, false)),
      with: {
        category: true,
        variants: true,
        addOns: true,
        reviews: {
          orderBy: [desc(reviews.createdAt)],
        },
      },
    });

    if (!item) {
      return { success: false, error: "Product not found" };
    }

    // Fetch recommended items (same category, excluding current item, limit 6)
    const sourceTags = item.tags;
    const recommendations = await db.query.menuItems.findMany({
      where: (t, { and, eq, ne }) => and(
        eq(t.restaurantId, item.restaurantId),
        eq(t.categoryId, item.categoryId),
        ne(t.id, id),
        eq(t.isAvailable, true),
        eq(t.isArchived, false),
        ...(sourceTags?.isSweet && !sourceTags.isDrink ? [sql`COALESCE(${t.tags}->>'isDrink', 'false') <> 'true'`] : []),
        ...(sourceTags?.isDrink && !sourceTags.isSweet ? [sql`COALESCE(${t.tags}->>'isSweet', 'false') <> 'true'`] : []),
      ),
      limit: 6,
    });
    const recommendedItems = recommendations;

    // Fetch global addon categories
    const addonCategories = await db.query.categories.findMany({
      where: eq(categories.isGlobalAddon, true),
    });

    let globalAddons: { categoryId: string; categoryName: string; items: unknown[] }[] = [];

    if (addonCategories.length > 0) {
      const catIds = addonCategories.map(c => c.id);

      // Single inArray query instead of N sequential queries (was: 1 DB call per category)
      const allAddonItems = await db.query.menuItems.findMany({
        where: (t, { and, eq, ne, inArray }) => and(
          inArray(t.categoryId, catIds),
          eq(t.isAvailable, true),
          ne(t.id, id)
        ),
        with: { variants: true },
      });

      // Group in JS — O(n), zero extra DB round-trips
      globalAddons = addonCategories
        .map(cat => ({
          categoryId: cat.id,
          categoryName: cat.name,
          items: allAddonItems.filter(i => i.categoryId === cat.id),
        }))
        .filter(g => g.items.length > 0);
    }

    const reviewList = item.reviews ?? [];
    const averageRating =
      reviewList.length > 0
        ? reviewList.reduce((acc, r) => acc + r.rating, 0) / reviewList.length
        : 0;

    return {
      success: true,
      data: {
        ...item,
        averageRating: Number(averageRating.toFixed(1)),
        reviewCount: reviewList.length,
        recommendedItems,
        globalAddons,
      },
    };
  } catch (error) {
    console.error("Error fetching product details:", error);
    return { success: false, error: "Failed to load product" };
  }
}

export async function submitReview(data: {
  menuItemId: string;
  customerName: string;
  rating: number;
  comment: string;
}) {
  try {
    await db.insert(reviews).values({
      menuItemId:   data.menuItemId,
      customerName: data.customerName,
      rating:       data.rating,
      comment:      data.comment,
    });

    revalidatePath(`/product/${data.menuItemId}`);
    return { success: true };
  } catch (error) {
    console.error("Error submitting review:", error);
    return { success: false, error: "Failed to submit review" };
  }
}

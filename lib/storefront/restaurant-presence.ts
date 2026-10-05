import "server-only";

import { unstable_cache } from "next/cache";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { customerAccounts, itemVariants, menuItems, restaurantReviews, categories, reviews } from "@/database/schema";
import { db } from "@/database/db";
import type { ResolvedPublicRestaurantTenant } from "@/lib/storefront/resolve-public-restaurant-tenant";

export interface RestaurantPresenceItem {
  id: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  basePrice: number;
  displayPrice: number | null;
  displayPriceFrom: boolean;
  isAvailable: boolean;
  rating: number | null;
  reviewCount: number;
  categoryName: string;
}

export interface RestaurantPresenceData {
  featuredItems: RestaurantPresenceItem[];
  reviewSummary: { rating: number; count: number };
  recentReviews: { rating: number; comment: string | null; reviewerName: string; createdAt: string }[];
}

const emptyData: RestaurantPresenceData = { featuredItems: [], reviewSummary: { rating: 0, count: 0 }, recentReviews: [] };

function getCachedRestaurantPresence(restaurantId: string) {
  return unstable_cache(async (): Promise<RestaurantPresenceData> => {
    const [featuredRows, reviewSummaryRows, reviewRows] = await Promise.all([
      db.select({
        id: menuItems.id,
        name: menuItems.name,
        description: menuItems.description,
        imageUrl: menuItems.imageUrl,
        basePrice: menuItems.basePrice,
        categoryName: categories.name,
      }).from(menuItems)
        .innerJoin(categories, and(eq(categories.id, menuItems.categoryId), eq(categories.restaurantId, menuItems.restaurantId)))
        .where(and(
          eq(menuItems.restaurantId, restaurantId), eq(menuItems.isFeatured, true), eq(menuItems.isAvailable, true), eq(menuItems.isArchived, false),
          eq(categories.isActive, true), eq(categories.isArchived, false),
        ))
        .orderBy(asc(menuItems.name), asc(menuItems.id)).limit(6),
      db.select({ rating: sql<number>`coalesce(round(avg(${restaurantReviews.rating})::numeric, 1), 0)::real`, count: sql<number>`count(*)::int` })
        .from(restaurantReviews).where(eq(restaurantReviews.restaurantId, restaurantId)),
      db.select({ rating: restaurantReviews.rating, comment: restaurantReviews.comment, reviewerName: customerAccounts.fullName, createdAt: restaurantReviews.createdAt })
        .from(restaurantReviews).innerJoin(customerAccounts, eq(customerAccounts.id, restaurantReviews.customerAccountId))
        .where(and(eq(restaurantReviews.restaurantId, restaurantId), eq(customerAccounts.status, "active"), sql`nullif(trim(${restaurantReviews.comment}), '') is not null`))
        .orderBy(desc(restaurantReviews.createdAt), desc(restaurantReviews.id)).limit(5),
    ]);

    const featuredIds = featuredRows.map((row) => row.id);
    const [variantRows, ratingRows] = featuredIds.length > 0 ? await Promise.all([
      db.select({
        itemId: itemVariants.menuItemId,
        count: sql<number>`count(*) filter (where ${itemVariants.isArchived} = false)::int`,
        availableCount: sql<number>`count(*) filter (where ${itemVariants.isAvailable} = true and ${itemVariants.isArchived} = false)::int`,
        minimumPrice: sql<number | null>`min(${itemVariants.price}) filter (where ${itemVariants.isAvailable} = true and ${itemVariants.isArchived} = false)`,
      }).from(itemVariants).where(inArray(itemVariants.menuItemId, featuredIds)).groupBy(itemVariants.menuItemId),
      db.select({
        itemId: reviews.menuItemId,
        rating: sql<number>`round(avg(${reviews.rating})::numeric, 1)::real`,
        count: sql<number>`count(*)::int`,
      }).from(reviews).where(and(inArray(reviews.menuItemId, featuredIds), eq(reviews.verifiedPurchase, true)))
        .groupBy(reviews.menuItemId),
    ]) : [[], []];

    const variants = new Map(variantRows.map((row) => [row.itemId, row]));
    const ratings = new Map(ratingRows.map((row) => [row.itemId, row]));
    return {
      featuredItems: featuredRows.map((row) => {
        const variant = variants.get(row.id);
        const rating = ratings.get(row.id);
        const hasVariants = Number(variant?.count ?? 0) > 0;
        const availableVariantCount = Number(variant?.availableCount ?? 0);
        const isAvailable = !hasVariants || availableVariantCount > 0;
        return {
          id: row.id, name: row.name, description: row.description, imageUrl: row.imageUrl,
          basePrice: row.basePrice, displayPrice: hasVariants ? (variant?.minimumPrice === null || variant?.minimumPrice === undefined ? null : Number(variant.minimumPrice)) : row.basePrice,
          displayPriceFrom: availableVariantCount > 1, isAvailable,
          rating: rating ? Number(rating.rating) : null, reviewCount: Number(rating?.count ?? 0), categoryName: row.categoryName,
        };
      }),
      reviewSummary: { rating: Number(reviewSummaryRows[0]?.rating ?? 0), count: Number(reviewSummaryRows[0]?.count ?? 0) },
      recentReviews: reviewRows.map((row) => ({ rating: row.rating, comment: row.comment, reviewerName: row.reviewerName, createdAt: row.createdAt.toISOString() })),
    };
  }, [`public-restaurant-presence-${restaurantId}`], { revalidate: 60, tags: [`public-restaurant-${restaurantId}`, `public-menu-${restaurantId}`, `restaurant-deals-${restaurantId}`] });
}

export async function getPublicRestaurantPresence(tenant: ResolvedPublicRestaurantTenant): Promise<RestaurantPresenceData> {
  try {
    return await getCachedRestaurantPresence(tenant.restaurantId)();
  } catch (error) {
    console.error("Failed to load public restaurant highlights:", error);
    return emptyData;
  }
}

"use server";

import { db } from "@/database/db";
import { menuItems, reviews } from "@/database/schema";
import { requireManagerPermission } from "@/lib/auth/session";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeActivityLog } from "@/server/services/activity";
import { getVerifiedQuality } from "@/lib/reviews/quality";
import { reviewReports } from "@/database/reputation-schema";
import { consumeAdminAttempt } from "@/lib/auth/rate-limit";

const reportReviewSchema = z.object({
  reviewId: z.string().uuid(),
  reason: z.enum(["privacy", "harassment", "irrelevant", "suspected_fraud", "other"]),
  details: z.string().trim().max(1000).optional().transform((value) => value || undefined),
}).strict();

export async function reportReview(input: unknown) {
  const session = await requireManagerPermission("menu", "read");
  if (!session.restaurantId) throw new Error("No restaurant context");
  const parsed = reportReviewSchema.safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Choose a reason and provide no more than 1,000 characters of detail." };
  if (!await consumeAdminAttempt("reviews", session.restaurantId, session.id, 5)) {
    return { success: false as const, error: "Too many reports. Please try again later." };
  }

  const [review] = await db.select({ id: reviews.id, restaurantId: menuItems.restaurantId })
    .from(reviews).innerJoin(menuItems, eq(menuItems.id, reviews.menuItemId))
    .where(and(eq(reviews.id, parsed.data.reviewId), eq(menuItems.restaurantId, session.restaurantId), eq(reviews.verifiedPurchase, true)))
    .limit(1);
  if (!review) return { success: false as const, error: "Verified review not found for this restaurant." };
  const inserted = await db.insert(reviewReports).values({
    reviewId: review.id,
    restaurantId: review.restaurantId,
    reportedByUserId: session.id,
    reason: parsed.data.reason,
    details: parsed.data.details ?? null,
  }).onConflictDoNothing({ target: [reviewReports.reviewId, reviewReports.reportedByUserId] }).returning({ id: reviewReports.id });
  if (!inserted.length) return { success: false as const, error: "You have already reported this review." };
  await writeActivityLog("review.reported", "review", review.id);
  return { success: true as const };
}

export type RestaurantReview = {
  id: string;
  menuItemId: string;
  menuItemName: string;
  verifiedRating: number;
  verifiedRatingCount: number;
  qualityWarning: boolean;
  customerName: string;
  rating: number;
  comment: string | null;
  adminResponse: string | null;
  respondedAt: Date | null;
  createdAt: Date | null;
};

export async function getRestaurantReviews(page = 1, unansweredOnly = false) {
  const session = await requireManagerPermission("menu", "read");
  if (!session.restaurantId) throw new Error("No restaurant context");
  const parsedPage = z.number().int().min(1).max(10_000).safeParse(page);
  if (!parsedPage.success) return { success: false as const, error: "Invalid page." };
  const offset = (parsedPage.data - 1) * 20;
  const where = and(
    eq(menuItems.restaurantId, session.restaurantId),
    unansweredOnly ? isNull(reviews.adminResponse) : undefined,
  );
  const [data, countRows, [summary]] = await Promise.all([
    db.select({
      id: reviews.id,
      menuItemId: reviews.menuItemId,
      menuItemName: menuItems.name,
      customerName: reviews.customerName,
      rating: reviews.rating,
      comment: reviews.comment,
      adminResponse: reviews.adminResponse,
      respondedAt: reviews.respondedAt,
      createdAt: reviews.createdAt,
    }).from(reviews)
      .innerJoin(menuItems, eq(reviews.menuItemId, menuItems.id))
      .where(and(where, eq(reviews.verifiedPurchase, true)))
      .orderBy(desc(reviews.createdAt))
      .limit(20)
      .offset(offset),
    db.select({ total: sql<number>`count(*)` }).from(reviews)
      .innerJoin(menuItems, eq(reviews.menuItemId, menuItems.id))
      .where(and(where, eq(reviews.verifiedPurchase, true))),
    db.select({ unanswered: sql<number>`count(*) filter (where ${reviews.adminResponse} is null)::int`, averageRating: sql<number>`coalesce(avg(${reviews.rating}), 0)::numeric(3,2)` })
      .from(reviews).innerJoin(menuItems, eq(reviews.menuItemId, menuItems.id))
      .where(and(eq(menuItems.restaurantId, session.restaurantId), eq(reviews.verifiedPurchase, true))),
  ]);
  const itemIds = [...new Set(data.map(({ menuItemId }) => menuItemId))];
  const itemRatings = itemIds.length ? await db.select({
    menuItemId: reviews.menuItemId,
    rating: sql<number>`avg(${reviews.rating})::real`,
    reviewCount: sql<number>`count(*)::int`,
  }).from(reviews).where(and(inArray(reviews.menuItemId, itemIds), eq(reviews.verifiedPurchase, true))).groupBy(reviews.menuItemId) : [];
  const qualityByItem = new Map(itemRatings.map((row) => {
    const quality = getVerifiedQuality({ rating: Number(row.rating), reviewCount: Number(row.reviewCount) });
    return [row.menuItemId, { verifiedRating: quality.rating, verifiedRatingCount: quality.reviewCount, qualityWarning: quality.suppressed }] as const;
  }));
  return {
    success: true as const,
    data: data.map((review) => ({ ...review, ...(qualityByItem.get(review.menuItemId) ?? { verifiedRating: 3.5, verifiedRatingCount: 0, qualityWarning: false }) })) satisfies RestaurantReview[],
    total: Number(countRows[0]?.total ?? 0),
    page: parsedPage.data,
    pageCount: Math.ceil(Number(countRows[0]?.total ?? 0) / 20),
    unansweredTotal: Number(summary.unanswered ?? 0),
    averageRating: Number(summary.averageRating ?? 0),
  };
}

export async function respondToReview(reviewId: string, response: string) {
  const session = await requireManagerPermission("menu", "update");
  if (!session.restaurantId) throw new Error("No restaurant context");
  const parsed = z.object({ id: z.string().uuid(), response: z.string().trim().min(1).max(2000) }).safeParse({ id: reviewId, response });
  if (!parsed.success) return { success: false, error: "Enter a response of 1 to 2,000 characters." };

  const updated = await db.update(reviews).set({ adminResponse: parsed.data.response, respondedAt: new Date() })
    .where(and(
      eq(reviews.id, parsed.data.id),
      eq(reviews.verifiedPurchase, true),
      inArray(reviews.menuItemId, db.select({ id: menuItems.id }).from(menuItems).where(eq(menuItems.restaurantId, session.restaurantId))),
    )).returning({ id: reviews.id });
  if (!updated.length) return { success: false, error: "Review not found for this restaurant." };
  await writeActivityLog("review.responded", "review", parsed.data.id);
  revalidatePath("/admin/reviews");
  return { success: true };
}

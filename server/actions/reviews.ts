"use server";

import { db } from "@/database/db";
import { menuItems, reviews } from "@/database/schema";
import { requireManagerPermission } from "@/lib/auth/session";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeActivityLog } from "@/server/services/activity";

export type RestaurantReview = {
  id: string;
  menuItemId: string;
  menuItemName: string;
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
      .where(where)
      .orderBy(desc(reviews.createdAt))
      .limit(20)
      .offset(offset),
    db.select({ total: sql<number>`count(*)` }).from(reviews)
      .innerJoin(menuItems, eq(reviews.menuItemId, menuItems.id))
      .where(where),
    db.select({ unanswered: sql<number>`count(*) filter (where ${reviews.adminResponse} is null)::int`, averageRating: sql<number>`coalesce(avg(${reviews.rating}), 0)::numeric(3,2)` })
      .from(reviews).innerJoin(menuItems, eq(reviews.menuItemId, menuItems.id))
      .where(eq(menuItems.restaurantId, session.restaurantId)),
  ]);
  return {
    success: true as const,
    data: data satisfies RestaurantReview[],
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
      inArray(reviews.menuItemId, db.select({ id: menuItems.id }).from(menuItems).where(eq(menuItems.restaurantId, session.restaurantId))),
    )).returning({ id: reviews.id });
  if (!updated.length) return { success: false, error: "Review not found for this restaurant." };
  await writeActivityLog("review.responded", "review", parsed.data.id);
  revalidatePath("/admin/reviews");
  return { success: true };
}

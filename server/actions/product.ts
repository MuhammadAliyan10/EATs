"use server";

import { db } from "@/database/db";
import { reviews, categories, menuItems, restaurants } from "@/database/schema";
import { eq, and } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { consumePublicAttempt } from "@/lib/auth/rate-limit";

const reviewInputSchema = z.object({
  menuItemId: z.string().uuid(),
  customerName: z.string().trim().min(2).max(120),
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().min(5).max(2000),
}).strict();

export async function submitReview(rawData: unknown) {
  const parsed = reviewInputSchema.safeParse(rawData);
  if (!parsed.success) return { success: false, error: "Check the review details and try again." };
  let allowed: boolean;
  try {
    allowed = await consumePublicAttempt("review", 5);
  } catch {
    return { success: false, error: "Reviews are temporarily unavailable. Please try again." };
  }
  if (!allowed) return { success: false, error: "Too many review attempts. Please try again later." };

  const data = parsed.data;
  try {
    const [item] = await db.select({ id: menuItems.id }).from(menuItems)
      .innerJoin(categories, and(eq(categories.id, menuItems.categoryId), eq(categories.restaurantId, menuItems.restaurantId)))
      .innerJoin(restaurants, eq(restaurants.id, menuItems.restaurantId))
      .where(and(
        eq(menuItems.id, data.menuItemId), eq(menuItems.isAvailable, true), eq(menuItems.isArchived, false),
        eq(categories.isActive, true), eq(categories.isArchived, false), eq(restaurants.isActive, true),
      )).limit(1);
    if (!item) return { success: false, error: "This menu item is not available for reviews." };

    await db.insert(reviews).values({
      menuItemId: data.menuItemId,
      customerName: data.customerName,
      rating: data.rating,
      comment: data.comment,
    });

    revalidatePath(`/product/${data.menuItemId}`);
    return { success: true };
  } catch {
    console.error("Review submission failed.");
    return { success: false, error: "Failed to submit review" };
  }
}

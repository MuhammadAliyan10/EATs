"use server";

import { and, desc, eq, isNull, or, sql } from "drizzle-orm";
import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";
import { db } from "@/database/db";
import { menuItems, orderItems, orders, restaurantReviews, restaurantTableSessions, restaurants, reviews, users } from "@/database/schema";
import { getCustomerSession } from "@/lib/auth/customer-session";
import { normalizePakistaniPhone } from "@/lib/phone";
import { consumeReviewAttempt } from "@/lib/auth/rate-limit";

const itemReviewSchema = z.object({ orderItemId: z.string().uuid(), rating: z.number().min(1).max(5).refine((value) => Math.abs(value * 10 - Math.round(value * 10)) < 1e-7, "Rating can have one decimal place."), comment: z.string().trim().max(2000).optional().transform((value) => value || undefined) }).strict();
const restaurantReviewSchema = z.object({ orderId: z.string().trim().min(1).max(12), restaurantId: z.string().uuid(), rating: z.number().int().min(1).max(5), comment: z.string().trim().max(2000).optional() }).strict();

const completedOrderForItem = sql`(
  ${orders.status} = 'delivered'
  AND (${orders.orderType} <> 'dine_in' OR EXISTS (
    SELECT 1 FROM ${restaurantTableSessions} completed_session
    WHERE completed_session.id = ${orders.tableSessionId} AND completed_session.is_open = false
  ))
)`;

function notRestaurantStaff(phone: string) {
  return sql`NOT EXISTS (
    SELECT 1 FROM ${users} restaurant_staff
    WHERE restaurant_staff.restaurant_id = ${orders.restaurantId}
      AND restaurant_staff.role <> 'customer'
      AND regexp_replace(restaurant_staff.phone, '[^0-9]', '', 'g') = ${phone}
  )`;
}

async function authenticatedReviewAccount() {
  const session = await getCustomerSession();
  if (!session) return null;
  return { ...session, normalizedPhone: normalizePakistaniPhone(session.phone) };
}

export async function getEligibleItemReviewOrders(rawMenuItemId: unknown) {
  const customer = await authenticatedReviewAccount();
  const parsed = z.string().uuid().safeParse(rawMenuItemId);
  if (!parsed.success) return { success: false as const, reason: "invalid_item" as const, error: "This menu item is unavailable for review.", orders: [] };
  if (!customer) return { success: false as const, reason: "unauthenticated" as const, error: "Sign in to review an item you ordered.", orders: [] };
  const [rows, personalReviews] = await Promise.all([
    db.select({ orderItemId: orderItems.id, orderId: orders.id, restaurantName: restaurants.name, createdAt: orders.createdAt })
    .from(orderItems).innerJoin(orders, eq(orders.id, orderItems.orderId))
    .innerJoin(restaurants, eq(restaurants.id, orders.restaurantId))
    .where(and(
      eq(orderItems.menuItemId, parsed.data),
      or(eq(orders.customerAccountId, customer.id), eq(sql<string>`regexp_replace(${orders.customerPhone}, '[^0-9]', '', 'g')`, customer.normalizedPhone)),
      completedOrderForItem,
      notRestaurantStaff(customer.normalizedPhone),
      or(
        isNull(sql`(select ${reviews.id} from ${reviews} where ${reviews.orderItemId} = ${orderItems.id} limit 1)`),
        sql`EXISTS (SELECT 1 FROM ${reviews} own_review WHERE own_review.menu_item_id = ${parsed.data} AND own_review.customer_account_id = ${customer.id} AND own_review.verified_purchase = true)`,
      ),
    ))
    .orderBy(desc(orders.createdAt)).limit(20),
    db.select({ rating: reviews.rating, comment: reviews.comment }).from(reviews)
      .where(and(eq(reviews.menuItemId, parsed.data), eq(reviews.customerAccountId, customer.id), eq(reviews.verifiedPurchase, true))).limit(1),
  ]);
  return { success: true as const, orders: rows, personalReview: personalReviews[0] ?? null };
}

export async function submitReview(menuItemId: unknown, rawData: unknown) {
  const customer = await authenticatedReviewAccount();
  const parsedId = z.string().uuid().safeParse(menuItemId);
  const parsed = itemReviewSchema.safeParse(rawData);
  if (!customer) return { success: false, error: "Sign in to write a review." };
  if (!parsedId.success || !parsed.success) return { success: false, error: "Choose a completed order and check the review details." };
  try {
    if (!(await consumeReviewAttempt(customer.id))) return { success: false, error: "Too many review attempts. Please try again later." };
    await db.transaction(async (tx) => {
      const [item] = await tx.select({ id: menuItems.id }).from(menuItems).where(eq(menuItems.id, parsedId.data)).for("update");
      if (!item) throw new Error("REVIEW_NOT_ELIGIBLE");
      const [purchased] = await tx.select({ orderItemId: orderItems.id, restaurantId: menuItems.restaurantId })
        .from(orderItems).innerJoin(orders, eq(orders.id, orderItems.orderId)).innerJoin(menuItems, eq(menuItems.id, orderItems.menuItemId))
        .where(and(eq(orderItems.id, parsed.data.orderItemId), eq(orderItems.menuItemId, parsedId.data), or(eq(orders.customerAccountId, customer.id), eq(sql<string>`regexp_replace(${orders.customerPhone}, '[^0-9]', '', 'g')`, customer.normalizedPhone)), completedOrderForItem, notRestaurantStaff(customer.normalizedPhone))).limit(1);
      if (!purchased) throw new Error("REVIEW_NOT_ELIGIBLE");
      const [prior] = await tx.select({ id: reviews.id }).from(reviews).where(and(eq(reviews.customerAccountId, customer.id), eq(reviews.menuItemId, parsedId.data), eq(reviews.verifiedPurchase, true))).limit(1);
      const values = { customerName: customer.fullName, orderItemId: purchased.orderItemId, verifiedPurchase: true, rating: parsed.data.rating, comment: parsed.data.comment ?? null };
      if (prior) await tx.update(reviews).set(values).where(eq(reviews.id, prior.id));
      else await tx.insert(reviews).values({ ...values, menuItemId: parsedId.data, customerAccountId: customer.id });
    });
    revalidatePath(`/product/${parsedId.data}`); revalidatePath("/account/reviews"); updateTag("restaurants");
    return { success: true };
  } catch {
    console.error("[customer-review] Verified item review submission failed.");
    return { success: false, error: "This completed order cannot be used for that review. Check that you have not already reviewed this item." };
  }
}

export async function submitRestaurantReview(rawData: unknown) {
  const customer = await authenticatedReviewAccount();
  const parsed = restaurantReviewSchema.safeParse(rawData);
  if (!customer) return { success: false, error: "Sign in to write a review." };
  if (!parsed.success) return { success: false, error: "Check the review details and try again." };
  try {
    if (!(await consumeReviewAttempt(customer.id))) return { success: false, error: "Too many review attempts. Please try again later." };
    await db.transaction(async (tx) => {
      const [order] = await tx.select({ id: orders.id }).from(orders).where(and(
        eq(orders.id, parsed.data.orderId), eq(orders.restaurantId, parsed.data.restaurantId), eq(orders.orderType, "dine_in"), eq(orders.status, "delivered"),
        or(eq(orders.customerAccountId, customer.id), eq(sql<string>`regexp_replace(${orders.customerPhone}, '[^0-9]', '', 'g')`, customer.normalizedPhone)),
        sql`EXISTS (SELECT 1 FROM ${restaurantTableSessions} completed_session WHERE completed_session.id = ${orders.tableSessionId} AND completed_session.is_open = false)`,
        sql`NOT EXISTS (SELECT 1 FROM ${users} restaurant_staff WHERE restaurant_staff.restaurant_id = ${orders.restaurantId} AND restaurant_staff.role <> 'customer' AND regexp_replace(restaurant_staff.phone, '[^0-9]', '', 'g') = ${customer.normalizedPhone})`,
      )).for("update").limit(1);
      if (!order) throw new Error("REVIEW_NOT_ELIGIBLE");
      await tx.insert(restaurantReviews).values({ restaurantId: parsed.data.restaurantId, customerAccountId: customer.id, orderId: order.id, rating: parsed.data.rating, comment: parsed.data.comment || null })
        .onConflictDoUpdate({ target: [restaurantReviews.customerAccountId, restaurantReviews.restaurantId], set: { orderId: order.id, rating: parsed.data.rating, comment: parsed.data.comment || null, updatedAt: new Date() } });
    });
    revalidatePath("/account/reviews");
    updateTag("restaurants");
    return { success: true };
  } catch {
    console.error("[customer-review] Verified restaurant review submission failed.");
    return { success: false, error: "Restaurant experience reviews are available after a completed dine-in session." };
  }
}

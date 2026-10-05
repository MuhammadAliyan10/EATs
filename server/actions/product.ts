"use server";

import { and, desc, eq, isNull, ne, or, sql } from "drizzle-orm";
import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";
import { db } from "@/database/db";
import { menuItems, orderItems, orders, restaurantReviews, restaurants, reviews } from "@/database/schema";
import { getCustomerSession } from "@/lib/auth/customer-session";
import { normalizePakistaniPhone } from "@/lib/phone";
import { consumePublicAttempt } from "@/lib/auth/rate-limit";

const itemReviewSchema = z.object({ orderItemId: z.string().uuid(), rating: z.number().int().min(1).max(5), comment: z.string().trim().min(5).max(2000) }).strict();
const restaurantReviewSchema = z.object({ orderId: z.string().trim().min(1).max(12), restaurantId: z.string().uuid(), rating: z.number().int().min(1).max(5), comment: z.string().trim().max(2000).optional() }).strict();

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
  const rows = await db.select({ orderItemId: orderItems.id, orderId: orders.id, restaurantName: restaurants.name, createdAt: orders.createdAt })
    .from(orderItems).innerJoin(orders, eq(orders.id, orderItems.orderId))
    .innerJoin(restaurants, eq(restaurants.id, orders.restaurantId))
    .where(and(eq(orderItems.menuItemId, parsed.data), or(eq(orders.customerAccountId, customer.id), eq(sql<string>`regexp_replace(${orders.customerPhone}, '[^0-9]', '', 'g')`, customer.normalizedPhone)), or(eq(orders.status, "delivered"), and(eq(orders.orderType, "dine_in"), eq(orderItems.status, "served"))), ne(orders.status, "cancelled"), ne(orders.status, "rejected"), isNull(sql`(select ${reviews.id} from ${reviews} where ${reviews.orderItemId} = ${orderItems.id} limit 1)`)))
    .orderBy(desc(orders.createdAt)).limit(20);
  return { success: true as const, orders: rows };
}

export async function submitReview(menuItemId: unknown, rawData: unknown) {
  const customer = await authenticatedReviewAccount();
  const parsedId = z.string().uuid().safeParse(menuItemId);
  const parsed = itemReviewSchema.safeParse(rawData);
  if (!customer) return { success: false, error: "Sign in to write a review." };
  if (!parsedId.success || !parsed.success) return { success: false, error: "Choose a completed order and check the review details." };
  try {
    if (!(await consumePublicAttempt("review", 5))) return { success: false, error: "Too many review attempts. Please try again later." };
    const [purchased] = await db.select({ orderItemId: orderItems.id, orderId: orders.id, restaurantId: menuItems.restaurantId, orderType: orders.orderType, orderStatus: orders.status, itemStatus: orderItems.status })
      .from(orderItems).innerJoin(orders, eq(orders.id, orderItems.orderId)).innerJoin(menuItems, eq(menuItems.id, orderItems.menuItemId))
      .where(and(eq(orderItems.id, parsed.data.orderItemId), eq(orderItems.menuItemId, parsedId.data), or(eq(orders.customerAccountId, customer.id), eq(sql<string>`regexp_replace(${orders.customerPhone}, '[^0-9]', '', 'g')`, customer.normalizedPhone)), or(eq(orders.status, "delivered"), and(eq(orders.orderType, "dine_in"), eq(orderItems.status, "served"))), ne(orders.status, "cancelled"), ne(orders.status, "rejected"))).limit(1);
    if (!purchased) return { success: false, error: "Reviews are available after this order is completed." };
    const [prior] = await db.select({ id: reviews.id }).from(reviews).where(and(eq(reviews.customerAccountId, customer.id), eq(reviews.menuItemId, parsedId.data), eq(reviews.verifiedPurchase, true))).limit(1);
    if (prior) return { success: false, error: "You have already reviewed this item." };
    await db.insert(reviews).values({ menuItemId: parsedId.data, customerName: customer.fullName, customerAccountId: customer.id, orderItemId: purchased.orderItemId, verifiedPurchase: true, rating: parsed.data.rating, comment: parsed.data.comment });
    revalidatePath(`/product/${parsedId.data}`); revalidatePath("/account/reviews"); updateTag("restaurants");
    return { success: true };
  } catch {
    console.error("[customer-review] Verified item review submission failed.");
    return { success: false, error: "Could not submit this review. It may already have been reviewed." };
  }
}

export async function submitRestaurantReview(rawData: unknown) {
  const customer = await authenticatedReviewAccount();
  const parsed = restaurantReviewSchema.safeParse(rawData);
  if (!customer) return { success: false, error: "Sign in to write a review." };
  if (!parsed.success) return { success: false, error: "Check the review details and try again." };
  try {
    if (!(await consumePublicAttempt("review", 5))) return { success: false, error: "Too many review attempts. Please try again later." };
    const [order] = await db.select({ id: orders.id }).from(orders).where(and(
      eq(orders.id, parsed.data.orderId), eq(orders.restaurantId, parsed.data.restaurantId),
      or(eq(orders.customerAccountId, customer.id), eq(sql<string>`regexp_replace(${orders.customerPhone}, '[^0-9]', '', 'g')`, customer.normalizedPhone)),
      or(eq(orders.status, "delivered"), and(eq(orders.orderType, "dine_in"), sql`exists (select 1 from ${orderItems} served where served.order_id = ${orders.id} and served.status = 'served')`)),
      ne(orders.status, "cancelled"), ne(orders.status, "rejected"),
    )).limit(1);
    if (!order) return { success: false, error: "Only completed orders can be reviewed." };
    await db.insert(restaurantReviews).values({ restaurantId: parsed.data.restaurantId, customerAccountId: customer.id, orderId: order.id, rating: parsed.data.rating, comment: parsed.data.comment || null });
    revalidatePath("/account/reviews");
    updateTag("restaurants");
    return { success: true };
  } catch {
    console.error("[customer-review] Verified restaurant review submission failed.");
    return { success: false, error: "This order may already have a restaurant review." };
  }
}

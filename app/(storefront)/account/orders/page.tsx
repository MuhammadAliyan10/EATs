import { redirect } from "next/navigation";
import { desc, eq, sql } from "drizzle-orm";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/database/db";
import { orders, restaurantReviews, restaurants } from "@/database/schema";
import { getCustomerSession } from "@/lib/auth/customer-session";
import { RestaurantReviewForm } from "@/components/features/customer-auth/restaurant-review-form";

export default async function CustomerOrdersPage() {
  const customer = await getCustomerSession();
  if (!customer) redirect("/account/login");
  const [rows, reviewsWritten] = await Promise.all([
    db.select({ id: orders.id, restaurantId: restaurants.id, createdAt: orders.createdAt, status: orders.status, orderType: orders.orderType, totalAmount: orders.totalAmount, restaurantName: restaurants.name, slug: restaurants.slug, citySlug: restaurants.citySlug, trackingToken: orders.trackingToken, hasServedDineInItem: sql<boolean>`exists (select 1 from order_items oi where oi.order_id = ${orders.id} and oi.status = 'served')` }).from(orders).innerJoin(restaurants, eq(restaurants.id, orders.restaurantId)).where(eq(orders.customerAccountId, customer.id)).orderBy(desc(orders.createdAt), desc(orders.id)).limit(100),
    db.select({ restaurantId: restaurantReviews.restaurantId }).from(restaurantReviews).where(eq(restaurantReviews.customerAccountId, customer.id)),
  ]);
  const reviewedRestaurantIds = new Set(reviewsWritten.map((review) => review.restaurantId));
  return <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:px-8"><p className="text-sm font-semibold text-primary">Your account</p><h1 className="mt-1 text-3xl font-bold tracking-tight">Order history</h1><p className="mb-7 mt-2 text-muted-foreground">Your latest orders from Eats restaurants.</p><div className="space-y-3">{rows.length ? rows.map((order) => { const canReview = (order.status === "delivered" || (order.orderType === "dine_in" && order.hasServedDineInItem)) && !reviewedRestaurantIds.has(order.restaurantId); return <Card key={order.id}><CardHeader className="flex flex-row items-center justify-between gap-4 p-4"><div><CardTitle className="text-base">{order.restaurantName}</CardTitle><p className="mt-1 text-sm text-muted-foreground">{order.id} · {order.createdAt?.toLocaleDateString("en-PK") ?? "Date unavailable"}</p></div><span className="rounded-full bg-muted px-3 py-1 text-xs capitalize">{order.status.replaceAll("_", " ")}</span></CardHeader><CardContent className="flex flex-wrap items-center justify-between gap-3 px-4 pb-4"><span className="text-sm capitalize text-muted-foreground">{order.orderType.replaceAll("_", " ")} · Rs. {order.totalAmount.toLocaleString()}</span><div className="flex items-center gap-3"><a className="text-sm font-semibold text-primary hover:underline" href={`/${order.citySlug}/track/${encodeURIComponent(order.trackingToken)}`}>Track order</a>{canReview ? <RestaurantReviewForm orderId={order.id} restaurantId={order.restaurantId} restaurantName={order.restaurantName} /> : null}</div></CardContent></Card>; }) : <p className="rounded-lg border p-5 text-sm text-muted-foreground">Your order history will appear here after you place an order while signed in with your verified mobile number.</p>}</div></main>;
}

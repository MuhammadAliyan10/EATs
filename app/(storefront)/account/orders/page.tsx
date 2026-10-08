import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowUpRight, ClipboardList } from "lucide-react";
import { RestaurantReviewForm } from "@/components/features/customer-auth/restaurant-review-form";
import { CustomerAccountPageHeader } from "@/components/storefront/account/CustomerAccountPageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { db } from "@/database/db";
import { orderItems, orders, restaurantTableSessions, restaurants, reviews } from "@/database/schema";
import { getCustomerSession } from "@/lib/auth/customer-session";
import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { OrderItemReviewAction } from "@/components/features/customer-auth/order-item-review-action";

export default async function CustomerOrdersPage() {
  const customer = await getCustomerSession();
  if (!customer) redirect("/account/login");
  const rows = await db.select({ id: orders.id, restaurantId: restaurants.id, createdAt: orders.createdAt, status: orders.status, orderType: orders.orderType, totalAmount: orders.totalAmount, restaurantName: restaurants.name, slug: restaurants.slug, citySlug: restaurants.citySlug, trackingToken: orders.trackingToken, hasCompletedDineInSession: sql<boolean>`exists (select 1 from ${restaurantTableSessions} closed_session where closed_session.id = ${orders.tableSessionId} and closed_session.is_open = false)` }).from(orders).innerJoin(restaurants, eq(restaurants.id, orders.restaurantId)).where(eq(orders.customerAccountId, customer.id)).orderBy(desc(orders.createdAt), desc(orders.id)).limit(100);
  const deliveredOrderIds = rows.filter((order) => order.status === "delivered" && (order.orderType !== "dine_in" || order.hasCompletedDineInSession)).map(({ id }) => id);
  const reviewableItems = deliveredOrderIds.length ? await db.select({ orderItemId: orderItems.id, orderId: orderItems.orderId, menuItemId: orderItems.menuItemId, itemName: orderItems.itemName })
      .from(orderItems).innerJoin(orders, eq(orders.id, orderItems.orderId))
      .where(and(inArray(orders.id, deliveredOrderIds), eq(orders.customerAccountId, customer.id), isNotNull(orderItems.menuItemId)))
      .limit(1000) : [];
  const reviewableItemIds = [...new Set(reviewableItems.flatMap(({ menuItemId }) => menuItemId ? [menuItemId] : []))];
  const personalReviews = reviewableItemIds.length ? await db.select({ menuItemId: reviews.menuItemId, rating: reviews.rating, comment: reviews.comment }).from(reviews)
      .where(and(eq(reviews.customerAccountId, customer.id), eq(reviews.verifiedPurchase, true), inArray(reviews.menuItemId, reviewableItemIds)))
    : [];
  const reviewByItem = new Map(personalReviews.map((review) => [review.menuItemId, review]));
  const itemsByOrder = new Map<string, typeof reviewableItems>();
  for (const item of reviewableItems) itemsByOrder.set(item.orderId, [...(itemsByOrder.get(item.orderId) ?? []), item]);

  return <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
    <CustomerAccountPageHeader title="Order history" description="Your latest orders from Eats restaurants." />
    <div className="space-y-2">
      {rows.length ? rows.map((order) => {
        const canReview = order.status === "delivered" && order.orderType === "dine_in" && order.hasCompletedDineInSession;
        const canReviewItems = order.status === "delivered" && (order.orderType !== "dine_in" || order.hasCompletedDineInSession);
        const statusClass = order.status === "delivered" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : order.status === "cancelled" || order.status === "rejected" ? "border-destructive/20 bg-destructive/5 text-destructive" : "border-border bg-muted/60 text-muted-foreground";
        return <Card key={order.id} className="rounded-xl py-0 shadow-none">
          <CardContent className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:gap-4 sm:p-4">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate font-semibold">{order.restaurantName}</h2>
                <Badge variant="outline" className={`capitalize ${statusClass}`}>{order.status.replaceAll("_", " ")}</Badge>
              </div>
              <p className="mt-1 truncate text-sm text-muted-foreground">Order {order.id} <span aria-hidden="true">·</span> {order.createdAt?.toLocaleDateString("en-PK", { day: "numeric", month: "short", year: "numeric" }) ?? "Date unavailable"}</p>
              <p className="mt-1 text-sm text-muted-foreground"><span className="capitalize">{order.orderType.replaceAll("_", " ")}</span><span aria-hidden="true"> · </span><span className="font-medium text-foreground">Rs. {order.totalAmount.toLocaleString("en-PK")}</span></p>
            </div>
            <div className="flex shrink-0 items-center gap-2 border-t pt-2 sm:border-0 sm:pt-0">
              <Button asChild variant="ghost" size="sm" className="h-9 px-2.5">
                <Link href={`/${order.citySlug}/track/${encodeURIComponent(order.trackingToken)}`}>Track <ArrowUpRight className="ml-1 size-4" aria-hidden="true" /></Link>
              </Button>
              {canReview ? <RestaurantReviewForm orderId={order.id} restaurantId={order.restaurantId} restaurantName={order.restaurantName} /> : null}
            </div>
          </CardContent>
          {canReviewItems && (itemsByOrder.get(order.id)?.length ?? 0) > 0 ? <CardContent className="border-t px-3 py-3 sm:px-4">
            <p className="mb-2 text-xs font-medium text-muted-foreground">How were the items in this order?</p>
            <div className="flex flex-wrap gap-2">{itemsByOrder.get(order.id)?.map((item) => <div key={item.orderItemId} className="flex max-w-full items-center gap-2 rounded-lg border px-2.5 py-2">
              <span className="max-w-48 truncate text-sm">{item.itemName}</span>
              <OrderItemReviewAction menuItemId={item.menuItemId!} orderItemId={item.orderItemId} itemName={item.itemName} initialReview={reviewByItem.get(item.menuItemId!)} />
            </div>)}</div>
          </CardContent> : null}
        </Card>;
      }) : <Card className="rounded-xl border-dashed py-0 shadow-none"><CardContent className="flex items-center gap-3 p-5"><ClipboardList className="size-5 text-muted-foreground" aria-hidden="true" /><div><h2 className="font-medium">No orders yet</h2><p className="mt-1 text-sm text-muted-foreground">Orders placed while signed in with your verified number will appear here.</p></div></CardContent></Card>}
    </div>
  </main>;
}

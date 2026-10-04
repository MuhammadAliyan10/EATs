import { redirect } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/database/db";
import { menuItems, restaurantReviews, restaurants, reviews } from "@/database/schema";
import { getCustomerSession } from "@/lib/auth/customer-session";

export default async function CustomerReviewsPage() {
  const customer = await getCustomerSession();
  if (!customer) redirect("/account/login");
  const [itemReviews, placeReviews] = await Promise.all([
    db.select({ id: reviews.id, itemName: menuItems.name, rating: reviews.rating, comment: reviews.comment, createdAt: reviews.createdAt }).from(reviews).innerJoin(menuItems, eq(menuItems.id, reviews.menuItemId)).where(and(eq(reviews.customerAccountId, customer.id), eq(reviews.verifiedPurchase, true))).orderBy(desc(reviews.createdAt)).limit(100),
    db.select({ id: restaurantReviews.id, restaurantName: restaurants.name, rating: restaurantReviews.rating, comment: restaurantReviews.comment, createdAt: restaurantReviews.createdAt }).from(restaurantReviews).innerJoin(restaurants, eq(restaurants.id, restaurantReviews.restaurantId)).where(eq(restaurantReviews.customerAccountId, customer.id)).orderBy(desc(restaurantReviews.createdAt)).limit(100),
  ]);
  return <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:px-8"><p className="text-sm font-semibold text-primary">Your account</p><h1 className="mt-1 text-3xl font-bold tracking-tight">Your reviews</h1><p className="mb-7 mt-2 text-muted-foreground">Reviews you shared after ordering.</p><div className="grid gap-7 md:grid-cols-2">{[{ title: "Menu items", rows: itemReviews.map((item) => ({ id: item.id, name: item.itemName, rating: item.rating, comment: item.comment, createdAt: item.createdAt })) }, { title: "Restaurants", rows: placeReviews.map((item) => ({ id: item.id, name: item.restaurantName, rating: item.rating, comment: item.comment, createdAt: item.createdAt })) }].map((section) => <section key={section.title}><h2 className="mb-3 text-xl font-semibold">{section.title}</h2><div className="space-y-3">{section.rows.length ? section.rows.map((review) => <Card key={review.id}><CardHeader className="p-4"><CardTitle className="text-base">{review.name}</CardTitle><p className="text-sm text-muted-foreground">{review.rating} / 5 · {review.createdAt?.toLocaleDateString("en-PK") ?? "Date unavailable"}</p></CardHeader>{review.comment ? <CardContent className="px-4 pb-4 text-sm">{review.comment}</CardContent> : null}</Card>) : <p className="text-sm text-muted-foreground">No reviews yet.</p>}</div></section>)}</div></main>;
}

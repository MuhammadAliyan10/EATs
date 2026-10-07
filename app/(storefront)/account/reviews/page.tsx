import { redirect } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { MessageSquareQuote, Star } from "lucide-react";
import { CustomerAccountPageHeader } from "@/components/storefront/account/CustomerAccountPageHeader";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PersistentTabs } from "@/components/shared/persistent-tabs";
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
  const itemRows = itemReviews.map((item) => ({ id: item.id, name: item.itemName, rating: item.rating, comment: item.comment, createdAt: item.createdAt }));
  const restaurantRows = placeReviews.map((item) => ({ id: item.id, name: item.restaurantName, rating: item.rating, comment: item.comment, createdAt: item.createdAt }));
  const totalReviews = itemRows.length + restaurantRows.length;

  return <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
    <CustomerAccountPageHeader title="Your reviews" description="A record of the restaurants and menu items you reviewed." />
    <Card className="mb-6 max-w-sm rounded-xl py-0 shadow-none"><CardContent className="flex items-center gap-3 p-4">
      <div className="grid size-10 place-items-center rounded-lg bg-primary/10 text-primary"><MessageSquareQuote className="size-5" aria-hidden="true" /></div>
      <div><p className="text-sm text-muted-foreground">Reviews shared</p><p className="text-xl font-semibold tabular-nums">{totalReviews}</p></div>
    </CardContent></Card>

    <PersistentTabs defaultValue="restaurants" allowedValues={["restaurants", "items"]} className="gap-5">
      <TabsList className="h-11 w-full justify-start gap-5 overflow-x-auto sm:w-auto">
        <TabsTrigger value="restaurants" className="h-11">Restaurants <Badge variant="secondary" className="ml-1">{restaurantRows.length}</Badge></TabsTrigger>
        <TabsTrigger value="items" className="h-11">Menu items <Badge variant="secondary" className="ml-1">{itemRows.length}</Badge></TabsTrigger>
      </TabsList>
      <TabsContent value="restaurants"><ReviewList reviews={restaurantRows} type="restaurant" /></TabsContent>
      <TabsContent value="items"><ReviewList reviews={itemRows} type="item" /></TabsContent>
    </PersistentTabs>
  </main>;
}

type ReviewRow = { id: string; name: string; rating: number; comment: string | null; createdAt: Date | null };

function ReviewList({ reviews: rows, type }: { reviews: ReviewRow[]; type: "restaurant" | "item" }) {
  if (!rows.length) return <Card className="rounded-xl border-dashed py-0 shadow-none"><CardContent className="p-6 text-center">
    <MessageSquareQuote className="mx-auto size-6 text-muted-foreground" aria-hidden="true" />
    <h2 className="mt-2 font-semibold">No {type === "restaurant" ? "restaurant" : "menu item"} reviews yet</h2>
    <p className="mt-1 text-sm text-muted-foreground">Reviews you leave after a completed order will appear here.</p>
  </CardContent></Card>;

  return <div className="grid gap-3 md:grid-cols-2">{rows.map((review) => <Card key={review.id} className="rounded-xl py-0 shadow-none">
    <CardContent className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><p className="truncate font-semibold">{review.name}</p><p className="mt-1 text-xs text-muted-foreground">{review.createdAt?.toLocaleDateString("en-PK", { day: "numeric", month: "short", year: "numeric" }) ?? "Date unavailable"}</p></div>
        <div className="shrink-0 text-right" aria-label={`${review.rating} out of 5 stars`}>
          <div className="flex items-center gap-0.5 text-amber-500">{Array.from({ length: 5 }, (_, index) => <Star key={index} className={`size-3.5 ${index < review.rating ? "fill-current" : "text-muted-foreground/30"}`} aria-hidden="true" />)}</div>
          <p className="mt-1 text-xs font-medium text-muted-foreground">{review.rating}/5</p>
        </div>
      </div>
      {review.comment ? <p className="mt-3 whitespace-pre-wrap break-words border-t pt-3 text-sm leading-relaxed text-muted-foreground">{review.comment}</p> : <p className="mt-3 border-t pt-3 text-sm italic text-muted-foreground">No written comment.</p>}
    </CardContent>
  </Card>)}</div>;
}

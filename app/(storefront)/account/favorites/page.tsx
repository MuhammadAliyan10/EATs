import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowUpRight, MapPin, Utensils } from "lucide-react";
import { RemoveCustomerFavorite } from "@/components/features/customer-auth/customer-account-forms";
import { CustomerAccountPageHeader } from "@/components/storefront/account/CustomerAccountPageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getCustomerDiscoveryData } from "@/server/actions/customer-discovery";

export default async function CustomerFavoritesPage() {
  const data = await getCustomerDiscoveryData();
  if (!data.success) redirect("/account/login");

  return <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
    <CustomerAccountPageHeader title="Favorites" description="Restaurants and dishes you have saved." />
    <section className="grid items-start gap-8 md:grid-cols-2">
      <FavoriteSection title="Restaurants" count={data.favoriteRestaurants.length} empty="No saved restaurants yet.">
        {data.favoriteRestaurants.map((item) => <Card key={item.id} className="rounded-xl py-0 shadow-none">
          <CardContent className="flex items-center gap-3 p-3 sm:p-4">
            <div className="grid size-11 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><MapPin className="size-5" aria-hidden="true" /></div>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold leading-5">{item.name}</p>
              <p className="mt-1 truncate text-sm text-muted-foreground">{item.citySlug}</p>
            </div>
            <Button asChild variant="ghost" size="icon" className="size-9 shrink-0" aria-label={`View ${item.name}`}>
              <Link href={`/${item.citySlug}/${item.slug}`}><ArrowUpRight className="size-4" aria-hidden="true" /></Link>
            </Button>
            <RemoveCustomerFavorite kind="restaurant" id={item.id} compact />
          </CardContent>
        </Card>)}
      </FavoriteSection>

      <FavoriteSection title="Menu items" count={data.favoriteItems.length} empty="No saved menu items yet.">
        {data.favoriteItems.map((item) => <Card key={item.id} className="rounded-xl py-0 shadow-none">
          <CardContent className="flex items-center gap-3 p-3 sm:p-4">
            <div className="grid size-11 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"><Utensils className="size-5" aria-hidden="true" /></div>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold leading-5">{item.name}</p>
              <p className="mt-1 truncate text-sm text-muted-foreground">{item.restaurantName} · {item.citySlug}</p>
            </div>
            <Button asChild variant="ghost" size="icon" className="size-9 shrink-0" aria-label={`View ${item.name} at ${item.restaurantName}`}>
              <Link href={`/${item.citySlug}/${item.restaurantSlug}`}><ArrowUpRight className="size-4" aria-hidden="true" /></Link>
            </Button>
            <RemoveCustomerFavorite kind="item" id={item.id} compact />
          </CardContent>
        </Card>)}
      </FavoriteSection>
    </section>
  </main>;
}

function FavoriteSection({ title, count, empty, children }: { title: string; count: number; empty: string; children: React.ReactNode }) {
  return <section aria-label={title} className="min-w-0">
    <div className="mb-3 flex items-center gap-2">
      <h2 className="text-lg font-semibold">{title}</h2>
      <Badge variant="secondary">{count}</Badge>
    </div>
    <div className="space-y-2">
      {count ? children : <Card className="rounded-xl border-dashed py-0 shadow-none"><CardContent className="p-4 text-sm text-muted-foreground">{empty}</CardContent></Card>}
    </div>
  </section>;
}

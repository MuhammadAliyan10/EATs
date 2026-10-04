import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { RemoveCustomerFavorite } from "@/components/features/customer-auth/customer-account-forms";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getCustomerDiscoveryData } from "@/server/actions/customer-discovery";

export default async function CustomerFavoritesPage() {
  const data = await getCustomerDiscoveryData();
  if (!data.success) redirect("/account/login");
  return <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:px-8"><p className="text-sm font-semibold text-primary">Your account</p><h1 className="mt-1 text-3xl font-bold tracking-tight">Favorites</h1><p className="mb-7 mt-2 text-muted-foreground">Restaurants and dishes you have saved.</p><section className="grid gap-7 md:grid-cols-2"><div><h2 className="mb-3 text-xl font-semibold">Restaurants</h2><div className="space-y-3">{data.favoriteRestaurants.length ? data.favoriteRestaurants.map((item) => <Card key={item.id}><CardHeader className="p-4"><CardTitle className="text-base">{item.name}</CardTitle><p className="text-sm text-muted-foreground">{item.citySlug}</p></CardHeader><CardContent className="flex gap-2 px-4 pb-4"><Button asChild variant="outline" size="sm"><Link href={`/${item.citySlug}/${item.slug}`}>View restaurant</Link></Button><RemoveCustomerFavorite kind="restaurant" id={item.id} /></CardContent></Card>) : <p className="text-sm text-muted-foreground">No saved restaurants yet.</p>}</div></div><div><h2 className="mb-3 text-xl font-semibold">Menu items</h2><div className="space-y-3">{data.favoriteItems.length ? data.favoriteItems.map((item) => <Card key={item.id}><CardHeader className="p-4"><CardTitle className="text-base">{item.name}</CardTitle><p className="text-sm text-muted-foreground">{item.restaurantName}</p></CardHeader><CardContent className="flex gap-2 px-4 pb-4"><Button asChild variant="outline" size="sm"><Link href={`/${item.citySlug}/${item.restaurantSlug}`}>View restaurant</Link></Button><RemoveCustomerFavorite kind="item" id={item.id} /></CardContent></Card>) : <p className="text-sm text-muted-foreground">No saved menu items yet.</p>}</div></div></section></main>;
}

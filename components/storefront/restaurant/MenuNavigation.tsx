"use client";

import { useMemo, useState } from "react";
import { useDebounce } from "use-debounce";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Search, Utensils } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { StorefrontProductCard } from "@/components/storefront/StorefrontProductCard";
import type { StorefrontMenuNavigationCategory, StorefrontMenuNavigationItem, StorefrontMenuItemRestaurant } from "@/lib/storefront/menu-navigation-types";
import { getCityMenuPage } from "@/server/actions/city-menu";
import { CITY_MENU_PAGE_SIZE } from "@/lib/storefront/city-menu-types";

type Props = {
  categories: StorefrontMenuNavigationCategory[];
  restaurant: StorefrontMenuItemRestaurant;
  themeColor: string;
  directionsHref?: string;
};

function categoryTag(name: string) {
  return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function toMenuItem(item: { id: string; name: string; description: string | null; imageUrl: string | null; basePrice: number; displayPrice: number | null; displayPriceFrom: boolean; rating: number | null; reviewCount: number; isAvailable: boolean }): StorefrontMenuNavigationItem {
  return { ...item, variants: undefined, addOns: undefined };
}

function MenuProductGrid({ items, restaurant, directionsHref }: { items: StorefrontMenuNavigationItem[]; restaurant: StorefrontMenuItemRestaurant; directionsHref?: string }) {
  if (items.length === 0) return <p className="py-6 text-sm text-muted-foreground">No menu items are available in this section yet.</p>;
  return <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{items.map((item) => <StorefrontProductCard key={item.id} item={item} restaurant={restaurant} categoryName="Menu" showRestaurantName={false} canOrder={restaurant.canOrder} dineInOnly={restaurant.dineInOnly} directionsHref={directionsHref} actionThemeColor={restaurant.themeColor} />)}</div>;
}

function CategorySection({ category, restaurant, directionsHref }: { category: StorefrontMenuNavigationCategory; restaurant: StorefrontMenuItemRestaurant; directionsHref?: string }) {
  const query = useInfiniteQuery({
    queryKey: ["restaurant-menu-category-v1", restaurant.citySlug, restaurant.restaurantSlug, category.id],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => getCityMenuPage({ citySlug: restaurant.citySlug, restaurantSlug: restaurant.restaurantSlug, tags: [categoryTag(category.name)], search: "", sort: "recommended", cursor: pageParam, limit: CITY_MENU_PAGE_SIZE }),
    getNextPageParam: (lastPage) => lastPage.hasMore ? lastPage.nextCursor : undefined,
    enabled: false,
    staleTime: 30_000,
  });
  const items = useMemo(() => {
    const all = [...category.items, ...(query.data?.pages.flatMap((page) => page.items.map(toMenuItem)) ?? [])];
    return [...new Map(all.map((item) => [item.id, item])).values()];
  }, [category.items, query.data]);

  return <section id={`menu-category-${category.id}`} aria-labelledby={`menu-category-heading-${category.id}`} className="scroll-mt-24 space-y-3">
    <div className="flex items-baseline justify-between gap-3"><h3 id={`menu-category-heading-${category.id}`} className="text-lg font-semibold tracking-tight">{category.name}</h3><span className="text-xs text-muted-foreground">{category.itemCount}</span></div>
    <MenuProductGrid items={items} restaurant={restaurant} directionsHref={directionsHref} />
    {(category.hasMore || query.hasNextPage) ? <div className="flex justify-center"><Button type="button" variant="outline" size="sm" disabled={query.isFetchingNextPage} onClick={() => { if (query.hasNextPage) void query.fetchNextPage(); else void query.fetchNextPage(); }}>{query.isFetchingNextPage ? "Loading…" : "Load more"}</Button></div> : null}
    {query.isFetchNextPageError ? <Button type="button" variant="link" onClick={() => void query.fetchNextPage()}>Could not load more items. Retry</Button> : null}
  </section>;
}

export function MenuNavigation({ categories, restaurant, themeColor, directionsHref }: Props) {
  const [search, setSearch] = useState("");
  const [debouncedSearch] = useDebounce(search.trim(), 300);
  const searchQuery = useQuery({
    queryKey: ["restaurant-menu-search-v1", restaurant.citySlug, restaurant.restaurantSlug, debouncedSearch],
    queryFn: () => getCityMenuPage({ citySlug: restaurant.citySlug, restaurantSlug: restaurant.restaurantSlug, tags: [], search: debouncedSearch, sort: "recommended", cursor: null, limit: CITY_MENU_PAGE_SIZE }),
    enabled: debouncedSearch.length >= 2,
    staleTime: 30_000,
  });
  const groupedResults = useMemo(() => {
    const grouped = new Map<string, StorefrontMenuNavigationItem[]>();
    for (const item of searchQuery.data?.items ?? []) {
      grouped.set(item.categoryName, [...(grouped.get(item.categoryName) ?? []), toMenuItem(item)]);
    }
    return [...grouped];
  }, [searchQuery.data]);
  const activeColor = /^#[\da-f]{6}$/i.test(themeColor) ? themeColor : "#FF5733";

  return <section aria-labelledby="restaurant-menu-heading" className="space-y-5">
    <div className="space-y-3"><div><h2 id="restaurant-menu-heading" className="text-xl font-bold tracking-tight">Menu</h2><p className="mt-1 text-sm text-muted-foreground">Browse dishes and find something you’ll love.</p></div>
      <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search menu" aria-label="Search restaurant menu" className="h-11 pl-9" /></div>
    </div>
    {debouncedSearch.length >= 2 ? <div aria-live="polite" className="space-y-6">
      {searchQuery.isPending ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="aspect-[16/13] rounded-md" />)}</div> : searchQuery.isError ? <div className="rounded-lg border p-4 text-sm"><p>Search is temporarily unavailable.</p><Button type="button" variant="link" className="h-auto px-0" onClick={() => void searchQuery.refetch()}>Try again</Button></div> : groupedResults.length > 0 ? groupedResults.map(([name, items]) => <section key={name} className="space-y-3"><h3 className="text-lg font-semibold">{name}</h3><MenuProductGrid items={items} restaurant={restaurant} directionsHref={directionsHref} /></section>) : <p className="rounded-lg border bg-card p-5 text-sm text-muted-foreground">No items match “{debouncedSearch}”. Try another dish or category.</p>}
      {searchQuery.data?.hasMore ? <p className="text-center text-xs text-muted-foreground">Showing the first {searchQuery.data.items.length} matches. Refine your search to narrow the results.</p> : null}
    </div> : <>
      {categories.length > 0 ? <nav aria-label="Menu categories" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">{categories.map((category) => <a key={category.id} href={`#menu-category-${category.id}`} className="inline-flex min-h-10 shrink-0 items-center rounded-full border px-4 text-sm font-medium text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" style={{ borderColor: `${activeColor}55` }}>{category.name}</a>)}</nav> : null}
      {categories.length > 0 ? categories.map((category) => <CategorySection key={category.id} category={category} restaurant={restaurant} directionsHref={directionsHref} />) : <div className="flex flex-col items-center gap-2 rounded-lg border bg-card px-4 py-10 text-center"><Utensils className="size-7 text-muted-foreground" aria-hidden="true" /><p className="font-medium">Menu coming soon</p><p className="text-sm text-muted-foreground">This restaurant is still setting up its menu.</p></div>}
    </>}
  </section>;
}

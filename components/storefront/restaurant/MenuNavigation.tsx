"use client";

import { useEffect, useMemo, useState } from "react";
import { useDebounce } from "use-debounce";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Search, Utensils } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { StorefrontProductCard } from "@/components/storefront/StorefrontProductCard";
import { DealCard } from "@/components/storefront/deals/DealCard";
import { DealConfigurationDrawer } from "@/components/storefront/deals/DealConfigurationDrawer";
import type { StorefrontMenuNavigationCategory, StorefrontMenuNavigationItem, StorefrontMenuItemRestaurant } from "@/lib/storefront/menu-navigation-types";
import { getCityMenuPage } from "@/server/actions/city-menu";
import { getCityDealsPage } from "@/server/actions/city-deals";
import { CITY_MENU_PAGE_SIZE } from "@/lib/storefront/city-menu-types";
import { CITY_DEALS_PAGE_SIZE, type CityDealSummary, type CityDealsPageResult } from "@/lib/storefront/city-deals-types";
import { RestaurantSectionHeading } from "@/components/storefront/restaurant/RestaurantSectionHeading";
import { TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PersistentTabs } from "@/components/shared/persistent-tabs";

type Props = {
  categories: StorefrontMenuNavigationCategory[];
  initialDeals: CityDealsPageResult;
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
    <div className="flex items-baseline justify-between gap-3"><h3 id={`menu-category-heading-${category.id}`} className="text-xl font-semibold leading-7 tracking-tight">{category.name}</h3><span className="text-xs text-muted-foreground">{category.itemCount}</span></div>
    <MenuProductGrid items={items} restaurant={restaurant} directionsHref={directionsHref} />
    {(category.hasMore || query.hasNextPage) ? <div className="flex justify-center"><Button type="button" variant="outline" size="sm" disabled={query.isFetchingNextPage} onClick={() => { if (query.hasNextPage) void query.fetchNextPage(); else void query.fetchNextPage(); }}>{query.isFetchingNextPage ? "Loading…" : "Load more"}</Button></div> : null}
    {query.isFetchNextPageError ? <Button type="button" variant="link" onClick={() => void query.fetchNextPage()}>Could not load more items. Retry</Button> : null}
  </section>;
}

export function MenuNavigation({ categories, initialDeals, restaurant, themeColor, directionsHref }: Props) {
  const [search, setSearch] = useState("");
  const [dealSearch, setDealSearch] = useState("");
  const [activeCategoryId, setActiveCategoryId] = useState(categories[0]?.id ?? "");
  const [debouncedSearch] = useDebounce(search.trim(), 300);
  const [debouncedDealSearch] = useDebounce(dealSearch.trim(), 300);
  const [selectedDeal, setSelectedDeal] = useState<CityDealSummary | null>(null);
  const searchQuery = useQuery({
    queryKey: ["restaurant-menu-search-v1", restaurant.citySlug, restaurant.restaurantSlug, debouncedSearch],
    queryFn: () => getCityMenuPage({ citySlug: restaurant.citySlug, restaurantSlug: restaurant.restaurantSlug, tags: [], search: debouncedSearch, sort: "recommended", cursor: null, limit: CITY_MENU_PAGE_SIZE }),
    enabled: debouncedSearch.length >= 2,
    staleTime: 30_000,
  });
  const dealQuerySearch = debouncedDealSearch.length >= 2 ? debouncedDealSearch : "";
  const dealQuery = useInfiniteQuery({
    queryKey: ["restaurant-deals-v1", restaurant.citySlug, restaurant.restaurantSlug, dealQuerySearch],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => getCityDealsPage({
      citySlug: restaurant.citySlug,
      restaurantSlug: restaurant.restaurantSlug,
      search: dealQuerySearch,
      types: [],
      smartFilters: {
        product: { spicy: false, sweet: false, vegetarian: false, drinks: false, featured: false, popular: false, isNew: false },
        fulfillment: { delivery: false, pickup: false, dineIn: false },
        availability: { openNow: false },
        location: { nearMe: false },
      },
      cursor: pageParam,
      limit: CITY_DEALS_PAGE_SIZE,
    }),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    initialData: dealQuerySearch ? undefined : { pages: [initialDeals], pageParams: [null] },
    staleTime: 30_000,
  });
  const deals = useMemo(() => {
    const seen = new Set<string>();
    return (dealQuery.data?.pages ?? []).flatMap((page) => page.items).filter((deal) => !seen.has(deal.id) && Boolean(seen.add(deal.id)));
  }, [dealQuery.data]);
  const groupedResults = useMemo(() => {
    const grouped = new Map<string, StorefrontMenuNavigationItem[]>();
    for (const item of searchQuery.data?.items ?? []) {
      grouped.set(item.categoryName, [...(grouped.get(item.categoryName) ?? []), toMenuItem(item)]);
    }
    return [...grouped];
  }, [searchQuery.data]);
  const activeColor = /^#[\da-f]{6}$/i.test(themeColor) ? themeColor : "#FF5733";

  useEffect(() => {
    if (!categories.length || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      const visible = entries
        .filter((entry) => entry.isIntersecting)
        .sort((left, right) => left.boundingClientRect.top - right.boundingClientRect.top)[0];
      if (visible) setActiveCategoryId(visible.target.id.replace("menu-category-", ""));
    }, { rootMargin: "-18% 0px -68% 0px", threshold: 0 });

    categories.forEach((category) => {
      const section = document.getElementById(`menu-category-${category.id}`);
      if (section) observer.observe(section);
    });
    return () => observer.disconnect();
  }, [categories]);

  return <PersistentTabs defaultValue="menu" allowedValues={["menu", "deals"]} className="w-full">
    <TabsList aria-label="Restaurant menu and deals" className="h-11 w-full justify-start gap-6">
      <TabsTrigger value="menu" className="px-1 text-sm font-semibold">Menu</TabsTrigger>
      <TabsTrigger value="deals" className="px-1 text-sm font-semibold">Deals{deals.length ? <span className="ml-1 text-xs text-muted-foreground">{deals.length}{dealQuery.hasNextPage ? "+" : ""}</span> : null}</TabsTrigger>
    </TabsList>
    <TabsContent value="menu" className="mt-4 space-y-3 focus-visible:outline-none">
    <section aria-labelledby="restaurant-menu-heading" className="space-y-3">
    <RestaurantSectionHeading id="restaurant-menu-heading" title="Menu" description="Browse dishes and find something you’ll love." />
    <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search menu" aria-label="Search restaurant menu" className="h-11 pl-9" /></div>
    {debouncedSearch.length >= 2 ? <div aria-live="polite" className="space-y-6">
      {searchQuery.isPending ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="aspect-[16/13] rounded-md" />)}</div> : searchQuery.isError ? <div className="rounded-lg border p-4 text-sm"><p>Search is temporarily unavailable.</p><Button type="button" variant="link" className="h-auto px-0" onClick={() => void searchQuery.refetch()}>Try again</Button></div> : groupedResults.length > 0 ? groupedResults.map(([name, items]) => <section key={name} className="space-y-3"><h3 className="text-xl font-semibold leading-7 tracking-tight">{name}</h3><MenuProductGrid items={items} restaurant={restaurant} directionsHref={directionsHref} /></section>) : <p className="rounded-lg border bg-card p-5 text-sm text-muted-foreground">No items match “{debouncedSearch}”. Try another dish or category.</p>}
      {searchQuery.data?.hasMore ? <p className="text-center text-xs text-muted-foreground">Showing the first {searchQuery.data.items.length} matches. Refine your search to narrow the results.</p> : null}
    </div> : <>
      {categories.length > 0 ? <nav aria-label="Menu categories" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">{categories.map((category) => {
        const isActive = activeCategoryId === category.id;
        return <Badge key={category.id} asChild variant="outline" className="h-10 min-h-10 shrink-0 rounded-full px-4 text-sm font-medium transition-colors">
          <a href={`#menu-category-${category.id}`} aria-current={isActive ? "location" : undefined} onClick={() => setActiveCategoryId(category.id)} style={isActive ? { borderColor: activeColor, backgroundColor: activeColor, color: "#fff" } : { borderColor: `${activeColor}55` }}>{category.name}</a>
        </Badge>;
      })}</nav> : null}
      {categories.length > 0 ? categories.map((category) => <CategorySection key={category.id} category={category} restaurant={restaurant} directionsHref={directionsHref} />) : <div className="flex flex-col items-center gap-2 rounded-lg border bg-card px-4 py-10 text-center"><Utensils className="size-7 text-muted-foreground" aria-hidden="true" /><p className="font-medium">Menu coming soon</p><p className="text-sm text-muted-foreground">This restaurant is still setting up its menu.</p></div>}
    </>}
    </section>
    </TabsContent>
    <TabsContent value="deals" className="mt-4 space-y-3 focus-visible:outline-none">
      <section aria-labelledby="restaurant-deals-heading" className="space-y-3">
        <RestaurantSectionHeading id="restaurant-deals-heading" title="Deals" description={`Current offers from ${restaurant.restaurantName}.`} />
        <label className="relative block"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" /><Input value={dealSearch} onChange={(event) => setDealSearch(event.target.value)} placeholder="Search this restaurant’s deals" aria-label="Search this restaurant’s deals" className="h-11 pl-9" /></label>
        <p role="status" aria-live="polite" className="text-xs text-muted-foreground">{dealSearch.trim().length === 1 ? "Type one more character to search." : dealSearch.trim() !== debouncedDealSearch.trim() || (dealQuery.isPending && !deals.length) ? "Finding deals…" : `${deals.length}${dealQuery.hasNextPage ? "+" : ""} deals`}</p>
        {dealQuery.isError && !deals.length ? <div role="alert" className="rounded-lg border p-5 text-sm"><p>Deals couldn’t be loaded.</p><Button type="button" variant="link" className="h-auto px-0" onClick={() => void dealQuery.refetch()}>Try again</Button></div> : deals.length ? <div className="grid grid-cols-2 items-start gap-3 sm:grid-cols-3 lg:grid-cols-4" aria-busy={dealQuery.isFetching}>{deals.map((deal) => <DealCard key={deal.id} deal={deal} onOpen={setSelectedDeal} />)}</div> : <p className="rounded-lg border border-dashed bg-card px-4 py-8 text-center text-sm text-muted-foreground">{dealQuerySearch ? `No deals found for “${dealQuerySearch}”.` : "There are no active deals at this restaurant right now."}</p>}
        {dealQuery.hasNextPage && !dealQuery.isFetchNextPageError ? <div className="flex justify-center"><Button type="button" variant="outline" className="rounded-full" disabled={dealQuery.isFetchingNextPage} onClick={() => void dealQuery.fetchNextPage()}>{dealQuery.isFetchingNextPage ? "Loading…" : "Load more deals"}</Button></div> : null}
        {dealQuery.isFetchNextPageError ? <div role="alert" className="flex justify-center gap-3 text-sm text-muted-foreground">Couldn’t load more deals.<Button type="button" variant="link" className="h-auto p-0" onClick={() => void dealQuery.fetchNextPage()}>Retry</Button></div> : null}
      </section>
    </TabsContent>
    <DealConfigurationDrawer key={selectedDeal?.id ?? "restaurant-deal-drawer-closed"} citySlug={restaurant.citySlug} dealId={selectedDeal?.id ?? null} restaurantSlug={selectedDeal?.restaurantSlug ?? restaurant.restaurantSlug} restaurantName={selectedDeal?.restaurantName ?? restaurant.restaurantName} onOpenChange={(open) => { if (!open) setSelectedDeal(null); }} />
  </PersistentTabs>;
}

"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useDebounce } from "use-debounce";
import { ArrowRight, BadgePercent, LoaderCircle, Search, Sparkles, Store, Utensils, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { searchCityHome } from "@/server/actions/city-home-search";
import { ItemCustomizationDrawer, type CustomizationProduct } from "@/components/storefront/menu/ItemCustomizationDrawer";
import type { CityHomeProduct } from "@/lib/storefront/city-home-data";
import { trackSearchPerformed } from "@/lib/analytics/client";

function getGreeting(date: Date): string {
  const hour = date.getHours();
  return hour >= 5 && hour < 12 ? "Good morning" : hour >= 12 && hour < 17 ? "Good afternoon" : "Good evening";
}

const subscribeToClock = () => () => {};
const getClientGreeting = () => getGreeting(new Date());
const getServerGreeting = () => "Good morning";

function ResultGroup({ title, children }: { title: string; children: ReactNode }) {
  return <section aria-label={title} className="py-1.5">
    <h3 className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{title}</h3>
    <ul className="space-y-0.5">{children}</ul>
  </section>;
}

export function HomeWelcomeHeader({ citySlug, luckyProducts }: { citySlug: string; luckyProducts: CityHomeProduct[] }) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [focused, setFocused] = useState(false);
  const [luckyProduct, setLuckyProduct] = useState<CustomizationProduct | null>(null);
  const [debouncedSearch] = useDebounce(search.trim(), 300);
  const query = useQuery({
    queryKey: ["city-home-search-v1", citySlug, debouncedSearch],
    queryFn: () => searchCityHome({ citySlug, query: debouncedSearch }),
    enabled: focused && debouncedSearch.length >= 2,
    staleTime: 30_000,
    gcTime: 2 * 60_000,
    retry: 1,
  });
  const lastSearchTracked = useRef("");
  useEffect(() => {
    const normalized = debouncedSearch.trim().toLocaleLowerCase();
    if (!focused || normalized.length < 2 || query.isFetching || !query.data || lastSearchTracked.current === normalized) return;
    lastSearchTracked.current = normalized;
    trackSearchPerformed(citySlug, normalized, query.data.products.length + query.data.restaurants.length + query.data.deals.length);
  }, [citySlug, debouncedSearch, focused, query.data, query.isFetching]);
  const greeting = useSyncExternalStore(subscribeToClock, getClientGreeting, getServerGreeting);
  const results = search.trim() === debouncedSearch ? query.data : undefined;
  const hasResults = Boolean(results && (results.products.length || results.restaurants.length || results.deals.length));
  const hasSectionErrors = Boolean(results && Object.values(results.failed).some(Boolean));
  const searching = search.trim() !== debouncedSearch || query.isFetching;

  const resultLinkClass = "flex min-h-11 items-center gap-2 rounded-md px-3 py-2 text-sm outline-none transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:ring-2 focus-visible:ring-ring";
  const closeSearch = () => setFocused(false);
  const openLuckyItem = () => {
    const candidates = luckyProducts.filter(({ canOrder, item }) => canOrder && item.isAvailable && item.displayPrice !== null);
    if (!candidates.length) return;
    const selected = candidates[Math.floor(Math.random() * candidates.length)];
    if (!selected) return;
    setLuckyProduct({
      id: selected.item.id,
      name: selected.item.name,
      description: selected.item.description ?? "",
      price: selected.item.displayPrice ?? selected.item.basePrice,
      imageUrl: selected.item.imageUrl ?? "",
      ...selected.restaurant,
      categoryName: selected.categoryName,
    });
  };

  return <>
    <section className="mx-auto w-full max-w-7xl px-4 pb-1 pt-4 sm:px-6 sm:pt-6 lg:px-8">
    <div className="w-full">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[1.35rem] font-bold leading-tight tracking-tight text-foreground sm:text-2xl">{greeting}</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">What are you craving today?</p>
        </div>
        <Button type="button" variant="outline" size="sm" disabled={!luckyProducts.some(({ canOrder, item }) => canOrder && item.isAvailable && item.displayPrice !== null)} onClick={openLuckyItem} className="mt-0.5 shrink-0 gap-1.5 rounded-full border-primary/40 px-3 text-primary hover:bg-primary/10 hover:text-primary">
          <Sparkles className="size-4" aria-hidden="true" />
          <span>Feeling lucky</span>
        </Button>
      </div>
      <Popover open={focused} onOpenChange={setFocused}>
        <PopoverAnchor asChild>
          <div className="relative mt-3 max-w-2xl">
            <Search className="pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onFocus={() => setFocused(true)}
              onKeyDown={(event) => {
                if (event.key === "Escape") closeSearch();
                if (event.key === "Enter" && search.trim().length >= 2) {
                  event.preventDefault();
                  closeSearch();
                  router.push(`/${citySlug}/menu?q=${encodeURIComponent(search.trim())}`);
                }
              }}
              placeholder="Search food, restaurants or deals"
              aria-label="Search food, restaurants or deals"
              aria-autocomplete="list"
              aria-expanded={focused && search.trim().length >= 2}
              className="h-12 rounded-xl border-border/70 bg-background pl-11 pr-10 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:ring-primary/30 sm:h-[3.25rem]"
            />
            {search ? <Button type="button" variant="ghost" size="icon" aria-label="Clear search" onClick={() => setSearch("")} className="absolute right-1 top-1/2 size-9 -translate-y-1/2 text-muted-foreground"><X className="size-4" /></Button> : null}
          </div>
        </PopoverAnchor>
        <PopoverContent align="start" sideOffset={6} onOpenAutoFocus={(event) => event.preventDefault()} className="w-[var(--radix-popover-trigger-width)] max-h-[min(70vh,34rem)] overflow-y-auto rounded-xl border bg-popover p-2 shadow-xl">
          {search.trim().length < 2 ? <p className="px-3 py-4 text-sm text-muted-foreground">Enter at least 2 characters to search.</p>
            : searching && !results ? <div className="space-y-2 p-2" aria-busy="true"><div className="h-4 w-20 animate-pulse rounded bg-muted" /><div className="h-10 animate-pulse rounded-md bg-muted" /><div className="h-10 animate-pulse rounded-md bg-muted" /></div>
              : query.isError && !results ? <div role="alert" className="px-3 py-4"><p className="text-sm text-muted-foreground">Search isn’t available right now.</p><Button variant="link" className="h-auto p-0" onClick={() => void query.refetch()}>Try again</Button></div>
                : <>
                  {results?.products.length ? <ResultGroup title="Food">{results.products.map((item) => <li key={item.id}><Link className={resultLinkClass} href={`/${citySlug}/menu?q=${encodeURIComponent(search.trim())}`} onClick={closeSearch}><Utensils className="size-4 shrink-0 text-primary" aria-hidden="true" /><span className="min-w-0 flex-1"><span className="block truncate font-medium">{item.name}</span><span className="block truncate text-xs text-muted-foreground">{item.restaurantName}</span></span><ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" /></Link></li>)}</ResultGroup> : null}
                  {results?.restaurants.length ? <ResultGroup title="Restaurants">{results.restaurants.map((restaurant) => <li key={restaurant.id}><Link className={resultLinkClass} href={`/${restaurant.citySlug}/${restaurant.slug}`} onClick={closeSearch}><Store className="size-4 shrink-0 text-primary" aria-hidden="true" /><span className="min-w-0 flex-1"><span className="block truncate font-medium">{restaurant.name}</span><span className="block truncate text-xs text-muted-foreground">{restaurant.headline || restaurant.location || (restaurant.isOpen ? "Open now" : "Closed")}</span></span><ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" /></Link></li>)}</ResultGroup> : null}
                  {results?.deals.length ? <ResultGroup title="Deals">{results.deals.map((deal) => <li key={deal.id}><Link className={resultLinkClass} href={`/${citySlug}/deals?q=${encodeURIComponent(search.trim())}`} onClick={closeSearch}><BadgePercent className="size-4 shrink-0 text-primary" aria-hidden="true" /><span className="min-w-0 flex-1"><span className="block truncate font-medium">{deal.name}</span><span className="block truncate text-xs text-muted-foreground">{deal.restaurantName} · Rs. {deal.dealPrice.toLocaleString()}</span></span><ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" /></Link></li>)}</ResultGroup> : null}
                  {!hasResults && !hasSectionErrors ? <p role="status" className="px-3 py-4 text-sm text-muted-foreground">No food, restaurants, or deals found.</p> : null}
                  {hasSectionErrors ? <p role="status" className="px-3 py-2 text-xs text-muted-foreground">Some results couldn’t be loaded.</p> : null}
                  {hasResults ? <Link href={`/${citySlug}/menu?q=${encodeURIComponent(search.trim())}`} onClick={closeSearch} className="mt-1 flex min-h-10 items-center justify-center gap-1 border-t px-3 text-sm font-semibold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">See all results <ArrowRight className="size-4" aria-hidden="true" /></Link> : null}
                  {query.isFetching ? <p className="flex items-center justify-center gap-2 border-t px-3 py-2 text-xs text-muted-foreground" aria-live="polite"><LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />Updating results</p> : null}
                </>}
        </PopoverContent>
      </Popover>
    </div>
    </section>
    {luckyProduct ? <ItemCustomizationDrawer product={luckyProduct} open onOpenChange={(open) => { if (!open) setLuckyProduct(null); }} /> : null}
  </>;
}

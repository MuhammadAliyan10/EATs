"use client";

import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useDebounce } from "use-debounce";
import { Search, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { SmartSearchPanel, getSessionMenuCoordinates } from "@/components/storefront/menu/SmartSearchPanel";
import { StorefrontProductCard } from "@/components/storefront/StorefrontProductCard";
import { getCityMenuPage } from "@/server/actions/city-menu";
import type { CityMenuFilters, CityMenuPageResult, CityMenuSmartFilters, CityMenuSmartOptions, CityMenuTag } from "@/lib/storefront/city-menu-types";
import { CITY_MENU_PAGE_SIZE } from "@/lib/storefront/city-menu-types";
import { trackSearchPerformed } from "@/lib/analytics/client";
import { recordAnonymousSearchQuery } from "@/lib/customer/anonymous-profile";

type FilterState = Omit<CityMenuFilters, "cursor" | "limit">;

interface MenuClientProps {
  citySlug: string;
  initialFilters: FilterState & { limit: number; cursor: null };
  initialPage: CityMenuPageResult;
  tags: CityMenuTag[];
  smartOptions: CityMenuSmartOptions;
}

function readUrlState(citySlug: string): FilterState {
  const params = new URLSearchParams(window.location.search);
  const selectedSort = params.get("sort");
  const services = params.getAll("service");
  return {
    citySlug,
    restaurantSlug: params.get("restaurant")?.trim().toLowerCase() || undefined,
    search: params.get("q") ?? "",
    tags: params.getAll("tag").slice(0, 8),
    smartFilters: {
      product: {
        spicy: params.get("spicy") === "1",
        sweet: params.get("sweet") === "1",
        vegetarian: params.get("vegetarian") === "1",
        drinks: params.get("drinks") === "1",
        featured: params.get("featured") === "1",
        popular: params.get("popular") === "1",
        isNew: params.get("new") === "1",
      },
      fulfillment: {
        delivery: services.includes("delivery") || params.get("delivery") === "1",
        pickup: services.includes("pickup") || params.get("pickup") === "1",
        dineIn: services.includes("dine-in") || params.get("dineIn") === "1",
      },
      availability: { openNow: params.get("open") === "1" },
      location: { nearMe: params.get("near") === "1" },
    },
    sort: selectedSort === "top-rated" ? "top-rated" : "recommended",
  };
}

function writeUrlState(filters: FilterState, mode: "push" | "replace") {
  const url = new URL(window.location.href);
  const params = url.searchParams;
  if (filters.restaurantSlug) params.set("restaurant", filters.restaurantSlug);
  else params.delete("restaurant");
  if (filters.search.trim()) params.set("q", filters.search.trim());
  else params.delete("q");
  params.delete("tag");
  for (const tag of filters.tags) params.append("tag", tag);
  if (filters.sort === "recommended") params.delete("sort");
  else params.set("sort", filters.sort);

  const productParams = [
    ["spicy", "spicy"], ["sweet", "sweet"], ["vegetarian", "vegetarian"], ["drinks", "drinks"],
    ["featured", "featured"], ["popular", "popular"], ["isNew", "new"],
  ] as const satisfies readonly (readonly [keyof CityMenuSmartFilters["product"], string])[];
  for (const [key, param] of productParams) {
    if (filters.smartFilters.product[key]) params.set(param, "1");
    else params.delete(param);
  }
  params.delete("service");
  params.delete("delivery");
  params.delete("pickup");
  params.delete("dineIn");
  if (filters.smartFilters.fulfillment.delivery) params.append("service", "delivery");
  if (filters.smartFilters.fulfillment.pickup) params.append("service", "pickup");
  if (filters.smartFilters.fulfillment.dineIn) params.append("service", "dine-in");
  if (filters.smartFilters.availability.openNow) params.set("open", "1");
  else params.delete("open");
  if (filters.smartFilters.location.nearMe) params.set("near", "1");
  else params.delete("near");
  // Exact coordinates are intentionally session-only and never written to the shareable URL.
  params.delete("lat");
  params.delete("lng");

  const next = `${url.pathname}${params.size > 0 ? `?${params.toString()}` : ""}`;
  if (mode === "push") window.history.pushState(null, "", next);
  else window.history.replaceState(null, "", next);
}

function ProductSkeleton() {
  return <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
    <Skeleton className="aspect-[4/3] w-full rounded-none" />
    <div className="space-y-2 p-3"><Skeleton className="h-4 w-4/5" /><Skeleton className="h-3 w-3/5" /><Skeleton className="h-4 w-2/5" /></div>
  </div>;
}

function smartFilterCount(filters: CityMenuSmartFilters, sort: FilterState["sort"]): number {
  return Object.values(filters.product).filter(Boolean).length
    + Object.values(filters.fulfillment).filter(Boolean).length
    + Number(filters.availability.openNow)
    + Number(filters.location.nearMe)
    + Number(sort === "top-rated");
}

export function MenuClient({ citySlug, initialFilters, initialPage, tags, smartOptions }: MenuClientProps) {
  const [filters, setFilters] = useState<FilterState>(() => ({
    citySlug,
    restaurantSlug: initialFilters.restaurantSlug,
    search: initialFilters.search,
    tags: initialFilters.tags,
    smartFilters: initialFilters.smartFilters,
    sort: initialFilters.sort,
  }));
  const [search, setSearch] = useState(initialFilters.search);
  const [debouncedSearch] = useDebounce(search, 300);
  const lastSearchTracked = useRef("");
  const [coordinates, setCoordinates] = useState<{ latitude: number; longitude: number } | null>(null);
  const querySearch = debouncedSearch.trim().length >= 2 ? debouncedSearch.trim() : "";
  const activeSmartFilters: CityMenuSmartFilters = {
    ...filters.smartFilters,
    location: filters.smartFilters.location.nearMe && coordinates
      ? { nearMe: true, ...coordinates }
      : filters.smartFilters.location,
  };
  const activeState: FilterState = { ...filters, search: querySearch, smartFilters: activeSmartFilters };
  const queryKey = [
    "city-menu-v2", citySlug, filters.restaurantSlug ?? "", querySearch, [...filters.tags].sort().join(","), filters.sort,
    activeSmartFilters.product.spicy, activeSmartFilters.product.sweet, activeSmartFilters.product.vegetarian,
    activeSmartFilters.product.drinks, activeSmartFilters.product.featured, activeSmartFilters.product.popular,
    activeSmartFilters.product.isNew, activeSmartFilters.fulfillment.delivery, activeSmartFilters.fulfillment.pickup,
    activeSmartFilters.fulfillment.dineIn, activeSmartFilters.availability.openNow, activeSmartFilters.location.nearMe,
    activeSmartFilters.location.nearMe ? activeSmartFilters.location.latitude ?? null : null,
    activeSmartFilters.location.nearMe ? activeSmartFilters.location.longitude ?? null : null,
  ] as const;
  const initialKeyMatches = querySearch === initialFilters.search
    && filters.restaurantSlug === initialFilters.restaurantSlug
    && filters.tags.slice().sort().join(",") === initialFilters.tags.slice().sort().join(",")
    && filters.sort === initialFilters.sort
    && JSON.stringify(filters.smartFilters) === JSON.stringify(initialFilters.smartFilters);

  const query = useInfiniteQuery({
    queryKey,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => getCityMenuPage({ ...activeState, cursor: pageParam, limit: CITY_MENU_PAGE_SIZE }),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    initialData: initialKeyMatches ? { pages: [initialPage], pageParams: [null] } : undefined,
    staleTime: 30_000,
  });

  useEffect(() => {
    const storedCoordinates = getSessionMenuCoordinates(citySlug);
    if (storedCoordinates) {
      startTransition(() => setCoordinates(storedCoordinates));
    } else if (initialFilters.smartFilters.location.nearMe) {
      startTransition(() => setFilters((current) => ({
        ...current,
        smartFilters: { ...current.smartFilters, location: { nearMe: false } },
      })));
      writeUrlState({
        citySlug,
        restaurantSlug: initialFilters.restaurantSlug,
        search: initialFilters.search,
        tags: initialFilters.tags,
        smartFilters: { ...initialFilters.smartFilters, location: { nearMe: false } },
        sort: initialFilters.sort,
      }, "replace");
    }
  }, [citySlug, initialFilters]);

  useEffect(() => {
    const onPopState = () => {
      const next = readUrlState(citySlug);
      const storedCoordinates = getSessionMenuCoordinates(citySlug);
      setCoordinates(storedCoordinates);
      if (next.smartFilters.location.nearMe && storedCoordinates) next.smartFilters.location = { nearMe: true, ...storedCoordinates };
      else if (next.smartFilters.location.nearMe) next.smartFilters.location = { nearMe: false };
      setFilters(next);
      setSearch(next.search);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [citySlug]);

  useEffect(() => {
    if (search !== debouncedSearch) return;
    writeUrlState({ ...filters, search }, "replace");
  }, [debouncedSearch, filters, search]);

  const items = useMemo(() => {
    const seen = new Set<string>();
    return (query.data?.pages ?? []).flatMap((page) => page.items).filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  }, [query.data]);

  useEffect(() => {
    const normalized = debouncedSearch.trim().toLocaleLowerCase();
    if (normalized.length < 2 || query.isFetching || lastSearchTracked.current === normalized) return;
    lastSearchTracked.current = normalized;
    trackSearchPerformed(citySlug, normalized, items.length);
    recordAnonymousSearchQuery(normalized, citySlug);
  }, [citySlug, debouncedSearch, items.length, query.isFetching]);

  const patchFilters = useCallback((patch: Partial<FilterState>, historyMode: "push" | "replace" = "push") => {
    const next = { ...filters, ...patch };
    writeUrlState({ ...next, search }, historyMode);
    setFilters(next);
  }, [filters, search]);

  const toggleTag = (value: string) => {
    const next = filters.tags.includes(value) ? filters.tags.filter((tag) => tag !== value) : [...filters.tags, value].slice(-8);
    patchFilters({ tags: next });
  };

  const clearAll = () => {
    setSearch("");
    patchFilters({ restaurantSlug: undefined, search: "", tags: [], smartFilters: {
      product: { spicy: false, sweet: false, vegetarian: false, drinks: false, featured: false, popular: false, isNew: false },
      fulfillment: { delivery: false, pickup: false, dineIn: false },
      availability: { openNow: false },
      location: { nearMe: false },
    }, sort: "recommended" });
  };

  const applySmartFilters = (smartFilters: CityMenuSmartFilters, sort = filters.sort) => {
    const location = smartFilters.location.nearMe && (smartFilters.location.latitude !== undefined && smartFilters.location.longitude !== undefined)
      ? smartFilters.location
      : { nearMe: false };
    const nextSmartFilters = { ...smartFilters, location };
    setCoordinates(location.nearMe && location.latitude !== undefined && location.longitude !== undefined
      ? { latitude: location.latitude, longitude: location.longitude }
      : null);
    patchFilters({ smartFilters: nextSmartFilters, sort });
  };

  const isDebouncing = search !== debouncedSearch;
  const activeCount = smartFilterCount(filters.smartFilters, filters.sort);
  const anyFilterActive = Boolean(filters.restaurantSlug) || filters.tags.length > 0 || activeCount > 0;
  const oneCharacterSearch = search.trim().length === 1;
  const showInitialSkeleton = isDebouncing || (query.isPending && items.length === 0);

  return (
    <div className="mx-auto w-full max-w-7xl px-3 pb-28 pt-5 sm:px-5 md:pt-8">
      <div className="mb-4 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">Menu</h1>
          <p className="mt-1 text-sm text-muted-foreground">{filters.restaurantSlug ? `Showing menu items from ${filters.restaurantSlug.replaceAll("-", " ").replace(/\b\w/g, (letter) => letter.toUpperCase())}.` : "Explore food from restaurants in your city."}</p>
        </div>
        <SmartSearchPanel citySlug={citySlug} activeFilters={filters.smartFilters} activeSort={filters.sort} options={smartOptions} activeCount={activeCount} onApply={applySmartFilters} />
      </div>

      <div className="sticky top-14 z-30 -mx-3 border-y border-border/60 bg-background/95 px-3 py-3 backdrop-blur-md sm:top-16 sm:-mx-5 sm:px-5">
        <div className="flex items-center gap-2">
          <label className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search food or restaurants" aria-label="Search food, restaurants, or cuisine" className="h-10 rounded-full border-border/70 bg-muted/50 pl-9 pr-9 text-sm" />
            {search ? <button type="button" aria-label="Clear search" onClick={() => setSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"><X className="size-4" /></button> : null}
          </label>
        </div>

        <div className="mt-3 flex gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Menu categories">
          <button type="button" onClick={() => patchFilters({ tags: [] })} aria-pressed={filters.tags.length === 0} className={`shrink-0 rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${filters.tags.length === 0 ? "border-primary bg-primary text-white" : "border-border bg-background text-foreground hover:bg-muted"}`}>All</button>
          {tags.slice(0, 6).map((tag) => <button key={tag.value} type="button" onClick={() => toggleTag(tag.value)} aria-pressed={filters.tags.includes(tag.value)} className={`shrink-0 rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${filters.tags.includes(tag.value) ? "border-primary bg-primary text-white" : "border-border bg-background text-foreground hover:bg-muted"}`}>{tag.label}</button>)}
        </div>
        {activeCount > 0 ? <div className="mt-2 flex items-center gap-2" aria-live="polite"><Badge variant="secondary" className="rounded-full">Smart Search · {activeCount}</Badge><Button type="button" variant="link" size="sm" className="h-auto px-0 text-primary" onClick={() => applySmartFilters({ product: { spicy: false, sweet: false, vegetarian: false, drinks: false, featured: false, popular: false, isNew: false }, fulfillment: { delivery: false, pickup: false, dineIn: false }, availability: { openNow: false }, location: { nearMe: false } }, "recommended")}>Clear</Button></div> : null}
      </div>

      <div className="flex min-h-9 items-center justify-between gap-3 py-3" aria-live="polite" aria-atomic="true">
        <p className="text-xs text-muted-foreground sm:text-sm">
          {oneCharacterSearch ? "Type one more character to search." : isDebouncing ? "Searching…" : query.isFetching && items.length === 0 ? "Updating items…" : `${items.length}${query.hasNextPage ? "+" : ""} items`}
        </p>
        {(search || anyFilterActive) ? <Button type="button" variant="link" size="sm" className="h-auto px-0 text-primary" onClick={clearAll}>Clear all</Button> : null}
      </div>

      {showInitialSkeleton ? <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4" aria-busy="true" aria-label="Loading menu items">{Array.from({ length: CITY_MENU_PAGE_SIZE }, (_, index) => <ProductSkeleton key={index} />)}</div> : query.isError && items.length === 0 ? (
        <div className="rounded-2xl border border-border px-5 py-10 text-center" role="alert">
          <h2 className="font-semibold">Menu items couldn’t be loaded.</h2>
          <p className="mt-1 text-sm text-muted-foreground">Please check your connection and try again.</p>
          <Button type="button" variant="outline" className="mt-4 rounded-full" onClick={() => void query.refetch()}>Retry</Button>
        </div>
      ) : items.length > 0 ? (
        <div className="grid grid-cols-2 items-start gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4" aria-busy={query.isFetching}>
          {items.map((item) => <StorefrontProductCard key={item.id} item={item} restaurant={{ restaurantId: item.restaurantId, restaurantName: item.restaurantName, restaurantSlug: item.restaurantSlug, citySlug: item.citySlug }} categoryName={item.categoryName} variant="catalog" canOrder={item.canOrder} dineInOnly={item.dineInOnly} />)}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-border px-5 py-12 text-center" role="status">
          <Search className="mx-auto size-8 text-muted-foreground/60" aria-hidden="true" />
          <h2 className="mt-3 text-base font-semibold">{search.trim().length >= 2 ? `No menu items found for “${search.trim()}”.` : activeCount > 0 ? "No items match your preferences." : "No items match these filters."}</h2>
          <p className="mt-1 text-sm text-muted-foreground">Try adjusting Smart Search or clearing your search and filters.</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2"><SmartSearchPanel citySlug={citySlug} activeFilters={filters.smartFilters} activeSort={filters.sort} options={smartOptions} activeCount={activeCount} onApply={applySmartFilters} /><Button type="button" variant="outline" className="rounded-full" onClick={clearAll}>Clear search and filters</Button></div>
        </div>
      )}

      {query.isFetchNextPageError ? <div className="mt-5 flex flex-wrap items-center justify-center gap-3 text-sm" role="alert"><span className="text-muted-foreground">Couldn’t load more items.</span><Button type="button" variant="outline" className="rounded-full" onClick={() => void query.fetchNextPage()}>Retry</Button></div> : null}
      {query.hasNextPage && !query.isFetchNextPageError ? <div className="mt-7 flex justify-center">
        <Button type="button" variant="outline" className="min-w-40 rounded-full" onClick={() => void query.fetchNextPage()} disabled={query.isFetchingNextPage}>
          {query.isFetchingNextPage ? "Loading…" : "Load more"}
        </Button>
      </div> : null}
    </div>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useDebounce } from "use-debounce";
import { BadgePercent, Search, Sparkles, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { SmartSearchPanel, getSessionMenuCoordinates } from "@/components/storefront/menu/SmartSearchPanel";
import { DealConfigurationDrawer } from "@/components/storefront/deals/DealConfigurationDrawer";
import { DealCard } from "@/components/storefront/deals/DealCard";
import { getCityDealsPage } from "@/server/actions/city-deals";
import { CITY_DEALS_PAGE_SIZE, type CityDealSummary, type CityDealsPageResult, type CityDealsSmartOptions } from "@/lib/storefront/city-deals-types";
import type { CityMenuSmartFilters } from "@/lib/storefront/city-menu-types";

type DealType = "combo" | "event";
interface DealFilters { search: string; types: DealType[]; smartFilters: CityMenuSmartFilters }

const defaultSmartFilters = (): CityMenuSmartFilters => ({
  product: { spicy: false, sweet: false, vegetarian: false, drinks: false, featured: false, popular: false, isNew: false },
  fulfillment: { delivery: false, pickup: false, dineIn: false }, availability: { openNow: false }, location: { nearMe: false },
});

function readUrlState(): DealFilters {
  const params = new URLSearchParams(window.location.search);
  return {
    search: params.get("q") ?? "", types: params.getAll("type").filter((type): type is DealType => type === "combo" || type === "event"),
    smartFilters: {
      product: { spicy: params.get("spicy") === "1", sweet: params.get("sweet") === "1", vegetarian: params.get("vegetarian") === "1", drinks: params.get("drinks") === "1", featured: params.get("featured") === "1", popular: params.get("popular") === "1", isNew: params.get("new") === "1" },
      fulfillment: { delivery: params.getAll("service").includes("delivery"), pickup: params.getAll("service").includes("pickup"), dineIn: params.getAll("service").includes("dine-in") },
      availability: { openNow: params.get("open") === "1" }, location: { nearMe: params.get("near") === "1" },
    },
  };
}

function writeUrlState(filters: DealFilters) {
  const url = new URL(window.location.href);
  const params = url.searchParams;
  if (filters.search.trim()) params.set("q", filters.search.trim()); else params.delete("q");
  params.delete("type"); filters.types.forEach((type) => params.append("type", type));
  const productParams = [["spicy", "spicy"], ["sweet", "sweet"], ["vegetarian", "vegetarian"], ["drinks", "drinks"], ["featured", "featured"], ["popular", "popular"], ["isNew", "new"]] as const satisfies readonly (readonly [keyof CityMenuSmartFilters["product"], string])[];
  productParams.forEach(([key, name]) => filters.smartFilters.product[key] ? params.set(name, "1") : params.delete(name));
  params.delete("service");
  if (filters.smartFilters.fulfillment.delivery) params.append("service", "delivery");
  if (filters.smartFilters.fulfillment.pickup) params.append("service", "pickup");
  if (filters.smartFilters.fulfillment.dineIn) params.append("service", "dine-in");
  if (filters.smartFilters.availability.openNow) params.set("open", "1"); else params.delete("open");
  if (filters.smartFilters.location.nearMe) params.set("near", "1"); else params.delete("near");
  params.delete("lat"); params.delete("lng");
  window.history.replaceState(null, "", `${url.pathname}${params.size ? `?${params.toString()}` : ""}`);
}

function countActive(filters: CityMenuSmartFilters): number {
  return Object.values(filters.product).filter(Boolean).length + Object.values(filters.fulfillment).filter(Boolean).length + Number(filters.availability.openNow) + Number(filters.location.nearMe);
}

function DealSkeleton() { return <div className="overflow-hidden rounded-xl border"><Skeleton className="aspect-[16/10] rounded-none" /><div className="space-y-2 p-3"><Skeleton className="h-4 w-4/5" /><Skeleton className="h-3 w-2/3" /><Skeleton className="h-4 w-1/2" /></div></div>; }

export function DealsClient({ citySlug, initialFilters, initialPage, smartOptions }: { citySlug: string; initialFilters: DealFilters; initialPage: CityDealsPageResult; smartOptions: CityDealsSmartOptions }) {
  const [filters, setFilters] = useState<DealFilters>(initialFilters);
  const [search, setSearch] = useState(initialFilters.search);
  const [debouncedSearch] = useDebounce(search, 300);
  const [coordinates, setCoordinates] = useState<{ latitude: number; longitude: number } | null>(() => typeof window === "undefined" ? null : getSessionMenuCoordinates(citySlug));
  const [selectedDeal, setSelectedDeal] = useState<CityDealSummary | null>(null);
  const querySearch = debouncedSearch.trim().length >= 2 ? debouncedSearch.trim() : "";
  const smartFilters = filters.smartFilters.location.nearMe && coordinates ? { ...filters.smartFilters, location: { nearMe: true, ...coordinates } } : filters.smartFilters;
  const queryKey = ["city-deals-v1", citySlug, querySearch, [...filters.types].sort().join(","), JSON.stringify(smartFilters)] as const;
  const initialMatches = querySearch === initialFilters.search && JSON.stringify(filters) === JSON.stringify(initialFilters);
  const query = useInfiniteQuery({
    queryKey, initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => getCityDealsPage({ citySlug, search: querySearch, types: filters.types, smartFilters, cursor: pageParam, limit: CITY_DEALS_PAGE_SIZE }),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    initialData: initialMatches ? { pages: [initialPage], pageParams: [null] } : undefined,
    staleTime: 30_000,
  });
  useEffect(() => { if (search === debouncedSearch) writeUrlState({ ...filters, search }); }, [debouncedSearch, filters, search]);
  useEffect(() => {
    const onPopState = () => { const next = readUrlState(); setFilters(next); setSearch(next.search); };
    window.addEventListener("popstate", onPopState); return () => window.removeEventListener("popstate", onPopState);
  }, []);
  const deals = useMemo(() => { const seen = new Set<string>(); return (query.data?.pages ?? []).flatMap((page) => page.items).filter((deal) => !seen.has(deal.id) && Boolean(seen.add(deal.id))); }, [query.data]);
  const patchFilters = useCallback((patch: Partial<DealFilters>) => setFilters((current) => ({ ...current, ...patch })), []);
  const applySmart = (next: CityMenuSmartFilters) => {
    const stored = next.location.nearMe ? getSessionMenuCoordinates(citySlug) : null;
    setCoordinates(stored);
    setFilters((current) => ({ ...current, smartFilters: next }));
  };
  const toggleType = (type: DealType) => patchFilters({ types: filters.types.includes(type) ? filters.types.filter((value) => value !== type) : [...filters.types, type] });
  const clearAll = () => { setSearch(""); setFilters({ search: "", types: [], smartFilters: defaultSmartFilters() }); setCoordinates(null); };
  const isLoading = (search !== debouncedSearch) || (query.isPending && deals.length === 0);
  const activeCount = countActive(filters.smartFilters);
  const filtered = filters.types.length > 0 || activeCount > 0;

  return <div className="mx-auto w-full max-w-7xl px-3 pb-28 pt-5 sm:px-5 md:pt-8">
    <div className="mb-4 flex items-center justify-between gap-3"><div className="min-w-0 flex-1"><h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Deals</h1><p className="mt-1 truncate text-sm text-muted-foreground">Offers from restaurants near you.</p></div><SmartSearchPanel citySlug={citySlug} activeFilters={filters.smartFilters} activeSort="recommended" options={smartOptions} showSort={false} activeCount={activeCount} onApply={applySmart} /></div>
    <div className="sticky top-14 z-30 -mx-3 border-y border-border/60 bg-background/95 px-3 py-3 backdrop-blur-md sm:top-16 sm:-mx-5 sm:px-5">
      <div className="flex items-center gap-2"><label className="relative min-w-0 flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" /><Input aria-label="Search deals" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search deals or restaurants" className="h-10 rounded-full bg-muted/50 pl-9 pr-9" />{search ? <button type="button" aria-label="Clear search" onClick={() => setSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"><X className="size-4" /></button> : null}</label></div>
      <div className="mt-3 flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Deal types"><button type="button" aria-pressed={!filters.types.length} onClick={() => patchFilters({ types: [] })} className={`shrink-0 rounded-full border px-4 py-2 text-xs font-semibold ${!filters.types.length ? "border-primary bg-primary text-white" : "border-border bg-background"}`}>All deals</button>{([{ value: "combo", label: "Combo deals" }, { value: "event", label: "Special offers" }] as const).map((type) => <button key={type.value} type="button" aria-pressed={filters.types.includes(type.value)} onClick={() => toggleType(type.value)} className={`shrink-0 rounded-full border px-4 py-2 text-xs font-semibold ${filters.types.includes(type.value) ? "border-primary bg-primary text-white" : "border-border bg-background"}`}>{type.label}</button>)}</div>
      {activeCount ? <div className="mt-2 flex items-center gap-2"><Badge variant="secondary" className="rounded-full"><Sparkles className="mr-1 size-3" />Smart Search · {activeCount}</Badge><Button variant="link" size="sm" className="h-auto px-0" onClick={() => applySmart(defaultSmartFilters())}>Clear</Button></div> : null}
    </div>
    <div className="flex min-h-10 items-center justify-between gap-2 py-3" aria-live="polite"><p className="text-xs text-muted-foreground">{search.trim().length === 1 ? "Type one more character to search." : isLoading ? "Finding deals…" : `${deals.length}${query.hasNextPage ? "+" : ""} deals`}</p>{search || filtered ? <Button variant="link" size="sm" className="h-auto px-0" onClick={clearAll}>Clear all</Button> : null}</div>
    {isLoading ? <div className="grid grid-cols-2 items-start gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4" aria-busy="true">{Array.from({ length: CITY_DEALS_PAGE_SIZE }, (_, index) => <DealSkeleton key={index} />)}</div> : query.isError && !deals.length ? <div className="rounded-xl border p-8 text-center" role="alert"><h2 className="font-semibold">Deals couldn’t be loaded.</h2><Button className="mt-3 rounded-full" variant="outline" onClick={() => void query.refetch()}>Try again</Button></div> : deals.length ? <div className="grid grid-cols-2 items-start gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4" aria-busy={query.isFetching}>{deals.map((deal) => <DealCard key={deal.id} deal={deal} onOpen={setSelectedDeal} />)}</div> : <div className="rounded-xl border border-dashed px-5 py-12 text-center" role="status"><BadgePercent className="mx-auto size-8 text-primary" aria-hidden="true" /><h2 className="mt-3 font-semibold">{search.trim().length >= 2 ? `No deals found for “${search.trim()}”.` : activeCount ? "No deals match your preferences." : "No deals available right now."}</h2><p className="mt-1 text-sm text-muted-foreground">Try another search or clear your filters.</p>{(search || filtered) ? <Button variant="outline" className="mt-4 rounded-full" onClick={clearAll}>Clear search and filters</Button> : null}</div>}
    {query.isFetchNextPageError ? <div className="mt-5 flex justify-center gap-3" role="alert"><span className="text-sm text-muted-foreground">Couldn’t load more deals.</span><Button variant="outline" className="rounded-full" onClick={() => void query.fetchNextPage()}>Retry</Button></div> : null}
    {query.hasNextPage && !query.isFetchNextPageError ? <div className="mt-7 flex justify-center"><Button variant="outline" className="min-w-40 rounded-full" disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>{query.isFetchingNextPage ? "Loading…" : "Load more deals"}</Button></div> : null}
    <DealConfigurationDrawer key={selectedDeal?.id ?? "closed"} citySlug={citySlug} dealId={selectedDeal?.id ?? null} restaurantSlug={selectedDeal?.restaurantSlug ?? null} restaurantName={selectedDeal?.restaurantName ?? null} onOpenChange={(open) => { if (!open) setSelectedDeal(null); }} />
  </div>;
}

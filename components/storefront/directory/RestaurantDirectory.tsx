"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Bike, Clock3, MapPin, Search, SlidersHorizontal, Star, Store, Utensils } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { RestaurantDirectoryFilters, RestaurantDirectoryPage } from "@/lib/storefront/restaurant-directory";

function pageHref(citySlug: string, page: number, search: string, filters: RestaurantDirectoryFilters): string {
  const params = new URLSearchParams();
  if (page > 1) params.set("page", String(page));
  if (search) params.set("search", search);
  if (filters.delivery) params.set("delivery", "true");
  if (filters.pickup) params.set("pickup", "true");
  const query = params.toString();
  return `/${citySlug}/restaurants${query ? `?${query}` : ""}`;
}

function DirectoryCard({ restaurant }: { restaurant: RestaurantDirectoryPage["restaurants"][number] }) {
  const stateLabel = restaurant.isPaused ? "Paused" : restaurant.isOpen ? "Open" : "Closed";
  const statusClass = restaurant.isPaused
    ? "border-amber-200 bg-amber-50 text-amber-800"
    : restaurant.isOpen
      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
      : "border-red-200 bg-red-50 text-red-800";
  return (
    <Link
      href={`/${restaurant.citySlug}/${restaurant.slug}`}
      className="group flex min-w-0 items-center gap-4 rounded-2xl border border-border bg-card p-4 transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:gap-5 sm:p-5"
    >
      <div className="relative flex size-[76px] shrink-0 items-center justify-center overflow-hidden rounded-full border bg-muted sm:size-20">
        {restaurant.logoUrl ? <Image src={restaurant.logoUrl} alt={`${restaurant.name} logo`} fill sizes="80px" className="object-contain p-1.5" /> : <Utensils className="size-8 text-muted-foreground" aria-hidden="true" />}
      </div>
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <h2 className="min-w-0 flex-1 truncate text-base font-bold tracking-tight text-foreground sm:text-lg">{restaurant.name}</h2>
          <Badge variant="outline" className={`h-6 rounded-full px-2.5 text-xs font-semibold ${statusClass}`}>{stateLabel}</Badge>
        </div>
        {restaurant.phoneNumber ? <p className="truncate text-sm text-muted-foreground">{restaurant.phoneNumber}</p> : null}
        {restaurant.location ? <p className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground"><MapPin className="size-4 shrink-0" aria-hidden="true" /><span className="truncate">{restaurant.location}</span></p> : null}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-xs text-muted-foreground">
          {restaurant.rating !== null && restaurant.reviewCount > 0 ? <span className="inline-flex items-center gap-1 font-semibold text-foreground" aria-label={`${restaurant.rating.toFixed(1)} stars, ${restaurant.reviewCount} reviews`}><Star className="size-3.5 fill-amber-400 text-amber-500" aria-hidden="true" />{restaurant.rating.toFixed(1)} <span className="font-normal text-muted-foreground">({restaurant.reviewCount})</span></span> : null}
          {restaurant.deliveryEnabled ? <span className="inline-flex items-center gap-1"><Bike className="size-3.5" aria-hidden="true" />Delivery</span> : null}
          {restaurant.pickupEnabled ? <span className="inline-flex items-center gap-1"><Clock3 className="size-3.5" aria-hidden="true" />Pickup</span> : null}
          {restaurant.keywords.slice(0, 2).map((keyword) => <span key={keyword} className="hidden sm:inline">{keyword.split("-").map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`).join(" · ")}</span>)}
        </div>
      </div>
      <Store className="size-5 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" aria-hidden="true" />
    </Link>
  );
}

function DebouncedRestaurantSearch({ citySlug, initialSearch }: { citySlug: string; initialSearch: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [value, setValue] = useState(initialSearch);
  const [isPending, startTransition] = useTransition();
  const currentQuery = searchParams.toString();

  useEffect(() => {
    const normalized = value.trim().slice(0, 80);
    if (normalized === initialSearch) return;
    const timeout = window.setTimeout(() => {
      const params = new URLSearchParams(currentQuery);
      params.delete("page");
      if (normalized) params.set("search", normalized);
      else params.delete("search");
      const query = params.toString();
      startTransition(() => router.replace(`${pathname || `/${citySlug}/restaurants`}${query ? `?${query}` : ""}`, { scroll: false }));
    }, 350);
    return () => window.clearTimeout(timeout);
  }, [citySlug, currentQuery, initialSearch, pathname, router, value]);

  return <div className="relative min-w-0" aria-busy={isPending}>
    <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
    <Input value={value} onChange={(event) => setValue(event.currentTarget.value)} maxLength={80} placeholder="Search restaurants or food" aria-label="Search restaurants or food" autoComplete="off" className="h-11 rounded-xl bg-background pl-9" />
  </div>;
}

export function RestaurantDirectory({
  citySlug,
  cityName,
  data,
  filters,
}: {
  citySlug: string;
  cityName: string;
  data: RestaurantDirectoryPage;
  filters: RestaurantDirectoryFilters;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const start = data.total === 0 ? 0 : (data.page - 1) * data.pageSize + 1;
  const end = Math.min(data.page * data.pageSize, data.total);
  const activeFilterCount = Number(filters.delivery) + Number(filters.pickup);
  const currentQuery = useMemo(() => searchParams.toString(), [searchParams]);

  function setFilter(key: keyof RestaurantDirectoryFilters, checked: boolean) {
    const params = new URLSearchParams(currentQuery);
    params.delete("page");
    if (checked) params.set(key, "true");
    else params.delete(key);
    const query = params.toString();
    startTransition(() => router.replace(`${pathname}${query ? `?${query}` : ""}`, { scroll: false }));
  }

  function clearFilters() {
    const params = new URLSearchParams(currentQuery);
    params.delete("delivery");
    params.delete("pickup");
    params.delete("page");
    const query = params.toString();
    startTransition(() => router.replace(`${pathname}${query ? `?${query}` : ""}`, { scroll: false }));
  }

  return (
    <div className="min-h-[calc(100svh-3.5rem)] bg-muted/20 pb-[calc(5.5rem+env(safe-area-inset-bottom))] text-foreground lg:pb-12">
      <header className="border-b bg-background">
        <div className="mx-auto w-full max-w-7xl px-4 py-5 sm:px-6 sm:py-7 lg:px-8">
          <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Restaurants in {cityName}</h1>
          <p className="mt-1 text-sm text-muted-foreground">Find a great place to order from in {cityName}.</p>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl px-4 py-5 sm:px-6 sm:py-7 lg:px-8">
        <div className="mb-5 grid grid-cols-[minmax(0,7fr)_minmax(7rem,3fr)] gap-3">
          <DebouncedRestaurantSearch key={data.search} citySlug={citySlug} initialSearch={data.search} />
          <Popover>
            <PopoverTrigger asChild><Button type="button" variant="outline" className="h-11 min-w-0 justify-center gap-2 rounded-xl bg-background px-3 sm:justify-between sm:px-4"><SlidersHorizontal className="size-4 shrink-0" aria-hidden="true" /><span>Filters</span>{activeFilterCount ? <Badge className="h-5 min-w-5 rounded-full px-1.5 text-[11px]">{activeFilterCount}</Badge> : null}</Button></PopoverTrigger>
            <PopoverContent align="end" className="w-64 rounded-xl p-4">
              <h2 className="mb-3 text-sm font-semibold">Restaurant filters</h2>
              <div className="space-y-3">
                <label className="flex cursor-pointer items-center gap-3 text-sm"><Checkbox checked={filters.delivery} onCheckedChange={(checked) => setFilter("delivery", checked === true)} />Offers delivery</label>
                <label className="flex cursor-pointer items-center gap-3 text-sm"><Checkbox checked={filters.pickup} onCheckedChange={(checked) => setFilter("pickup", checked === true)} />Offers pickup</label>
              </div>
              {activeFilterCount ? <Button type="button" variant="ghost" size="sm" onClick={clearFilters} className="mt-3 h-8 px-0 text-primary">Clear filters</Button> : null}
            </PopoverContent>
          </Popover>
        </div>

        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground" aria-live="polite">Showing {start}–{end} of {data.total} restaurants{isPending ? " · Updating…" : ""}</p>
          {data.search ? <Link href={pageHref(citySlug, 1, "", filters)} className="text-sm font-semibold text-primary hover:underline">Clear search</Link> : null}
        </div>

        {data.restaurants.length ? <div className="space-y-3" aria-busy={isPending}>
          {data.restaurants.map((restaurant) => <DirectoryCard key={restaurant.id} restaurant={restaurant} />)}
        </div> : <section className="flex min-h-64 flex-col items-center justify-center rounded-2xl border border-dashed bg-background px-6 text-center">
          <span className="mb-4 flex size-14 items-center justify-center rounded-full bg-primary/10 text-primary"><Store className="size-7" aria-hidden="true" /></span>
          <h2 className="text-lg font-bold">{data.search || activeFilterCount ? "No matching restaurants" : "No restaurants here yet"}</h2>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">{data.search ? "Try a different restaurant name, location, or food keyword." : activeFilterCount ? "Try changing or clearing your filters." : "There are no active restaurants listed in this city right now."}</p>
        </section>}

        {data.pageCount > 1 ? <nav className="mt-6 flex items-center justify-center gap-3" aria-label="Restaurant pages">
          <Button asChild variant="outline" disabled={data.page <= 1}>{data.page <= 1 ? <span>Previous</span> : <Link href={pageHref(citySlug, data.page - 1, data.search, filters)}>Previous</Link>}</Button>
          <span className="min-w-24 text-center text-sm text-muted-foreground">Page {data.page} of {data.pageCount}</span>
          <Button asChild variant="outline" disabled={data.page >= data.pageCount}>{data.page >= data.pageCount ? <span>Next</span> : <Link href={pageHref(citySlug, data.page + 1, data.search, filters)}>Next</Link>}</Button>
        </nav> : null}
      </main>
    </div>
  );
}

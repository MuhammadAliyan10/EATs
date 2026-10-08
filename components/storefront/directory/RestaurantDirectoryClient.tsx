"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bike, Clock3, MapPin, Navigation, Search, Star, Store, Utensils, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import type { PublicRestaurantListing, RestaurantDirectoryPage, RestaurantDiscoveryInput } from "@/lib/storefront/restaurant-directory";
import { loadRestaurantDirectory } from "@/server/actions/storefront-directory";
import { PageHeader } from "@/components/shared/page-header";
import { useAnalyticsImpression } from "@/components/storefront/analytics/useAnalyticsImpression";
import { CustomerFavoriteButton } from "@/components/features/customer-auth/customer-favorite-button";
import { recordAnonymousEntityView } from "@/lib/customer/anonymous-profile";
import { trackSearchPerformed } from "@/lib/analytics/client";
import { recordAnonymousSearchQuery } from "@/lib/customer/anonymous-profile";

type Filters = { openNow: boolean; nearMe: boolean; delivery: boolean; pickup: boolean; dineIn: boolean };
type Sort = RestaurantDiscoveryInput["sort"];
type Coordinates = { latitude: number; longitude: number };
const LOCATION_KEY = "restaurant-directory-location";

function makeHref(citySlug: string, search: string, filters: Filters, sort: Sort) {
  const params = new URLSearchParams();
  if (search.trim()) params.set("search", search.trim());
  if (filters.openNow) params.set("open", "true");
  if (filters.nearMe) params.set("near", "true");
  if (filters.delivery) params.set("delivery", "true");
  if (filters.pickup) params.set("pickup", "true");
  if (filters.dineIn) params.set("dineIn", "true");
  if (sort !== "recommended") params.set("sort", sort);
  const query = params.toString();
  return `/${citySlug}/restaurants${query ? `?${query}` : ""}`;
}

function getStoredCoordinates(citySlug: string): Coordinates | null {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(`${LOCATION_KEY}:${citySlug}`) ?? "null");
    if (typeof value !== "object" || value === null || !("latitude" in value) || !("longitude" in value)) return null;
    const { latitude, longitude } = value;
    return typeof latitude === "number" && typeof longitude === "number" && Number.isFinite(latitude) && Number.isFinite(longitude)
      && latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180 ? { latitude, longitude } : null;
  } catch { return null; }
}

function RestaurantCard({ restaurant }: { restaurant: PublicRestaurantListing }) {
  const impressionRef = useAnalyticsImpression<HTMLElement>({ type: "restaurant_impression", citySlug: restaurant.citySlug, restaurantId: restaurant.id });
  const status = restaurant.isPaused ? "Paused" : restaurant.isOpen ? "Open" : "Closed";
  const statusStyle = restaurant.isPaused ? "border-amber-200 bg-amber-50 text-amber-900" : restaurant.isOpen ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-red-200 bg-red-50 text-red-900";
  const location = [restaurant.distanceKm === null ? null : `${restaurant.distanceKm.toFixed(1)} km`, restaurant.location].filter(Boolean).join(" · ");
  const mapUrl = `https://www.google.com/maps/search/?api=1&query=${restaurant.latitude},${restaurant.longitude}`;
  return <article ref={impressionRef} className="group relative overflow-hidden rounded-2xl border bg-card transition-colors hover:border-primary/50">
    <CustomerFavoriteButton kind="restaurant" id={restaurant.id} label={restaurant.name} />
    <Link href={`/${restaurant.citySlug}/${restaurant.slug}`} onClick={() => recordAnonymousEntityView("restaurant", restaurant.id)} aria-label={`View ${restaurant.name}`} className="relative block aspect-[16/8] w-full overflow-hidden bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:aspect-[16/7]">
      {restaurant.bannerUrl ? <Image src={restaurant.bannerUrl} alt={`${restaurant.name} restaurant`} fill sizes="(max-width: 767px) 100vw, (max-width: 1279px) 50vw, 33vw" className="object-cover transition-transform duration-300 group-hover:scale-[1.02]" /> : <div className="absolute inset-0 flex items-center justify-center text-muted-foreground"><Utensils className="size-9" aria-hidden="true" /></div>}
      <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-7 bg-gradient-to-t from-black/25 via-black/10 to-transparent" />
      <Badge variant="outline" className={`absolute left-3 top-3 rounded-full font-semibold ${statusStyle}`}>{status}</Badge>
      {restaurant.logoUrl ? <span className="absolute bottom-3 left-3 size-12 overflow-hidden rounded-full border-2 border-background bg-background shadow-sm"><Image src={restaurant.logoUrl} alt="" fill sizes="48px" className="object-contain p-1" /></span> : null}
    </Link>
    <div className="p-4 sm:p-5">
      <div className="space-y-0.5">
        <div className="flex items-start justify-between gap-3"><h2 className="min-w-0 break-words text-lg font-bold leading-snug tracking-tight sm:text-xl"><Link href={`/${restaurant.citySlug}/${restaurant.slug}`} className="rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">{restaurant.name}</Link></h2>{restaurant.rating !== null && restaurant.reviewCount > 0 ? <span className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold" aria-label={`${restaurant.rating.toFixed(1)} out of 5 from ${restaurant.reviewCount} reviews`}><Star className="size-4 fill-amber-400 text-amber-500" aria-hidden="true" />{restaurant.rating.toFixed(1)} <span className="font-normal text-muted-foreground">({restaurant.reviewCount})</span></span> : null}</div>
        {restaurant.headline ? <p className="line-clamp-1 text-sm leading-5 text-muted-foreground">{restaurant.headline}</p> : null}
      </div>
      <a href={mapUrl} target="_blank" rel="noopener noreferrer" aria-label={`Open ${restaurant.name} location in Google Maps`} className="mt-3 flex items-start gap-1.5 text-sm text-muted-foreground underline-offset-4 hover:text-primary hover:underline"><MapPin className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" /><span className="line-clamp-2">{location || "View on map"}</span></a>
      <div className="mt-3 flex flex-wrap gap-1.5 border-t pt-3">
        {restaurant.digitalMenuOnly ? <Badge variant="secondary" className="rounded-full bg-slate-100 text-slate-700">Digital menu</Badge> : <>
          {restaurant.deliveryEnabled ? <Badge variant="secondary" className="rounded-full bg-emerald-100 text-emerald-800"><Bike />Delivery</Badge> : null}
          {restaurant.pickupEnabled ? <Badge variant="secondary" className="rounded-full bg-sky-100 text-sky-800"><Clock3 />Pickup</Badge> : null}
          {restaurant.dineInEnabled ? <Badge variant="secondary" className="rounded-full bg-violet-100 text-violet-800"><Utensils />Dine-in</Badge> : null}
        </>}
      </div>
    </div>
  </article>;
}

function LoadingGrid() { return <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3" aria-label="Loading restaurants">{Array.from({ length: 6 }, (_, i) => <div key={i} className="overflow-hidden rounded-2xl border"><Skeleton className="aspect-[16/8] w-full rounded-none" /><div className="space-y-3 p-4"><Skeleton className="h-6 w-3/4" /><Skeleton className="h-4 w-2/3" /><Skeleton className="h-4 w-full" /></div></div>)}</div>; }

export function RestaurantDirectoryClient({ citySlug, cityName, initialData, initialFilters, initialSearch, initialSort }: {
  citySlug: string; cityName: string; initialData: RestaurantDirectoryPage; initialFilters: Filters; initialSearch: string; initialSort: Sort;
}) {
  const [data, setData] = useState(initialData);
  const [search, setSearch] = useState(initialSearch);
  const [filters, setFilters] = useState(initialFilters);
  const [sort, setSort] = useState<Sort>(initialSort);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [locationMessage, setLocationMessage] = useState<string | null>(null);
  const coordinatesRef = useRef<Coordinates | null>(null);
  const requestRef = useRef(0);
  const requestResultsRef = useRef<(cursor: number, append?: boolean, overrides?: { filters?: Filters; sort?: Sort; keywords?: string[]; search?: string; coords?: Coordinates | null }) => Promise<void>>(async () => {});
  const initialQueryRef = useRef(true);
  const lastSearchTracked = useRef("");
  const filterCount = Number(filters.openNow) + Number(filters.nearMe) + Number(filters.delivery) + Number(filters.pickup) + Number(filters.dineIn);

  const requestResults = useCallback(async (cursor: number, append = false, overrides?: { filters?: Filters; sort?: Sort; search?: string; coords?: Coordinates | null }) => {
    const requestId = ++requestRef.current;
    setLoading(true); setError(null);
    const appliedFilters = overrides?.filters ?? filters;
    const coords = overrides && "coords" in overrides ? overrides.coords : coordinatesRef.current;
    const result = await loadRestaurantDirectory({
      citySlug, search: overrides?.search ?? search,
      openNow: appliedFilters.openNow, delivery: appliedFilters.delivery, pickup: appliedFilters.pickup, dineIn: appliedFilters.dineIn,
      sort: overrides?.sort ?? sort, cursor,
      ...(appliedFilters.nearMe && coords ? coords : {}),
    });
    if (requestId !== requestRef.current) return;
    setLoading(false);
    if (!result.success) { setError(result.error); return; }
    setData((current) => {
      const restaurants = append ? [...current.restaurants] : [];
      const seen = new Set(restaurants.map((restaurant) => restaurant.id));
      for (const restaurant of result.data.restaurants) if (!seen.has(restaurant.id)) restaurants.push(restaurant);
      return { ...result.data, restaurants };
    });
  }, [citySlug, filters, search, sort]);

  useEffect(() => { requestResultsRef.current = requestResults; }, [requestResults]);

  useEffect(() => {
    if (initialQueryRef.current) { initialQueryRef.current = false; return; }
    const timer = window.setTimeout(() => void requestResults(0), 300);
    return () => window.clearTimeout(timer);
  }, [filters, requestResults, search, sort]);

  useEffect(() => {
    window.history.replaceState(null, "", makeHref(citySlug, search, filters, sort));
  }, [citySlug, filters, search, sort]);

  useEffect(() => {
    const normalized = search.trim().toLocaleLowerCase();
    if (loading || normalized.length < 2 || lastSearchTracked.current === normalized) return;
    lastSearchTracked.current = normalized;
    trackSearchPerformed(citySlug, normalized, data.restaurants.length);
    recordAnonymousSearchQuery(normalized, citySlug);
  }, [citySlug, data.restaurants.length, loading, search]);

  useEffect(() => {
    if (!initialFilters.nearMe) return;
    const saved = getStoredCoordinates(citySlug);
    if (!saved) {
      const timer = window.setTimeout(() => setLocationMessage("Tap Near me to share your location and sort by distance."), 0);
      return () => window.clearTimeout(timer);
    }
    coordinatesRef.current = saved;
    const timer = window.setTimeout(() => {
      setLocationMessage(null);
      void requestResultsRef.current(0, false, { coords: saved });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [citySlug, initialFilters.nearMe]);

  function commitFilters(next: Filters, nextSort = sort) {
    setFilters(next); setSort(nextSort);
  }

  function toggleNearMe() {
    if (filters.nearMe && coordinatesRef.current) {
      setLocationMessage(null);
      commitFilters({ ...filters, nearMe: false }, sort === "nearest" ? "recommended" : sort);
      return;
    }
    const saved = coordinatesRef.current ?? getStoredCoordinates(citySlug);
    if (saved) {
      coordinatesRef.current = saved; setLocationMessage(null);
      commitFilters({ ...filters, nearMe: true }, "nearest");
      return;
    }
    if (!navigator.geolocation) {
      setLocationMessage("Location is unavailable in this browser. Showing city results.");
      if (filters.nearMe) commitFilters({ ...filters, nearMe: false }, sort === "nearest" ? "recommended" : sort);
      return;
    }
    setLocationMessage("Requesting your location…");
    navigator.geolocation.getCurrentPosition((position) => {
      const coords = { latitude: position.coords.latitude, longitude: position.coords.longitude };
      coordinatesRef.current = coords; setLocationMessage(null);
      try { sessionStorage.setItem(`${LOCATION_KEY}:${citySlug}`, JSON.stringify(coords)); } catch { /* session storage can be disabled */ }
      const next = { ...filters, nearMe: true }; commitFilters(next, "nearest");
    }, (positionError) => {
      setLocationMessage(positionError.code === positionError.PERMISSION_DENIED ? "Location permission was denied. Showing city results." : "Could not get your location. Showing city results.");
      if (filters.nearMe) commitFilters({ ...filters, nearMe: false }, sort === "nearest" ? "recommended" : sort);
    }, { enableHighAccuracy: false, maximumAge: 300_000, timeout: 10_000 });
  }

  function clearFilters() { commitFilters({ openNow: false, nearMe: false, delivery: false, pickup: false, dineIn: false }, sort === "nearest" ? "recommended" : sort); setLocationMessage(null); }
  const buttonClass = (active: boolean) => `h-9 shrink-0 rounded-full px-3 text-xs ${active ? "bg-primary text-white hover:bg-primary/90" : "bg-background"}`;

  return <div className="min-h-[calc(100svh-3.5rem)] bg-muted/20 pb-[calc(5.5rem+env(safe-area-inset-bottom))] text-foreground lg:pb-12">
    <main className="mx-auto w-full max-w-7xl px-4 pb-8 pt-5 sm:px-6 sm:pt-7 lg:px-8">
      <PageHeader heading={<>Restaurants near <span className="text-primary">{cityName}</span></>} />
      <div className="relative mb-4"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" /><Input value={search} onChange={(event) => setSearch(event.currentTarget.value)} maxLength={80} placeholder="Search restaurants" aria-label="Search restaurants" className="h-11 rounded-full bg-background pl-10 pr-11 text-sm shadow-sm" />{search ? <Button variant="ghost" size="icon" aria-label="Clear search" onClick={() => setSearch("")} className="absolute right-1 top-1/2 size-9 -translate-y-1/2"><X className="size-4" /></Button> : null}</div>
      <div className="mb-3 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Restaurant filters">
        <Button type="button" variant={filters.openNow ? "default" : "outline"} aria-pressed={filters.openNow} className={buttonClass(filters.openNow)} onClick={() => commitFilters({ ...filters, openNow: !filters.openNow })}><Clock3 className="mr-1.5 size-3.5" />Open now</Button>
        <Button type="button" variant={filters.nearMe ? "default" : "outline"} aria-pressed={filters.nearMe} className={buttonClass(filters.nearMe)} onClick={toggleNearMe}><Navigation className="mr-1.5 size-3.5" />Near me</Button>
        <Button type="button" variant={filters.delivery ? "default" : "outline"} aria-pressed={filters.delivery} className={buttonClass(filters.delivery)} onClick={() => commitFilters({ ...filters, delivery: !filters.delivery })}><Bike className="mr-1.5 size-3.5" />Delivery</Button>
        <Button type="button" variant={filters.pickup ? "default" : "outline"} aria-pressed={filters.pickup} className={buttonClass(filters.pickup)} onClick={() => commitFilters({ ...filters, pickup: !filters.pickup })}>Pickup</Button>
        <Button type="button" variant={filters.dineIn ? "default" : "outline"} aria-pressed={filters.dineIn} className={buttonClass(filters.dineIn)} onClick={() => commitFilters({ ...filters, dineIn: !filters.dineIn })}>Dine-in</Button>
      </div>
      <div className="mb-4 flex min-h-10 flex-wrap items-center justify-between gap-2 border-b pb-3"><p className="text-sm text-muted-foreground" aria-live="polite">{data.restaurants.length}{data.hasMore ? "+" : ""} restaurants{loading ? " · Updating…" : ""}</p><div className="flex items-center gap-2">{filterCount ? <Button variant="ghost" size="sm" onClick={clearFilters} className="h-9 px-2 text-xs text-primary">Clear filters</Button> : null}<Select value={sort} onValueChange={(value) => { if (value === "recommended" || value === "nearest" || value === "top-rated") commitFilters(filters, value); }}><SelectTrigger className="h-9 w-40 bg-background text-xs" aria-label="Sort restaurants"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="recommended">Recommended</SelectItem><SelectItem value="nearest" disabled={!filters.nearMe}>Nearest</SelectItem><SelectItem value="top-rated">Top rated</SelectItem></SelectContent></Select></div></div>
      {locationMessage ? <p className="mb-3 rounded-lg border bg-background px-3 py-2 text-sm text-muted-foreground" role="status">{locationMessage}</p> : null}
      {error ? <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4" role="alert"><p className="text-sm text-destructive">{error}</p><Button variant="outline" size="sm" onClick={() => void requestResults(0)}>Try again</Button></div> : null}
      {loading && data.restaurants.length === 0 ? <LoadingGrid /> : data.restaurants.length ? <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3" aria-busy={loading}>{data.restaurants.map((restaurant) => <RestaurantCard key={restaurant.id} restaurant={restaurant} />)}</div> : !error ? <section className="flex min-h-64 flex-col items-center justify-center rounded-2xl border border-dashed bg-background px-6 text-center" role="status"><span className="mb-4 flex size-14 items-center justify-center rounded-full bg-primary/10 text-primary"><Store className="size-7" /></span><h2 className="text-lg font-bold">{search ? `No restaurants found for “${search}”` : filterCount ? "No restaurants match these filters" : "No restaurants here yet"}</h2><p className="mt-1 max-w-sm text-sm text-muted-foreground">{filterCount ? "Try changing your filters or clear them to see more restaurants." : "There are no active restaurants listed in this city right now."}</p>{filterCount ? <Button variant="outline" onClick={clearFilters} className="mt-3">Clear filters</Button> : null}</section> : null}
      {data.hasMore ? <div className="mt-6 flex justify-center"><Button type="button" variant="outline" disabled={loading} onClick={() => data.nextCursor !== null && void requestResults(data.nextCursor, true)} className="min-w-36 rounded-xl">{loading ? "Loading…" : "Load more"}</Button></div> : null}
    </main>
  </div>;
}

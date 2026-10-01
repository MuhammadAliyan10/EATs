"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { Component, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, AlertTriangle, ArrowUpRight, CheckCircle2, CircleHelp, CircleOff, Compass, MapPin, RefreshCw, Search, Store, Truck, Utensils, X } from "lucide-react";
import { getCoverageData } from "@/server/actions/super-admin/coverage";
import { PageHeader } from "@/components/shared/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";

type CoverageData = Awaited<ReturnType<typeof getCoverageData>>;
type CoverageRestaurant = CoverageData["restaurants"][number];
type CoverageCity = CoverageData["cities"][number];
const EMPTY_RESTAURANTS: CoverageData["restaurants"] = [];
const EMPTY_CITIES: CoverageData["cities"] = [];

const DynamicCoverageMap = dynamic(() => import("./coverage-map"), {
  ssr: false,
  loading: () => <Skeleton className="h-[390px] w-full sm:h-[520px] lg:h-[650px]" />,
});

const modelLabel = { listing: "Listing", digital: "Digital", commerce: "Full Commerce" } as const;
const modelColor = {
  listing: "bg-sky-600 text-white",
  digital: "bg-violet-600 text-white",
  commerce: "bg-orange-600 text-white",
} as const;

function formatCount(value: number) {
  return new Intl.NumberFormat("en").format(value);
}

function CapabilityBadges({ restaurant }: { restaurant: CoverageRestaurant }) {
  const capabilities = [
    restaurant.capabilities.delivery && { label: "Delivery", icon: Truck },
    restaurant.capabilities.pickup && { label: "Pickup", icon: Store },
    restaurant.capabilities.dineIn && { label: "Dine-in", icon: Utensils },
  ].filter((capability): capability is { label: string; icon: typeof Truck } => Boolean(capability));
  return <div className="flex flex-wrap gap-1">{capabilities.length ? capabilities.map(({ label, icon: Icon }) => <Badge key={label} variant="outline" className="h-5 gap-1 px-1.5 text-[10px]"><Icon aria-hidden="true" />{label}</Badge>) : <span className="text-xs text-muted-foreground">No ordering capability</span>}</div>;
}

function RestaurantDetails({ restaurant, onRadiusToggle, radiusVisible }: { restaurant: CoverageRestaurant; onRadiusToggle: () => void; radiusVisible: boolean }) {
  return <div className="space-y-3">
    <div className="flex items-start gap-3">
      {restaurant.logoUrl ? <Image src={restaurant.logoUrl} alt="" width={42} height={42} unoptimized className="size-10 shrink-0 rounded-full border object-cover" /> : <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"><Store className="size-5" aria-hidden="true" /></div>}
      <div className="min-w-0 flex-1"><p className="truncate font-semibold">{restaurant.name}</p><p className="truncate text-xs text-muted-foreground">{restaurant.cityName ?? restaurant.citySlug}</p></div>
    </div>
    <div className="flex flex-wrap gap-1.5">
      <Badge className={modelColor[restaurant.type]}>{modelLabel[restaurant.type]}</Badge>
      <Badge variant={restaurant.active ? "default" : "secondary"}>{restaurant.active ? "Restaurant active" : "Restaurant inactive"}</Badge>
      <Badge variant={restaurant.readinessStatus === "blocked" ? "destructive" : restaurant.readinessStatus === "warning" ? "outline" : "secondary"}>
        {restaurant.readinessStatus === "blocked" ? `Blocked · ${restaurant.blockerCount}` : restaurant.readinessStatus === "warning" ? "Ready with warnings" : "Ready"}
      </Badge>
    </div>
    <CapabilityBadges restaurant={restaurant} />
    <p className="text-sm text-muted-foreground">{restaurant.address?.trim() || "Address not provided"}</p>
    <div className="flex flex-wrap gap-2">
      <Button asChild size="sm"><Link href={`/super-admin/restaurants/${restaurant.id}?tab=profile`}>Manage Restaurant<ArrowUpRight className="ml-1 size-3.5" aria-hidden="true" /></Link></Button>
      {restaurant.readinessStatus === "blocked" && <Button asChild size="sm" variant="outline"><Link href={`/super-admin/restaurants/${restaurant.id}/readiness`}>View readiness</Link></Button>}
      {restaurant.capabilities.delivery && restaurant.deliveryRadiusKm !== null && <Button size="sm" variant={radiusVisible ? "secondary" : "outline"} onClick={onRadiusToggle}>{radiusVisible ? "Hide" : "Show"} {restaurant.deliveryRadiusKm} km radius</Button>}
    </div>
  </div>;
}

function Metric({ label, value, note, icon: Icon }: { label: string; value: number; note: string; icon: typeof MapPin }) {
  return <Card className="min-w-0">
    <CardContent className="flex items-start justify-between gap-2 p-3 sm:p-4">
      <div className="min-w-0"><p className="truncate text-xs font-medium text-muted-foreground">{label}</p><p className="mt-1 text-xl font-bold tabular-nums sm:text-2xl">{formatCount(value)}</p><p className="mt-0.5 line-clamp-1 text-[11px] text-muted-foreground">{note}</p></div>
      <span className="rounded-md bg-muted p-2"><Icon className="size-4 text-muted-foreground" aria-hidden="true" /></span>
    </CardContent>
  </Card>;
}

export function CoverageClient() {
  const query = useQuery({ queryKey: ["super-admin", "coverage"], queryFn: getCoverageData, staleTime: 60_000, refetchOnMount: true, retry: 1 });
  const data = query.data;
  const isMobile = useIsMobile();
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [citySlug, setCitySlug] = useState("all");
  const [model, setModel] = useState("all");
  const [active, setActive] = useState("all");
  const [readiness, setReadiness] = useState("all");
  const [capability, setCapability] = useState("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [radiusVisible, setRadiusVisible] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(searchInput.trim().toLocaleLowerCase()), 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const cities = data?.cities ?? EMPTY_CITIES;
  const restaurants = data?.restaurants ?? EMPTY_RESTAURANTS;
  const selectedCity = cities.find((city) => city.slug === citySlug) ?? null;
  const visibleRestaurants = useMemo(() => restaurants.filter((restaurant) => {
    if (citySlug !== "all" && restaurant.citySlug !== citySlug) return false;
    if (model !== "all" && restaurant.type !== model) return false;
    if (active !== "all" && restaurant.active !== (active === "active")) return false;
    if (readiness !== "all" && restaurant.readinessStatus !== readiness) return false;
    if (capability !== "all" && !restaurant.capabilities[capability as keyof CoverageRestaurant["capabilities"]]) return false;
    if (search && !`${restaurant.name} ${restaurant.cityName ?? ""} ${restaurant.citySlug}`.toLocaleLowerCase().includes(search)) return false;
    return true;
  }), [restaurants, citySlug, model, active, readiness, capability, search]);
  const visibleSelectedRestaurant = visibleRestaurants.find((restaurant) => restaurant.id === selectedId) ?? null;
  const issues = restaurants.filter((restaurant) => restaurant.coordinateIssue !== null || restaurant.cityIsActive === false || restaurant.cityName === null || (restaurant.capabilities.delivery && restaurant.deliveryRadiusKm === null));
  const issueCount = issues.length;
  const resetFilters = () => { setSearchInput(""); setSearch(""); setCitySlug("all"); setModel("all"); setActive("all"); setReadiness("all"); setCapability("all"); setSelectedId(null); };

  if (query.isLoading) return <CoverageSkeleton />;
  if (query.isError || !data) return <div className="space-y-5"><PageHeader heading="Coverage" description="See where Eats operates and identify gaps in restaurant presence." /><Card><CardContent className="flex flex-col items-start gap-3 p-5 sm:flex-row sm:items-center"><AlertTriangle className="size-5 text-destructive" aria-hidden="true" /><div className="flex-1"><p className="font-semibold">Coverage data could not be loaded</p><p className="text-sm text-muted-foreground">Your city and restaurant records are unchanged. Retry to load this view again.</p></div><Button onClick={() => void query.refetch()} disabled={query.isFetching}><RefreshCw className={`mr-2 size-4 ${query.isFetching ? "animate-spin" : ""}`} />Retry</Button></CardContent></Card></div>;

  const activeFilterCount = [citySlug !== "all", model !== "all", active !== "all", readiness !== "all", capability !== "all", !!search].filter(Boolean).length;
  return <div className="space-y-4 sm:space-y-5">
    <PageHeader heading="Coverage" description="See where Eats operates, what each restaurant supports, and where coverage is missing." />

    <section aria-label="Coverage summary" className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 xl:grid-cols-5">
      <Metric label="Active cities" value={data.metrics.activeCities} note="Available in public discovery" icon={MapPin} />
      <Metric label="Active restaurants" value={data.metrics.activeRestaurants} note="Tenant status is active" icon={Store} />
      <Metric label="Ordering enabled" value={data.metrics.orderingRestaurants} note="Online storefront enabled" icon={Activity} />
      <Metric label="Full commerce" value={data.metrics.commerceRestaurants} note="Delivery-enabled storefronts" icon={Truck} />
      <Metric label="Missing coordinates" value={data.metrics.missingCoordinates} note="Cannot be placed accurately" icon={CircleHelp} />
    </section>

    {cities.length === 0 && <Card><CardContent className="flex items-center gap-3 p-4"><MapPin className="size-5 text-primary" /><div className="min-w-0 flex-1"><p className="font-medium">Add your first city</p><p className="text-sm text-muted-foreground">Coverage uses configured Cities; no city boundaries are invented.</p></div><Button asChild size="sm" variant="outline"><Link href="/super-admin/restaurants/cities">Manage cities</Link></Button></CardContent></Card>}

    <Card>
      <CardContent className="grid gap-2 p-3 sm:grid-cols-2 lg:grid-cols-[minmax(220px,1.6fr)_repeat(5,minmax(110px,1fr))_auto] sm:p-4">
        <div className="relative sm:col-span-2 lg:col-span-1"><Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" /><Input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} className="h-9 pl-8" placeholder="Search restaurant or city" aria-label="Search restaurant or city" /></div>
        <Select value={citySlug} onValueChange={setCitySlug}><SelectTrigger aria-label="Filter by city" className="w-full"><SelectValue placeholder="All cities" /></SelectTrigger><SelectContent><SelectItem value="all">All cities</SelectItem>{cities.map((city) => <SelectItem key={city.slug} value={city.slug}>{city.name}{city.isActive ? "" : " · Inactive"}</SelectItem>)}</SelectContent></Select>
        <Select value={model} onValueChange={setModel}><SelectTrigger aria-label="Filter by restaurant type" className="w-full"><SelectValue placeholder="All types" /></SelectTrigger><SelectContent><SelectItem value="all">All types</SelectItem><SelectItem value="listing">Listing</SelectItem><SelectItem value="digital">Digital</SelectItem><SelectItem value="commerce">Full Commerce</SelectItem></SelectContent></Select>
        <Select value={active} onValueChange={setActive}><SelectTrigger aria-label="Filter by restaurant status" className="w-full"><SelectValue placeholder="All statuses" /></SelectTrigger><SelectContent><SelectItem value="all">All statuses</SelectItem><SelectItem value="active">Active</SelectItem><SelectItem value="inactive">Inactive</SelectItem></SelectContent></Select>
        <Select value={readiness} onValueChange={setReadiness}><SelectTrigger aria-label="Filter by readiness" className="w-full"><SelectValue placeholder="Any readiness" /></SelectTrigger><SelectContent><SelectItem value="all">Any readiness</SelectItem><SelectItem value="ready">Ready</SelectItem><SelectItem value="warning">Warnings</SelectItem><SelectItem value="blocked">Blocked</SelectItem></SelectContent></Select>
        <Select value={capability} onValueChange={setCapability}><SelectTrigger aria-label="Filter by capability" className="w-full"><SelectValue placeholder="Any capability" /></SelectTrigger><SelectContent><SelectItem value="all">Any capability</SelectItem><SelectItem value="delivery">Delivery</SelectItem><SelectItem value="pickup">Pickup</SelectItem><SelectItem value="dineIn">Dine-in</SelectItem><SelectItem value="onlineStore">Online store</SelectItem></SelectContent></Select>
        <Button variant="ghost" size="sm" onClick={resetFilters} disabled={!activeFilterCount} className="sm:col-span-2 lg:col-span-1"><X className="mr-1 size-4" />Clear{activeFilterCount ? ` (${activeFilterCount})` : ""}</Button>
      </CardContent>
    </Card>

    {data.restaurantsTruncated && <p className="text-xs text-muted-foreground">Map shows the first {formatCount(restaurants.length)} of {formatCount(data.totalRestaurants)} restaurants. Use search and city filters; the result cap protects map responsiveness.</p>}
    {data.citiesTruncated && <p className="text-xs text-muted-foreground">The city filter is limited to the first 1,000 configured cities.</p>}

    <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(300px,0.8fr)]">
      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-base font-semibold">Restaurant locations</h2><p className="text-xs text-muted-foreground">{visibleRestaurants.filter((restaurant) => restaurant.latitude !== null).length} mapped · {visibleRestaurants.length} matching records</p></div><div className="flex flex-wrap gap-1.5" aria-label="Restaurant type legend">{(Object.keys(modelLabel) as Array<keyof typeof modelLabel>).map((type) => <Badge key={type} className={modelColor[type]}>{modelLabel[type]}</Badge>)}</div></div>
        <MapErrorBoundary onRetry={() => query.refetch()}><DynamicCoverageMap restaurants={visibleRestaurants} selectedId={visibleSelectedRestaurant?.id ?? null} onSelect={setSelectedId} focusKey={`${citySlug}:${visibleRestaurants.map((restaurant) => restaurant.id).join(",")}:${visibleSelectedRestaurant?.id ?? ""}`} radiusRestaurant={radiusVisible ? visibleSelectedRestaurant : null} /></MapErrorBoundary>
        <p className="text-[11px] text-muted-foreground">Map tiles © OpenStreetMap contributors. Delivery circles are informational; checkout eligibility uses server-side distance rules.</p>
      </div>

      <aside className="min-w-0 space-y-3">
        {selectedCity ? <CitySummary city={selectedCity} /> : visibleSelectedRestaurant ? <Card><CardHeader className="pb-3"><CardTitle className="text-base">Selected restaurant</CardTitle></CardHeader><CardContent><RestaurantDetails restaurant={visibleSelectedRestaurant} radiusVisible={radiusVisible} onRadiusToggle={() => setRadiusVisible((visible) => !visible)} /></CardContent></Card> : <Card><CardHeader className="pb-2"><CardTitle className="text-base">Coverage overview</CardTitle><CardDescription>Select a city or restaurant to inspect its coverage.</CardDescription></CardHeader><CardContent><p className="text-sm text-muted-foreground">City operations, restaurant availability, readiness, and delivery are tracked separately.</p></CardContent></Card>}
        <CoverageIssues issues={issues} issueCount={issueCount} truncated={data.restaurantsTruncated} selectedId={selectedId} onSelect={(id) => { setSelectedId(id); setRadiusVisible(false); }} />
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Locations</CardTitle><CardDescription>Accessible list for selecting restaurants without the map.</CardDescription></CardHeader>
          <CardContent className="max-h-[360px] space-y-1 overflow-y-auto p-3 pt-0" aria-label="Restaurant locations list">
            {visibleRestaurants.length ? visibleRestaurants.map((restaurant) => <button key={restaurant.id} type="button" onClick={() => { setSelectedId(restaurant.id); setRadiusVisible(false); }} aria-pressed={selectedId === restaurant.id} className={`flex w-full items-center gap-2 border p-2 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${selectedId === restaurant.id ? "border-primary bg-primary/5" : "border-transparent"}`}>
              <MapPin className={`size-4 shrink-0 ${restaurant.coordinateIssue ? "text-destructive" : "text-muted-foreground"}`} aria-hidden="true" />
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{restaurant.name}</span><span className="block truncate text-xs text-muted-foreground">{restaurant.cityName ?? restaurant.citySlug}</span></span>
              <span className={`size-2.5 shrink-0 rounded-full ${restaurant.type === "listing" ? "bg-sky-600" : restaurant.type === "digital" ? "bg-violet-600" : "bg-orange-600"}`} aria-hidden="true" />
            </button>) : <div className="space-y-2 py-4 text-center"><p className="text-sm text-muted-foreground">{selectedCity?.totalRestaurants === 0 ? "No restaurants are operating in this city yet." : "No restaurants match these filters."}</p>{activeFilterCount > 0 && <Button size="sm" variant="outline" onClick={resetFilters}>Clear filters</Button>}</div>}
          </CardContent>
        </Card>
      </aside>
    </div>

    {isMobile && <Sheet open={!!visibleSelectedRestaurant} onOpenChange={(open) => { if (!open) { setSelectedId(null); setRadiusVisible(false); } }}><SheetContent side="bottom" className="max-h-[80dvh] overflow-y-auto rounded-t-xl"><SheetHeader className="pr-10"><SheetTitle>Restaurant coverage</SheetTitle><SheetDescription>Location, capabilities, and launch status.</SheetDescription></SheetHeader>{visibleSelectedRestaurant && <div className="px-4 pb-5"><RestaurantDetails restaurant={visibleSelectedRestaurant} radiusVisible={radiusVisible} onRadiusToggle={() => setRadiusVisible((visible) => !visible)} /></div>}</SheetContent></Sheet>}
  </div>;
}

function CitySummary({ city }: { city: CoverageCity }) {
  return <Card><CardHeader className="pb-3"><div className="flex items-start justify-between gap-2"><div><CardTitle className="text-base">{city.name}</CardTitle><CardDescription>/{city.slug}</CardDescription></div><Badge variant={city.isActive ? "default" : "secondary"}>City {city.isActive ? "active" : "inactive"}</Badge></div></CardHeader><CardContent className="space-y-3"><div className="grid grid-cols-2 gap-2 text-sm"><div className="rounded-md bg-muted/50 p-2"><span className="block text-xs text-muted-foreground">Restaurants</span><strong>{formatCount(city.totalRestaurants)}</strong></div><div className="rounded-md bg-muted/50 p-2"><span className="block text-xs text-muted-foreground">Active</span><strong>{formatCount(city.activeRestaurants)}</strong></div><div className="rounded-md border p-2"><span className="block text-xs text-muted-foreground">Listing</span><strong>{formatCount(city.listingRestaurants)}</strong></div><div className="rounded-md border p-2"><span className="block text-xs text-muted-foreground">Digital</span><strong>{formatCount(city.digitalRestaurants)}</strong></div><div className="rounded-md border p-2"><span className="block text-xs text-muted-foreground">Full Commerce</span><strong>{formatCount(city.commerceRestaurants)}</strong></div><div className="rounded-md border p-2"><span className="block text-xs text-muted-foreground">Blocked (mapped)</span><strong>{formatCount(city.blockedRestaurants)}{city.readinessPartial ? "+" : ""}</strong></div></div>{city.totalRestaurants === 0 && <p className="text-sm text-muted-foreground">No restaurants are operating in this city yet. City coordinates are not configured, so the map has no city pin.</p>}<Button asChild variant="outline" size="sm" className="w-full"><Link href={`/super-admin/restaurants/cities/${encodeURIComponent(city.slug)}`}>Open city management<ArrowUpRight className="ml-1 size-4" /></Link></Button></CardContent></Card>;
}

function CoverageIssues({ issues, issueCount, truncated, selectedId, onSelect }: { issues: CoverageRestaurant[]; issueCount: number; truncated: boolean; selectedId: string | null; onSelect: (id: string) => void }) {
  return <Card><CardHeader className="pb-2"><div className="flex items-center justify-between gap-2"><CardTitle className="text-base">Coverage issues</CardTitle><Badge variant={issueCount ? "destructive" : "secondary"}>{formatCount(issueCount)}{truncated ? "+" : ""}</Badge></div><CardDescription>Actionable location and service-area problems.</CardDescription></CardHeader><CardContent className="space-y-2">
    {!issueCount ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><CheckCircle2 className="size-4 text-emerald-600" />No location issues found.</p> : issues.length ? issues.slice(0, 8).map((restaurant) => {
      const reasons = [restaurant.coordinateIssue && (restaurant.coordinateIssue === "missing" ? "Location missing" : "Invalid coordinates"), restaurant.cityName === null && "City relationship missing", restaurant.cityIsActive === false && "Assigned city inactive", restaurant.capabilities.delivery && restaurant.deliveryRadiusKm === null && "Delivery radius invalid"].filter(Boolean);
      return <div key={restaurant.id} className="flex items-start gap-2 border-b pb-2 last:border-b-0 last:pb-0"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden="true" /><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{restaurant.name}</p><p className="text-xs text-muted-foreground">{reasons.join(" · ")}</p></div>{restaurant.coordinateIssue && <Button asChild size="sm" variant="outline" className="shrink-0"><Link href={`/super-admin/restaurants/${restaurant.id}?tab=profile`}>Fix Location</Link></Button>}<Button size="icon-sm" variant="ghost" aria-label={`Select ${restaurant.name}`} aria-pressed={selectedId === restaurant.id} onClick={() => onSelect(restaurant.id)}><Compass className="size-4" /></Button></div>;
    }) : <p className="text-sm text-muted-foreground">{issueCount} coverage issue{issueCount === 1 ? "" : "s"} exist outside the currently displayed map limit.</p>}
    {issues.length > 8 && <p className="text-xs text-muted-foreground">Showing 8 of {issues.length} listed issues.</p>}
  </CardContent></Card>;
}

class MapErrorBoundary extends Component<{ children: ReactNode; onRetry: () => void }, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError() { return { hasError: true }; }
  render() {
    if (!this.state.hasError) return this.props.children;
    return <Card className="flex min-h-[390px] items-center justify-center sm:min-h-[520px]"><CardContent className="space-y-2 p-6 text-center"><CircleOff className="mx-auto size-7 text-muted-foreground" /><p className="font-medium">Map is temporarily unavailable</p><p className="text-sm text-muted-foreground">Use the location list and coverage issues while the map retries.</p><Button variant="outline" size="sm" onClick={() => { this.setState({ hasError: false }); this.props.onRetry(); }}>Retry map</Button></CardContent></Card>;
  }
}

function CoverageSkeleton() {
  return <div className="space-y-5"><div className="space-y-2 border-b pb-5"><Skeleton className="h-8 w-48" /><Skeleton className="h-4 w-80 max-w-full" /></div><div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">{Array.from({ length: 5 }, (_, index) => <Skeleton key={index} className="h-24" />)}</div><Skeleton className="h-12 w-full" /><div className="grid gap-4 lg:grid-cols-[1.7fr_.8fr]"><Skeleton className="h-[390px] sm:h-[650px]" /><Skeleton className="h-[500px]" /></div></div>;
}

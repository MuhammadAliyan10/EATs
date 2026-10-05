"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, BadgePercent, MapPin, Navigation, Star, Store, Utensils } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CustomerFavoriteButton } from "@/components/features/customer-auth/customer-favorite-button";
import { DealCard } from "@/components/storefront/deals/DealCard";
import { DealConfigurationDrawer } from "@/components/storefront/deals/DealConfigurationDrawer";
import { StorefrontProductCard } from "@/components/storefront/StorefrontProductCard";
import { getLandingDiscoveryNearLocation } from "@/server/actions/landing-discovery";
import type { LandingDiscoveryData } from "@/lib/storefront/landing-discovery-types";
import type { CityDealSummary } from "@/lib/storefront/city-deals-types";
import type { CityHomeRestaurant } from "@/lib/storefront/city-home-data";

type SupportedCity = { slug: string; name: string; mapRegionCode: string | null };
type DiscoveryTab = "restaurants" | "menu" | "deals" | "cities";
const CITY_CONTEXT_KEY = "eats-landing-location-v1";

const filters: { id: DiscoveryTab; label: string; Icon: typeof Store }[] = [
  { id: "restaurants", label: "Restaurants", Icon: Store },
  { id: "menu", label: "Menu", Icon: Utensils },
  { id: "deals", label: "Deals", Icon: BadgePercent },
  { id: "cities", label: "Cities", Icon: MapPin },
];

function readCityContext(cities: SupportedCity[]) {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(CITY_CONTEXT_KEY) ?? "null");
    if (typeof value !== "object" || value === null || !("citySlug" in value) || typeof value.citySlug !== "string") return null;
    const city = cities.find((candidate) => candidate.slug === value.citySlug);
    if (!city) return null;
    const latitude = "latitude" in value ? value.latitude : undefined;
    const longitude = "longitude" in value ? value.longitude : undefined;
    const hasLatitude = typeof latitude === "number" && Number.isFinite(latitude) && latitude >= -90 && latitude <= 90;
    const hasLongitude = typeof longitude === "number" && Number.isFinite(longitude) && longitude >= -180 && longitude <= 180;
    if (hasLatitude !== hasLongitude) return null;
    return {
      citySlug: city.slug,
      ...(hasLatitude && hasLongitude && typeof latitude === "number" && typeof longitude === "number" ? { latitude, longitude } : {}),
    };
  } catch {
    return null;
  }
}

function RestaurantDiscoveryCard({ restaurant }: { restaurant: CityHomeRestaurant }) {
  return (
    <article className="group relative flex h-full min-w-0 flex-col overflow-hidden rounded-xl border border-border/70 bg-card shadow-sm transition hover:-translate-y-1 hover:shadow-lg">
      <CustomerFavoriteButton kind="restaurant" id={restaurant.id} label={restaurant.name} />
      <Link href={`/${encodeURIComponent(restaurant.citySlug)}/${encodeURIComponent(restaurant.slug)}`} className="flex h-full flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary">
        <div className="relative aspect-[16/10] overflow-hidden bg-muted">
          {restaurant.imageUrl ? <Image src={restaurant.imageUrl} alt={`${restaurant.name}`} fill sizes="(max-width: 640px) 78vw, (max-width: 1024px) 45vw, 30vw" className="object-cover transition-transform duration-500 group-hover:scale-[1.04]" /> : <div className="grid size-full place-items-center text-primary/70"><Store className="size-12" strokeWidth={1.5} aria-hidden="true" /></div>}
          <Badge variant={restaurant.isOpen && !restaurant.isPaused ? "default" : "secondary"} className="absolute bottom-3 left-3 rounded-full bg-background/95 text-foreground shadow-sm">
            {restaurant.isPaused ? "Temporarily paused" : restaurant.isOpen ? "Open now" : "Closed"}
          </Badge>
        </div>
        <div className="flex flex-1 flex-col p-3.5 sm:p-4">
          <div className="flex min-w-0 items-center justify-between gap-2">
            <h3 className="min-w-0 flex-1 truncate text-lg font-bold tracking-tight text-foreground">{restaurant.name}</h3>
            {restaurant.rating !== null && restaurant.reviewCount > 0 ? <span className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold tabular-nums text-foreground" aria-label={`${restaurant.rating.toFixed(1)} stars from ${restaurant.reviewCount} reviews`}><Star className="size-4 fill-amber-400 text-amber-500" aria-hidden="true" />{restaurant.rating.toFixed(1)} <span className="text-xs font-normal text-muted-foreground">({restaurant.reviewCount})</span></span> : null}
          </div>
          <p className="mt-1 flex min-h-5 items-center gap-1.5 truncate text-sm text-muted-foreground">
            <MapPin className="size-4 shrink-0 text-primary" aria-hidden="true" />
            <span className="truncate">{restaurant.location || restaurant.citySlug}</span>
          </p>
          <div className="mt-auto flex items-center justify-between gap-2 pt-4">
            <span className="text-sm font-semibold text-foreground">{restaurant.reviewCount > 0 ? "Popular on Eats" : "New on Eats"}</span>
            {restaurant.distanceKm !== null ? <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground"><Navigation className="size-3.5" aria-hidden="true" />{restaurant.distanceKm.toFixed(1)} km</span> : <span className="text-xs text-muted-foreground">Explore restaurant <ArrowRight className="ml-1 inline size-3.5" aria-hidden="true" /></span>}
          </div>
        </div>
      </Link>
    </article>
  );
}

function DiscoveryCards({
  activeTab,
  data,
  cities,
  onSelectDeal,
}: {
  activeTab: DiscoveryTab;
  data: LandingDiscoveryData;
  cities: SupportedCity[];
  onSelectDeal: (deal: CityDealSummary) => void;
}) {
  if (activeTab === "restaurants") return <>{data.restaurants.map((restaurant) => <div className="w-[84%] shrink-0 snap-start sm:w-[48%] lg:w-[calc((100%-2.5rem)/3)]" key={restaurant.id}><RestaurantDiscoveryCard restaurant={restaurant} /></div>)}</>;
  if (activeTab === "menu") return <>{data.products.map((product) => <div className="w-[84%] shrink-0 snap-start sm:w-[48%] lg:w-[calc((100%-2.5rem)/3)]" key={product.item.id}><StorefrontProductCard item={product.item} restaurant={{ restaurantId: product.restaurant.restaurantId, restaurantName: product.restaurant.restaurantName, restaurantSlug: product.restaurant.restaurantSlug, citySlug: product.restaurant.citySlug }} categoryName={product.categoryName} showRestaurantName canOrder={product.canOrder} dineInOnly={product.dineInOnly} variant="rail" /></div>)}</>;
  if (activeTab === "deals") return <>{data.deals.map((deal) => <div className="w-[84%] shrink-0 snap-start sm:w-[48%] lg:w-[calc((100%-2.5rem)/3)]" key={deal.id}><DealCard deal={deal} onOpen={onSelectDeal} /></div>)}</>;
  return <>{cities.slice(0, 8).map((city, index) => {
    const color = ["bg-primary/10", "bg-amber-100", "bg-emerald-100", "bg-sky-100"][index % 4];
    return <div className="w-[84%] shrink-0 snap-start sm:w-[48%] lg:w-[calc((100%-2.5rem)/3)]" key={city.slug}>
      <Link href={`/${encodeURIComponent(city.slug)}`} className={`group flex min-h-[20rem] h-full flex-col justify-between overflow-hidden rounded-xl border border-border/70 p-5 shadow-sm transition hover:-translate-y-1 hover:shadow-lg sm:p-6 ${color} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary`}>
        <span className="flex size-12 items-center justify-center rounded-full bg-background text-primary shadow-sm"><MapPin className="size-6" aria-hidden="true" /></span>
        <span><span className="block text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">{city.name}</span><span className="mt-2 inline-flex items-center gap-2 text-sm font-semibold text-foreground/70">Explore the city <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" aria-hidden="true" /></span></span>
      </Link>
    </div>;
  })}</>;
}

export function LandingLatestSearch({
  initialData,
  cities,
}: {
  initialData: LandingDiscoveryData;
  cities: SupportedCity[];
}) {
  const [data, setData] = useState(initialData);
  const [activeTab, setActiveTab] = useState<DiscoveryTab>("restaurants");
  const [selectedDeal, setSelectedDeal] = useState<CityDealSummary | null>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const [canScrollBack, setCanScrollBack] = useState(false);
  const [canScrollForward, setCanScrollForward] = useState(false);

  useEffect(() => {
    if (initialData.source !== "top-picks") return;
    const context = readCityContext(cities);
    if (!context || (context.citySlug === initialData.citySlug && !("latitude" in context))) return;
    let active = true;
    void getLandingDiscoveryNearLocation(context).then((result) => {
      if (active && result) setData(result);
    }).catch(() => undefined);
    return () => { active = false; };
  }, [cities, initialData.citySlug, initialData.source]);

  const updateScrollState = useCallback(() => {
    const rail = railRef.current;
    if (!rail) return;
    setCanScrollBack(rail.scrollLeft > 4);
    setCanScrollForward(rail.scrollLeft + rail.clientWidth < rail.scrollWidth - 4);
  }, []);

  useEffect(() => {
    updateScrollState();
    const rail = railRef.current;
    if (!rail) return;
    const observer = new ResizeObserver(updateScrollState);
    observer.observe(rail);
    return () => observer.disconnect();
  }, [activeTab, data, updateScrollState]);

  const moveRail = (direction: -1 | 1) => {
    const rail = railRef.current;
    if (!rail) return;
    const firstCard = rail.firstElementChild;
    const cardWidth = firstCard instanceof HTMLElement ? firstCard.offsetWidth : rail.clientWidth * 0.8;
    rail.scrollBy({ left: direction * (cardWidth + 20), behavior: "smooth" });
  };

  const changeTab = (tab: DiscoveryTab) => {
    setActiveTab(tab);
    railRef.current?.scrollTo({ left: 0, behavior: "smooth" });
  };

  const isCityScoped = data.source !== "top-picks";
  const title = isCityScoped ? `Latest near ${data.cityName ?? "you"}` : "Top picks";
  const subtitle = data.cityName
    ? `${data.source === "top-picks" ? "Popular around" : "Fresh finds around"} ${data.cityName}. Choose a category to explore.`
    : "Popular restaurants, dishes, offers, and cities to get you started.";

  return (
    <section aria-labelledby="landing-latest-search-title" className="overflow-hidden bg-background py-14 sm:py-20 lg:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <header className="mb-7 flex items-end justify-between gap-4 sm:mb-9">
          <div className="min-w-0">
            <p className="mb-2 text-xs font-bold uppercase tracking-[.18em] text-primary">{isCityScoped ? "Picked for your area" : "A taste of Eats"}</p>
            <h2 id="landing-latest-search-title" className="text-3xl font-extrabold leading-[1.05] tracking-[-.04em] text-foreground sm:text-4xl">{title}</h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base">{subtitle}</p>
          </div>
          <div className="hidden shrink-0 items-center gap-1 sm:flex">
            <Button variant="ghost" size="icon" aria-label="Show previous cards" onClick={() => moveRail(-1)} disabled={!canScrollBack} className="size-10 rounded-full"><ArrowLeft className="size-5" aria-hidden="true" /></Button>
            <Button variant="ghost" size="icon" aria-label="Show more cards" onClick={() => moveRail(1)} disabled={!canScrollForward} className="size-10 rounded-full"><ArrowRight className="size-5" aria-hidden="true" /></Button>
          </div>
        </header>

        <div className="min-w-0">
          <div className="relative">
            <nav aria-label="Filter discovery cards" className="-mx-4 mb-4 flex shrink-0 gap-1 overflow-x-auto px-4 pb-1 xl:absolute xl:-left-[5rem] xl:top-0 xl:bottom-4 xl:mb-0 xl:mx-0 xl:w-14 xl:flex-col xl:items-stretch xl:justify-between xl:overflow-visible xl:px-0 xl:py-1">
              {filters.map(({ id, label, Icon }) => {
                const active = id === activeTab;
                return <button key={id} type="button" aria-pressed={active} onClick={() => changeTab(id)} className={`group relative inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full px-3 text-sm font-semibold transition xl:min-h-0 xl:flex-1 xl:w-full xl:justify-center xl:gap-0 xl:rounded-none xl:px-1 xl:py-2 ${active ? "text-primary" : "text-muted-foreground hover:text-foreground"}`}>
                  <Icon className="size-4 shrink-0 xl:hidden" aria-hidden="true" />
                  <span className={`xl:[writing-mode:vertical-rl] xl:rotate-180 ${active ? "font-bold" : "font-medium"}`}>{label}</span>
                  {active ? <span aria-hidden="true" className="absolute left-0 top-1/2 hidden h-16 w-0 -translate-x-2 -translate-y-1/2 border-y-[2rem] border-y-transparent border-l-[1.1rem] border-l-primary xl:block" /> : null}
                  {active ? <span aria-hidden="true" className="absolute bottom-0 left-1/2 h-0.5 w-8 -translate-x-1/2 bg-primary xl:hidden" /> : null}
                </button>;
              })}
            </nav>

            <div ref={railRef} onScroll={updateScrollState} aria-label={`${filters.find((filter) => filter.id === activeTab)?.label ?? "Discovery"} in ${data.cityName ?? "Eats cities"}; scroll horizontally`} tabIndex={0} className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:gap-5 sm:px-0">
              <DiscoveryCards activeTab={activeTab} data={data} cities={cities} onSelectDeal={setSelectedDeal} />
              {activeTab !== "cities" && !(activeTab === "restaurants" ? data.restaurants.length : activeTab === "menu" ? data.products.length : data.deals.length) ? (
                <div className="flex min-h-64 w-full shrink-0 items-center justify-center rounded-xl border border-dashed border-border bg-muted/20 px-6 text-center text-sm text-muted-foreground">
                  {data.cityName ? `We’re adding more ${activeTab === "menu" ? "menu items" : activeTab} around ${data.cityName}.` : "More Eats discoveries are coming soon."}
                </div>
              ) : null}
              {activeTab === "cities" && cities.length === 0 ? <p className="w-full rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">No cities are available yet.</p> : null}
            </div>
          </div>
          <div className="mt-1 flex min-h-8 items-center justify-between gap-3 text-xs text-muted-foreground">
            <p role="status" aria-live="polite">{data.cityName ? `Showing Eats in ${data.cityName}` : "Explore supported Eats cities"}</p>
            <div className="flex items-center gap-1 sm:hidden">
              <Button variant="outline" size="icon" aria-label="Show previous cards" onClick={() => moveRail(-1)} disabled={!canScrollBack} className="size-9 rounded-full"><ArrowLeft className="size-4" aria-hidden="true" /></Button>
              <Button variant="outline" size="icon" aria-label="Show more cards" onClick={() => moveRail(1)} disabled={!canScrollForward} className="size-9 rounded-full"><ArrowRight className="size-4" aria-hidden="true" /></Button>
            </div>
          </div>
        </div>
      </div>
      <DealConfigurationDrawer
        key={selectedDeal?.id ?? "landing-deal-drawer-closed"}
        citySlug={selectedDeal?.citySlug ?? data.citySlug ?? ""}
        dealId={selectedDeal?.id ?? null}
        restaurantSlug={selectedDeal?.restaurantSlug ?? null}
        restaurantName={selectedDeal?.restaurantName ?? null}
        onOpenChange={(open) => { if (!open) setSelectedDeal(null); }}
      />
    </section>
  );
}

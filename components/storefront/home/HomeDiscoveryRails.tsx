"use client";

import Image from "next/image";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { ArrowRight, Bike, Clock3, MapPin, Star, Utensils } from "lucide-react";
import { StorefrontProductCard } from "@/components/storefront/StorefrontProductCard";
import { Badge } from "@/components/ui/badge";
import { getSessionMenuCoordinates } from "@/components/storefront/menu/SmartSearchPanel";
import { getCityHomeLocationOrder } from "@/server/actions/city-home-location";
import { readCustomerDiscoveryCacheKey } from "@/lib/customer/anonymous-profile";
import { useAnalyticsImpression } from "@/components/storefront/analytics/useAnalyticsImpression";
import { recordAnonymousEntityView } from "@/lib/customer/anonymous-profile";
import { CustomerFavoriteButton } from "@/components/features/customer-auth/customer-favorite-button";
import type { CityHomeProduct, CityHomeRestaurant } from "@/lib/storefront/city-home-data";

const subscribeToNothing = () => () => {};

function readCoordinates(citySlug: string): { latitude: number; longitude: number } | null {
  if (typeof window === "undefined") return null;
  return getSessionMenuCoordinates(citySlug);
}

function sortByIds<T>(items: T[], orderedIds: string[], getId: (item: T) => string): T[] {
  if (!orderedIds.length) return items;
  const rank = new Map(orderedIds.map((id, index) => [id, index]));
  return [...items].sort((left, right) => (rank.get(getId(left)) ?? Number.MAX_SAFE_INTEGER) - (rank.get(getId(right)) ?? Number.MAX_SAFE_INTEGER));
}

function DiscoveryRail({ title, subtitle, seeAllHref, children }: {
  title: string;
  subtitle: string;
  seeAllHref: string;
  children: React.ReactNode;
}) {
  return <section className="space-y-3 scroll-mt-20" aria-label={title}>
    <header className="flex min-h-9 items-end justify-between gap-3">
      <div className="min-w-0"><h2 className="text-lg font-bold leading-tight tracking-tight text-foreground sm:text-xl">{title}</h2><p className="mt-0.5 text-sm text-muted-foreground">{subtitle}</p></div>
      <Link href={seeAllHref} className="inline-flex min-h-9 shrink-0 items-center gap-1 text-sm font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">See all <ArrowRight className="size-4" aria-hidden="true" /></Link>
    </header>
    {children}
  </section>;
}

export function HomeRestaurantCard({ restaurant }: { restaurant: CityHomeRestaurant }) {
  const impressionRef = useAnalyticsImpression<HTMLElement>({ type: "restaurant_impression", citySlug: restaurant.citySlug, restaurantId: restaurant.id });
  const hasCoordinates = restaurant.latitude !== null && restaurant.longitude !== null
    && restaurant.latitude >= -90 && restaurant.latitude <= 90
    && restaurant.longitude >= -180 && restaurant.longitude <= 180;
  const mapQuery = hasCoordinates
    ? `${restaurant.latitude},${restaurant.longitude}`
    : [restaurant.name, restaurant.location].filter(Boolean).join(", ");
  const mapHref = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}`;
  const restaurantHref = `/${restaurant.citySlug}/${restaurant.slug}`;
  return <article ref={impressionRef} className="group relative w-[64%] shrink-0 snap-start overflow-hidden rounded-xl border border-border/70 bg-card transition-colors hover:border-primary/40 sm:w-[40%] md:w-[30%] lg:w-[23%] motion-reduce:transition-none">
    <CustomerFavoriteButton kind="restaurant" id={restaurant.id} label={restaurant.name} />
    <Link href={restaurantHref} onClick={() => recordAnonymousEntityView("restaurant", restaurant.id)} aria-label={`View ${restaurant.name}`} className="relative block aspect-[16/9] overflow-hidden bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      {restaurant.imageUrl ? <Image src={restaurant.imageUrl} alt={`${restaurant.name} restaurant`} fill sizes="(max-width: 639px) 64vw, (max-width: 1023px) 40vw, 280px" loading="lazy" className="object-cover transition-transform duration-200 group-hover:scale-[1.02] motion-reduce:transition-none" /> : <span className="flex size-full items-center justify-center text-muted-foreground"><Utensils className="size-8" aria-hidden="true" /></span>}
    </Link>
    <div className="space-y-2.5 p-3">
      <div className="min-w-0 space-y-1">
        <div className="flex min-w-0 items-center justify-between gap-2">
          <h3 className="min-w-0 flex-1 truncate text-sm font-bold leading-tight text-foreground"><Link href={restaurantHref} className="rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{restaurant.name}</Link></h3>
          {restaurant.rating !== null && restaurant.reviewCount > 0 ? <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold tabular-nums text-foreground" aria-label={`${restaurant.rating.toFixed(1)} stars from ${restaurant.reviewCount} reviews`}><Star className="size-3.5 fill-amber-400 text-amber-500" aria-hidden="true" />{restaurant.rating.toFixed(1)} <span className="font-normal text-muted-foreground">({restaurant.reviewCount})</span></span> : null}
        </div>
        <a href={mapHref} target="_blank" rel="noopener noreferrer" aria-label={`Open ${restaurant.name} location in Google Maps`} className="flex min-h-6 items-center gap-1.5 truncate text-xs text-muted-foreground underline decoration-muted-foreground/40 underline-offset-2 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <MapPin className="size-3.5 shrink-0 text-primary" aria-hidden="true" /><span className="truncate">{restaurant.location || "View location on map"}</span>
        </a>
      </div>
      <div className="flex flex-wrap gap-1.5 border-t border-border/60 pt-2.5">
        <Badge variant="outline" className={restaurant.isPaused ? "border-amber-200 bg-amber-50 text-amber-800" : restaurant.isOpen ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-800"}>{restaurant.isPaused ? "Paused" : restaurant.isOpen ? "Open" : "Closed"}</Badge>
        {restaurant.deliveryEnabled ? <Badge variant="secondary" className="gap-1 bg-emerald-50 text-emerald-800"><Bike className="size-3.5" aria-hidden="true" />Delivery</Badge> : null}
        {restaurant.pickupEnabled ? <Badge variant="secondary" className="gap-1 bg-sky-50 text-sky-800"><Clock3 className="size-3.5" aria-hidden="true" />Pickup</Badge> : null}
        {restaurant.distanceKm !== null ? <Badge variant="secondary" className="gap-1 bg-violet-50 text-violet-800"><MapPin className="size-3.5" aria-hidden="true" />{restaurant.distanceKm.toFixed(1)} km</Badge> : null}
      </div>
    </div>
  </article>;
}

export function HomeDiscoveryRails({ citySlug, products, restaurants, productTitle, productSubtitle }: {
  citySlug: string;
  products: CityHomeProduct[];
  restaurants: CityHomeRestaurant[];
  productTitle: string;
  productSubtitle: string;
}) {
  const coordinateSnapshot = useSyncExternalStore(
    subscribeToNothing,
    () => {
      const coordinates = readCoordinates(citySlug);
      return coordinates ? `${coordinates.latitude},${coordinates.longitude}` : "";
    },
    () => "",
  );
  const coordinates = coordinateSnapshot.split(",").map(Number);
  const hasCoordinates = coordinateSnapshot.length > 0 && coordinates.length === 2 && coordinates.every(Number.isFinite);
  const locationOrder = useQuery({
    queryKey: ["city-home-location-order-v1", citySlug, coordinateSnapshot, readCustomerDiscoveryCacheKey()],
    queryFn: () => getCityHomeLocationOrder(hasCoordinates
      ? { citySlug, latitude: coordinates[0], longitude: coordinates[1] }
      : { citySlug }),
    enabled: true,
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    retry: false,
  });
  const productIds = locationOrder.data?.productIds ?? [];
  const restaurantIds = locationOrder.data?.restaurantIds ?? [];
  const orderedProducts = sortByIds(products, productIds, (product) => product.item.id);
  const orderedRestaurants = sortByIds(restaurants, restaurantIds, (restaurant) => restaurant.id);

  return <>
    {orderedProducts.length ? <DiscoveryRail title={productTitle} subtitle={productSubtitle} seeAllHref={`/${citySlug}/menu`}>
      <div className="flex snap-x snap-proximity gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:px-6 lg:px-0" aria-label={`${productTitle} items; scroll horizontally`} tabIndex={0}>
        {orderedProducts.slice(0, 8).map((product, index) => <div className="w-[57%] shrink-0 snap-start min-[390px]:w-[53%] min-[440px]:w-[46%] sm:w-[34%] md:w-[27%] lg:w-[22%]" key={product.item.id}>
          <StorefrontProductCard item={product.item} restaurant={product.restaurant} categoryName={product.categoryName} canOrder={product.canOrder} dineInOnly={product.dineInOnly} variant="rail" priority={index < 2} />
        </div>)}
      </div>
    </DiscoveryRail> : null}
    {orderedRestaurants.length ? <DiscoveryRail title="Restaurants near you" subtitle="Open restaurants appear first" seeAllHref={`/${citySlug}/restaurants`}>
      <div className="flex snap-x snap-proximity gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:px-6 lg:px-0" aria-label="Restaurants; scroll horizontally" tabIndex={0}>
        {orderedRestaurants.slice(0, 8).map((restaurant) => <HomeRestaurantCard key={restaurant.id} restaurant={restaurant} />)}
      </div>
    </DiscoveryRail> : null}
  </>;
}

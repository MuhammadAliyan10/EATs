"use client";

import Link from "next/link";
import { Bike, Clock3, CreditCard, MapPin, Phone, Store, Utensils, Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle, DrawerTrigger } from "@/components/ui/drawer";
import { StorefrontProductCard } from "@/components/storefront/StorefrontProductCard";
import type { StorefrontCapabilities } from "@/lib/storefront/storefront-capabilities";
import type { RestaurantPresenceData } from "@/lib/storefront/restaurant-presence";
import type { StorefrontMenuNavigationItem } from "@/lib/storefront/menu-navigation-types";
import { RestaurantMenuGallery } from "@/components/storefront/restaurant/RestaurantMenuGallery";

type PublicRestaurant = Pick<StorefrontCapabilities,
  | "restaurantId" | "restaurantName" | "restaurantSlug" | "citySlug" | "location" | "latitude" | "longitude"
  | "description" | "phoneNumber" | "acceptedPayments" | "ownerAdminName" | "ownerAdminPhone" | "businessHours"
  | "supportsDelivery" | "supportsPickup" | "supportsDineIn" | "supportsQrOrdering" | "themeColor" | "menuImages"
>;

const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
const dayKeys = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

function mapsUrl(restaurant: PublicRestaurant) {
  const latitude = Number(restaurant.latitude);
  const longitude = Number(restaurant.longitude);
  const coordinatesAreValid = Boolean(restaurant.latitude?.trim() && restaurant.longitude?.trim())
    && Number.isFinite(latitude) && latitude >= -90 && latitude <= 90
    && Number.isFinite(longitude) && longitude >= -180 && longitude <= 180;
  const query = coordinatesAreValid ? `${latitude},${longitude}` : [restaurant.restaurantName, restaurant.location].filter(Boolean).join(" ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

function telHref(phone: string | null) {
  const value = phone?.trim();
  return value ? `tel:${value.replace(/[^\d+]/g, "")}` : null;
}

function ServiceModes({ restaurant, compact = false }: { restaurant: PublicRestaurant; compact?: boolean }) {
  const modes = [
    restaurant.supportsDineIn ? { label: "Dine-in", Icon: Utensils } : null,
    restaurant.supportsPickup ? { label: "Pickup", Icon: Store } : null,
    restaurant.supportsDelivery ? { label: "Delivery", Icon: Bike } : null,
  ].filter((mode): mode is { label: string; Icon: typeof Bike } => mode !== null);
  if (modes.length === 0) return null;
  return <div className="flex flex-wrap gap-2" aria-label="Available service modes">{modes.map(({ label, Icon }) => <Badge key={label} variant="outline" className={compact ? "gap-1.5 rounded-md px-2 py-1 text-xs font-medium" : "gap-1.5 rounded-md px-2.5 py-1.5 text-sm font-medium"}><Icon className="size-3.5" aria-hidden="true" />{label}</Badge>)}</div>;
}

function HoursSection({ hours }: { hours: PublicRestaurant["businessHours"] }) {
  if (!hours?.enabled) return null;
  return <details className="group rounded-lg border bg-card px-4 py-3">
    <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-3 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
      <span className="flex items-center gap-2"><Clock3 className="size-4 text-muted-foreground" aria-hidden="true" />Business hours</span>
      <span className="text-sm text-muted-foreground group-open:hidden">View week</span>
      <span className="hidden text-sm text-muted-foreground group-open:inline">Hide</span>
    </summary>
    <div className="mt-3 space-y-2 border-t pt-3 text-sm">
      {dayKeys.map((key, index) => {
        const day = hours.days[key];
        return <div key={key} className="flex items-center justify-between gap-4"><span className="text-muted-foreground">{dayNames[index]}</span><span className="font-medium">{day.enabled ? `${day.opensAt} – ${day.closesAt}` : "Closed"}</span></div>;
      })}
      {hours.closedDates.length > 0 ? <p className="pt-1 text-xs text-muted-foreground">Holiday hours may vary.</p> : null}
    </div>
  </details>;
}

export function RestaurantPresenceSections({ restaurant, data, canOrder }: { restaurant: PublicRestaurant; data: RestaurantPresenceData; canOrder: boolean }) {
  const featuredItems: StorefrontMenuNavigationItem[] = data.featuredItems.map((item) => ({
    id: item.id, name: item.name, description: item.description, imageUrl: item.imageUrl, basePrice: item.basePrice,
    displayPrice: item.displayPrice, displayPriceFrom: item.displayPriceFrom, isAvailable: item.isAvailable,
    rating: item.rating, reviewCount: item.reviewCount,
  }));
  const ownerPhone = telHref(restaurant.ownerAdminPhone);
  const phone = telHref(restaurant.phoneNumber);
  const location = restaurant.location?.trim();
  const description = restaurant.description?.trim();
  const reviews = data.recentReviews.filter((review) => review.comment?.trim());

  return <>
    {featuredItems.length > 0 ? <section aria-labelledby="restaurant-featured-heading" className="space-y-3">
      <div className="flex items-end justify-between gap-3"><div><h2 id="restaurant-featured-heading" className="text-lg font-semibold tracking-tight">Featured</h2><p className="mt-0.5 text-sm text-muted-foreground">Recommended by the restaurant</p></div></div>
      <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">{featuredItems.map((item) => <div className="w-[min(68vw,260px)] shrink-0 snap-start" key={item.id}><StorefrontProductCard item={item} restaurant={{ restaurantId: restaurant.restaurantId, restaurantName: restaurant.restaurantName, restaurantSlug: restaurant.restaurantSlug, citySlug: restaurant.citySlug }} categoryName={data.featuredItems.find((candidate) => candidate.id === item.id)?.categoryName ?? "Featured"} showRestaurantName={false} canOrder={canOrder} variant="rail" actionThemeColor={restaurant.themeColor} directionsHref={mapsUrl(restaurant)} /></div>)}</div>
    </section> : null}

    {data.offers.length > 0 ? <section aria-labelledby="restaurant-offers-heading" className="space-y-3">
      <div><h2 id="restaurant-offers-heading" className="text-lg font-semibold tracking-tight">Current offers</h2><p className="mt-0.5 text-sm text-muted-foreground">Available from this restaurant</p></div>
      <div className="grid gap-3 sm:grid-cols-2">{data.offers.map((offer) => <Link key={offer.id} href={`/${restaurant.citySlug}/deals?q=${encodeURIComponent(offer.name)}`} className="flex min-h-24 items-center justify-between gap-4 rounded-lg border bg-card p-4 outline-none transition-colors hover:border-primary/50 focus-visible:ring-2 focus-visible:ring-ring">
        <span className="min-w-0"><Badge variant="secondary" className="mb-2 rounded-md">{offer.dealType === "event" ? offer.eventLabel || "Special offer" : "Combo deal"}</Badge><span className="block truncate font-semibold">{offer.name}</span>{offer.description?.trim() ? <span className="mt-0.5 line-clamp-1 block text-sm text-muted-foreground">{offer.description}</span> : null}</span>
        <span className="shrink-0 text-right"><span className="block font-bold tabular-nums">Rs {offer.dealPrice.toLocaleString()}</span>{offer.originalPrice > offer.dealPrice ? <span className="text-xs text-muted-foreground line-through">Rs {offer.originalPrice.toLocaleString()}</span> : null}</span>
      </Link>)}</div>
    </section> : null}

    {restaurant.menuImages.length > 0 ? <RestaurantMenuGallery restaurantName={restaurant.restaurantName} images={restaurant.menuImages} /> : null}

    <section aria-labelledby="restaurant-reviews-heading" className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 id="restaurant-reviews-heading" className="text-lg font-semibold tracking-tight">Verified reviews</h2><p className="mt-0.5 text-sm text-muted-foreground">{data.reviewSummary.count > 0 ? `${data.reviewSummary.rating.toFixed(1)} ★ · ${data.reviewSummary.count} verified ${data.reviewSummary.count === 1 ? "rating" : "ratings"}` : "No verified reviews yet"}</p></div></div>
      {reviews.length > 0 ? <div className="space-y-2">{reviews.slice(0, 3).map((review, index) => <article key={`${review.createdAt}-${index}`} className="rounded-lg border bg-card px-4 py-3"><div className="flex items-center gap-1.5 text-sm font-semibold"><Star className="size-4 fill-amber-400 text-amber-500" aria-hidden="true" />{review.rating}.0<span className="font-normal text-muted-foreground">· Verified diner</span></div><p className="mt-1 line-clamp-3 whitespace-pre-line text-sm leading-5 text-muted-foreground">{review.comment}</p></article>)}</div> : null}
    </section>

    {description ? <section aria-labelledby="restaurant-about-heading" className="space-y-3">
      <div><h2 id="restaurant-about-heading" className="text-lg font-semibold tracking-tight">About {restaurant.restaurantName}</h2></div>
      <p className="line-clamp-3 whitespace-pre-line break-words text-sm leading-6 text-muted-foreground">{description}</p>
      {description.length > 220 ? <Drawer><DrawerTrigger asChild><Button variant="link" className="h-8 px-0 text-sm font-medium">Read more</Button></DrawerTrigger><DrawerContent className="max-h-[80svh] rounded-t-2xl px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]"><DrawerHeader className="px-0 text-left"><DrawerTitle>About {restaurant.restaurantName}</DrawerTitle><DrawerDescription>More about the restaurant</DrawerDescription></DrawerHeader><p className="overflow-y-auto whitespace-pre-line break-words pb-4 text-sm leading-6 text-muted-foreground">{description}</p></DrawerContent></Drawer> : null}
    </section> : null}

    <section aria-labelledby="restaurant-information-heading" className="space-y-3">
      <div><h2 id="restaurant-information-heading" className="text-lg font-semibold tracking-tight">Restaurant information</h2></div>
      <div className="space-y-3">
        <HoursSection hours={restaurant.businessHours} />
        <div className="space-y-2 rounded-lg border bg-card px-4 py-3"><h3 className="text-sm font-medium">Service modes</h3><ServiceModes restaurant={restaurant} compact /></div>
        {restaurant.acceptedPayments.length > 0 ? <div className="space-y-2 rounded-lg border bg-card px-4 py-3"><h3 className="flex items-center gap-2 text-sm font-medium"><CreditCard className="size-4 text-muted-foreground" aria-hidden="true" />Accepted payments</h3><div className="flex flex-wrap gap-2">{restaurant.acceptedPayments.map((method) => <Badge key={method} variant="outline" className="rounded-md">{method}</Badge>)}</div></div> : null}
        {location ? <a href={mapsUrl(restaurant)} target="_blank" rel="noopener noreferrer" className="flex min-h-12 items-center gap-2 rounded-lg border bg-card px-4 py-3 text-sm outline-none hover:border-primary/50 focus-visible:ring-2 focus-visible:ring-ring"><MapPin className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" /><span className="min-w-0 break-words">{location}</span></a> : null}
        {phone ? <a href={phone} className="flex min-h-12 items-center gap-2 rounded-lg border bg-card px-4 py-3 text-sm outline-none hover:border-primary/50 focus-visible:ring-2 focus-visible:ring-ring"><Phone className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />{restaurant.phoneNumber}</a> : null}
      </div>
    </section>

    {restaurant.ownerAdminName?.trim() || ownerPhone ? <section aria-labelledby="restaurant-owner-heading" className="space-y-3">
      <Separator />
      <div><h2 id="restaurant-owner-heading" className="text-lg font-semibold tracking-tight">Meet the owner</h2><p className="mt-0.5 text-sm text-muted-foreground">The people behind the restaurant</p></div>
      <div className="rounded-lg border bg-card px-4 py-3">{restaurant.ownerAdminName?.trim() ? <p className="font-medium">{restaurant.ownerAdminName}</p> : null}{ownerPhone ? <a className="mt-1 inline-flex min-h-10 items-center gap-2 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline" href={ownerPhone}><Phone className="size-4" aria-hidden="true" />{restaurant.ownerAdminPhone}</a> : null}</div>
    </section> : null}
  </>;
}

export function RestaurantStickyAction({ restaurant, canOrder }: { restaurant: PublicRestaurant; canOrder: boolean }) {
  const directionsHref = mapsUrl(restaurant);
  const phone = telHref(restaurant.phoneNumber);
  const href = canOrder ? "#restaurant-menu-heading" : restaurant.location ? directionsHref : phone ?? "#restaurant-menu-heading";
  const label = canOrder ? "Start order" : restaurant.location ? "Get directions" : phone ? "Call restaurant" : "Browse menu";
  const brandColor = /^#[\da-f]{6}$/i.test(restaurant.themeColor) ? restaurant.themeColor : "#FF5733";
  const isExternal = !canOrder && Boolean(restaurant.location);
  return <div className="fixed inset-x-0 bottom-0 z-50 border-t bg-background/95 px-4 pt-2.5 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] shadow-[0_-8px_24px_-18px_rgba(15,23,42,0.35)] backdrop-blur supports-[backdrop-filter]:bg-background/90">
    <Button asChild className="mx-auto h-12 w-full max-w-6xl font-semibold text-white hover:brightness-95" style={{ backgroundColor: brandColor }}>
      <a href={href} {...(isExternal ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{isExternal ? <MapPin className="mr-2 size-4" aria-hidden="true" /> : phone && !canOrder && !restaurant.location ? <Phone className="mr-2 size-4" aria-hidden="true" /> : null}{label}</a>
    </Button>
  </div>;
}

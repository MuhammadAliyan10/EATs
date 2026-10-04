"use client";

import { useState } from "react";
import Link from "next/link";
import { Clock3, CreditCard, Phone, Star, Check } from "lucide-react";
import { IconBrandFacebook, IconBrandInstagram, IconBrandTiktok, IconBrandWhatsapp } from "@tabler/icons-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle, DrawerTrigger } from "@/components/ui/drawer";
import { StorefrontProductCard } from "@/components/storefront/StorefrontProductCard";
import type { StorefrontCapabilities } from "@/lib/storefront/storefront-capabilities";
import type { RestaurantPresenceData } from "@/lib/storefront/restaurant-presence";
import type { StorefrontMenuNavigationItem } from "@/lib/storefront/menu-navigation-types";
import { RestaurantMenuGallery } from "@/components/storefront/restaurant/RestaurantMenuGallery";
import { trackAnalyticsEvent } from "@/lib/analytics/client";

type PublicRestaurant = Pick<StorefrontCapabilities,
  | "restaurantId" | "restaurantName" | "restaurantSlug" | "citySlug" | "location" | "latitude" | "longitude"
  | "description" | "phoneNumber" | "socialLinks" | "acceptedPayments" | "ownerAdminName" | "ownerAdminPhone" | "businessHours"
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

function safeExternalUrl(value: string | undefined, provider: string): string | null {
  if (!value?.trim()) return null;
  const rawValue = value.trim();
  if (provider === "whatsapp" && /^[+\d\s().-]+$/.test(rawValue)) {
    const digits = rawValue.replace(/\D/g, "");
    return digits.length >= 8 ? `https://wa.me/${digits}` : null;
  }
  const username = rawValue.match(/^@([\w.]{2,})$/);
  if (username) {
    const host = provider === "instagram" ? "instagram.com" : provider === "facebook" ? "facebook.com" : provider === "tiktok" ? "tiktok.com" : null;
    if (host) return `https://${host}/${encodeURIComponent(username[1])}`;
  }
  const normalized = /^https?:\/\//i.test(rawValue) ? rawValue : `https://${rawValue.replace(/^\/\//, "")}`;
  try {
    const url = new URL(normalized);
    if ((url.protocol !== "https:" && url.protocol !== "http:") || !url.hostname || url.username || url.password) return null;
    return url.protocol === "https:" ? url.toString() : `https://${url.host}${url.pathname}${url.search}${url.hash}`;
  } catch {
    return null;
  }
}

function HoursSection({ hours }: { hours: PublicRestaurant["businessHours"] }) {
  if (!hours?.enabled) return null;
  return <div className="py-4 first:pt-0"><details className="group w-full">
    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
      <div className="flex items-center gap-3">
        <Clock3 className="size-5 text-muted-foreground shrink-0" aria-hidden="true" />
        <span className="font-medium text-foreground text-sm">Business hours</span>
      </div>
      <span className="text-xs font-semibold text-primary group-open:hidden">View week</span>
      <span className="hidden text-xs font-semibold text-primary group-open:inline">Hide week</span>
    </summary>
    <div className="mt-4 ml-8 space-y-2.5 text-sm text-muted-foreground">
      {dayKeys.map((key, index) => {
        const day = hours.days[key];
        return <div key={key} className="flex items-center justify-between gap-4"><span>{dayNames[index]}</span><span className="text-foreground">{day.enabled ? `${day.opensAt} – ${day.closesAt}` : "Closed"}</span></div>;
      })}
      {hours.closedDates.length > 0 ? <p className="pt-1 text-xs">Holiday hours may vary.</p> : null}
    </div>
  </details></div>;
}

function CopyPhoneButton({ phoneNumber, className }: { phoneNumber: string, className?: string }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = () => {
    if (copied) return;
    navigator.clipboard.writeText(phoneNumber).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };
  return (
    <button type="button" onClick={handleCopy} className={className || "flex w-full items-center gap-3 text-sm outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring group"}>
      <Phone className="size-5 shrink-0 text-muted-foreground group-hover:text-primary transition-colors" aria-hidden="true" />
      <span className="font-medium text-foreground">{phoneNumber}</span>
      {copied ? <span className="ml-2 flex items-center text-xs font-semibold text-emerald-600"><Check className="size-3 mr-1" /> Copied!</span> : null}
    </button>
  );
}

export function RestaurantPresenceSections({ restaurant, data, canOrder }: { restaurant: PublicRestaurant; data: RestaurantPresenceData; canOrder: boolean }) {
  const featuredItems: StorefrontMenuNavigationItem[] = data.featuredItems.map((item) => ({
    id: item.id, name: item.name, description: item.description, imageUrl: item.imageUrl, basePrice: item.basePrice,
    displayPrice: item.displayPrice, displayPriceFrom: item.displayPriceFrom, isAvailable: item.isAvailable,
    rating: item.rating, reviewCount: item.reviewCount,
  }));
  const ownerPhone = telHref(restaurant.ownerAdminPhone);
  const phone = telHref(restaurant.phoneNumber);
  const description = restaurant.description?.trim();
  const reviews = data.recentReviews.filter((review) => review.comment?.trim());
  const socials = [
    { key: "whatsapp", label: "WhatsApp", icon: IconBrandWhatsapp, colorClass: "text-[#25D366] hover:text-[#25D366]/80 bg-[#25D366]/10" },
    { key: "instagram", label: "Instagram", icon: IconBrandInstagram, colorClass: "text-[#E1306C] hover:text-[#E1306C]/80 bg-[#E1306C]/10" },
    { key: "facebook", label: "Facebook", icon: IconBrandFacebook, colorClass: "text-[#1877F2] hover:text-[#1877F2]/80 bg-[#1877F2]/10" },
    { key: "tiktok", label: "TikTok", icon: IconBrandTiktok, colorClass: "text-zinc-900 dark:text-white hover:opacity-80 bg-zinc-100 dark:bg-zinc-800" },
  ].flatMap(({ key, label, icon: Icon, colorClass }) => {
    const href = safeExternalUrl(restaurant.socialLinks[key], key);
    return href ? [{ key, label, href, Icon, colorClass }] : [];
  });

  return <>
    {featuredItems.length > 0 ? <section aria-labelledby="restaurant-featured-heading" className="space-y-3">
      <div className="flex items-end justify-between gap-3"><div><h2 id="restaurant-featured-heading" className="text-lg font-semibold tracking-tight">Featured</h2><p className="mt-0.5 text-sm text-muted-foreground">Recommended by the restaurant</p></div></div>
      <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">{featuredItems.map((item) => <div className="w-[min(68vw,260px)] shrink-0 snap-start" key={item.id}><StorefrontProductCard item={item} restaurant={{ restaurantId: restaurant.restaurantId, restaurantName: restaurant.restaurantName, restaurantSlug: restaurant.restaurantSlug, citySlug: restaurant.citySlug }} categoryName={data.featuredItems.find((candidate) => candidate.id === item.id)?.categoryName ?? "Featured"} showRestaurantName={false} canOrder={canOrder} dineInOnly={restaurant.supportsDineIn && !restaurant.supportsDelivery && !restaurant.supportsPickup} variant="rail" actionThemeColor={restaurant.themeColor} directionsHref={mapsUrl(restaurant)} /></div>)}</div>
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

    {description ? <section aria-labelledby="restaurant-about-heading" className="space-y-1.5 pt-2">
      <div><h2 id="restaurant-about-heading" className="text-lg font-semibold tracking-tight">About {restaurant.restaurantName}</h2></div>
      <p className="line-clamp-3 whitespace-pre-line break-words text-sm leading-snug text-muted-foreground">{description}</p>
      {description.length > 220 ? <Drawer><DrawerTrigger asChild><Button variant="link" className="h-8 px-0 text-sm font-medium">Read more</Button></DrawerTrigger><DrawerContent className="max-h-[80svh] rounded-t-2xl px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]"><DrawerHeader className="px-0 text-left"><DrawerTitle>About {restaurant.restaurantName}</DrawerTitle><DrawerDescription>More about the restaurant</DrawerDescription></DrawerHeader><p className="overflow-y-auto whitespace-pre-line break-words pb-4 text-sm leading-snug text-muted-foreground">{description}</p></DrawerContent></Drawer> : null}
    </section> : null}

    {socials.length ? <nav aria-label="Restaurant social links" className="flex flex-wrap gap-2 pt-1">
      {socials.map(({ key, label, href, Icon, colorClass }) => <Button key={key} asChild variant="ghost" size="icon" className={`size-11 rounded-full transition-colors ${colorClass}`}><a href={href} onClick={() => trackAnalyticsEvent({ type: "social_clicked", citySlug: restaurant.citySlug, restaurantId: restaurant.restaurantId, network: key as "whatsapp" | "instagram" | "facebook" | "tiktok" })} target="_blank" rel="noopener noreferrer" aria-label={`Open ${restaurant.restaurantName} on ${label}`} title={label}><Icon className="size-5" aria-hidden="true" /></a></Button>)}
    </nav> : null}

    <section aria-labelledby="restaurant-information-heading" className="space-y-4 pt-2">
      <div><h2 id="restaurant-information-heading" className="text-lg font-semibold tracking-tight">Restaurant information</h2></div>
      <div className="divide-y divide-border/60">
        <HoursSection hours={restaurant.businessHours} />
        
        {restaurant.acceptedPayments.length > 0 ? (
          <div className="flex items-start gap-3 py-4 text-sm">
            <CreditCard className="size-5 mt-0.5 text-muted-foreground shrink-0" aria-hidden="true" />
            <div className="flex flex-col gap-2 min-w-0">
              <span className="font-medium text-foreground">Accepted payments</span>
              <div className="flex flex-wrap gap-2">
                {restaurant.acceptedPayments.map((method) => <Badge key={method} variant="secondary" className="rounded-md bg-muted/60 text-muted-foreground font-normal border-border/50">{method}</Badge>)}
              </div>
            </div>
          </div>
        ) : null}

        {phone ? (
          <div className="py-4">
            <CopyPhoneButton phoneNumber={restaurant.phoneNumber!} />
          </div>
        ) : null}
      </div>
    </section>

    {restaurant.ownerAdminName?.trim() || ownerPhone ? <section aria-labelledby="restaurant-owner-heading" className="space-y-4 pt-2">
      <Separator />
      <div><h2 id="restaurant-owner-heading" className="text-lg font-semibold tracking-tight">Meet the owner</h2><p className="mt-0.5 text-sm text-muted-foreground">The people behind the restaurant</p></div>
      <div className="flex flex-col gap-1 text-sm">
        {restaurant.ownerAdminName?.trim() ? <p className="font-medium text-foreground">{restaurant.ownerAdminName}</p> : null}
        {ownerPhone ? <CopyPhoneButton phoneNumber={restaurant.ownerAdminPhone!} className="inline-flex w-fit items-center gap-2 text-muted-foreground hover:text-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" /> : null}
      </div>
    </section> : null}
  </>;
}

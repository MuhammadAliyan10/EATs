"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, Bike, Check, Clock3, MapPin, Phone, Share2, ShoppingBag, Store, Utensils } from "lucide-react";
import { IconBrandFacebook, IconBrandInstagram, IconBrandTiktok, IconBrandWhatsapp } from "@tabler/icons-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { StorefrontCapabilities } from "@/lib/storefront/storefront-capabilities";
import { trackAnalyticsEvent } from "@/lib/analytics/client";

type RestaurantIdentityProps = {
  restaurant: Pick<StorefrontCapabilities,
    | "restaurantId" | "citySlug" | "restaurantName" | "logoUrl" | "themeColor" | "bannerUrl" | "headline" | "location"
    | "latitude" | "longitude" | "phoneNumber" | "socialLinks" | "discoveryTags"
    | "supportsDelivery" | "supportsPickup" | "supportsDineIn" | "isOpen" | "isPaused"
    | "supportsQrOrdering"
  >;
  tableName: string | null;
  cityHref: string;
};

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

function mapHref(restaurant: RestaurantIdentityProps["restaurant"]) {
  const latitude = Number(restaurant.latitude);
  const longitude = Number(restaurant.longitude);
  const hasCoordinates = Boolean(restaurant.latitude?.trim() && restaurant.longitude?.trim())
    && Number.isFinite(latitude) && latitude >= -90 && latitude <= 90
    && Number.isFinite(longitude) && longitude >= -180 && longitude <= 180;
  const query = hasCoordinates ? `${latitude},${longitude}` : [restaurant.restaurantName, restaurant.location].filter(Boolean).join(" ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

function statusStyle(isOpen: boolean, isPaused: boolean) {
  if (isPaused) return { label: "Paused", className: "border-amber-200 bg-amber-50 text-amber-950", Icon: Clock3 };
  if (isOpen) return { label: "Open now", className: "border-emerald-200 bg-emerald-50 text-emerald-950", Icon: Store };
  return { label: "Closed", className: "border-red-200 bg-red-50 text-red-800", Icon: Store };
}

export function RestaurantIdentity({ restaurant, tableName, cityHref }: RestaurantIdentityProps) {
  const router = useRouter();
  const [shareCopied, setShareCopied] = useState(false);
  const bannerUrl = restaurant.bannerUrl?.trim() || null;
  const logoUrl = restaurant.logoUrl?.trim() || null;
  const initial = Array.from(restaurant.restaurantName.trim())[0]?.toLocaleUpperCase() ?? "R";
  const phone = restaurant.phoneNumber?.trim() || null;
  const phoneHref = phone ? `tel:${phone.replace(/[^\d+]/g, "")}` : null;
  const location = restaurant.location?.trim() || null;
  const brandColor = /^#[\da-f]{6}$/i.test(restaurant.themeColor) ? restaurant.themeColor : "#FF5733";
  const map = mapHref(restaurant);
  const status = statusStyle(restaurant.isOpen, restaurant.isPaused);
  const socials = [
    { key: "whatsapp", label: "WhatsApp", icon: IconBrandWhatsapp, colorClass: "text-[#25D366] hover:text-[#25D366]/80 bg-[#25D366]/10" },
    { key: "instagram", label: "Instagram", icon: IconBrandInstagram, colorClass: "text-[#E1306C] hover:text-[#E1306C]/80 bg-[#E1306C]/10" },
    { key: "facebook", label: "Facebook", icon: IconBrandFacebook, colorClass: "text-[#1877F2] hover:text-[#1877F2]/80 bg-[#1877F2]/10" },
    { key: "tiktok", label: "TikTok", icon: IconBrandTiktok, colorClass: "text-zinc-900 dark:text-white hover:opacity-80 bg-zinc-100 dark:bg-zinc-800" },
  ].flatMap(({ key, label, icon: Icon, colorClass }) => {
    const href = safeExternalUrl(restaurant.socialLinks[key], key);
    return href ? [{ key, label, href, Icon, colorClass }] : [];
  });
  const serviceModes = [
    restaurant.supportsDineIn ? { name: "Dine-in", Icon: Utensils } : null,
    restaurant.supportsPickup ? { name: "Pickup", Icon: ShoppingBag } : null,
    restaurant.supportsDelivery ? { name: "Delivery", Icon: Bike } : null,
  ].filter((mode): mode is { name: string; Icon: typeof Bike } => mode !== null);

  const shareRestaurant = async () => {
    const shareData = { title: restaurant.restaurantName, text: restaurant.location ? `${restaurant.restaurantName} · ${restaurant.location}` : restaurant.restaurantName, url: window.location.href };
    try {
      if (navigator.share) await navigator.share(shareData);
      else {
        await navigator.clipboard.writeText(shareData.url);
        setShareCopied(true);
        window.setTimeout(() => setShareCopied(false), 1800);
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      try {
        await navigator.clipboard.writeText(shareData.url);
        setShareCopied(true);
        window.setTimeout(() => setShareCopied(false), 1800);
      } catch { /* Sharing is an enhancement; keep the restaurant page usable when clipboard access is denied. */ }
    }
  };

  return <header className="relative z-10 bg-background">
    <div className="relative aspect-[16/7] w-full bg-muted sm:aspect-[16/6]">
      <div className="absolute inset-0 overflow-hidden">
        {bannerUrl ? <Image src={bannerUrl} alt={`${restaurant.restaurantName} cover photo`} fill sizes="100vw" className="object-cover" priority /> : <div className="absolute inset-0 bg-muted" aria-hidden="true" />}
        <div className="absolute inset-0 bg-gradient-to-b from-black/35 via-transparent to-black/10" aria-hidden="true" />
      </div>
      <div className="absolute inset-x-0 top-0 flex items-center justify-between gap-3 p-3 sm:p-5">
        <Button type="button" variant="secondary" size="sm" onClick={() => {
          if (window.history.length > 1) router.back();
          else router.push(cityHref);
        }} aria-label="Go back" className="h-10 rounded-lg border border-white/70 bg-background/95 px-3 hover:bg-background"><ArrowLeft className="mr-1.5 size-4" aria-hidden="true" />Back</Button>
        <Badge className={`flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold shadow-none ${status.className}`}><status.Icon className="size-3.5" aria-hidden="true" />{status.label}</Badge>
      </div>
    </div>

    <div className="mx-auto max-w-6xl px-4 pb-5 pt-1 sm:px-6 sm:pb-6 lg:px-8">
      <div className="relative -mt-5 flex min-w-0 items-end gap-3 sm:-mt-6 sm:gap-4">
        <div className="relative size-[76px] shrink-0 overflow-hidden rounded-full bg-background shadow-[0_4px_20px_-4px_rgba(0,0,0,0.15)] ring-1 ring-border sm:size-20">
          {logoUrl ? <Image src={logoUrl} alt={`${restaurant.restaurantName} logo`} fill sizes="80px" className="object-contain p-1.5" /> : <div className="flex size-full items-center justify-center bg-muted text-2xl font-semibold" aria-hidden="true">{initial}</div>}
        </div>
        <div className="min-w-0 flex-1 pb-1">
          <h1 className="line-clamp-2 break-words text-xl font-bold leading-tight tracking-tight sm:text-2xl">{restaurant.restaurantName}</h1>
          {restaurant.headline?.trim() ? <p className="mt-1 line-clamp-1 text-sm leading-5 text-muted-foreground sm:text-base">{restaurant.headline.trim()}</p> : null}
        </div>
        {tableName ? <Badge variant="secondary" className="mb-1 hidden max-w-36 truncate sm:inline-flex">Table {tableName}</Badge> : null}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        {restaurant.discoveryTags.slice(0, 5).map((tag) => <span key={tag} className="inline-flex items-center rounded-sm bg-muted/60 border border-border px-2.5 py-0.5 text-xs font-semibold text-muted-foreground hover:bg-muted transition-colors">{tag}</span>)}
        {serviceModes.length ? <span aria-hidden="true" className="text-muted-foreground">·</span> : null}
        {serviceModes.map(({ name, Icon }) => <span key={name} className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><Icon className="size-3.5" aria-hidden="true" />{name}</span>)}
        {restaurant.supportsDineIn && restaurant.supportsQrOrdering ? <span className="sr-only">QR table ordering available</span> : null}
      </div>

      {location ? <a href={map} onClick={() => trackAnalyticsEvent({ type: "location_clicked", citySlug: restaurant.citySlug, restaurantId: restaurant.restaurantId })} target="_blank" rel="noopener noreferrer" aria-label={`Open ${restaurant.restaurantName} location in Google Maps`} className="mt-3 flex min-h-10 w-fit max-w-full items-center gap-2 text-sm text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><MapPin className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" /><span className="line-clamp-2 min-w-0 break-words">{location}</span></a> : null}

      {tableName ? <p className="mt-1 text-xs font-medium text-muted-foreground sm:hidden">Dine-in · Table {tableName}</p> : null}

      <div className="mt-4 flex flex-wrap gap-2">
        {location ? <Button asChild className="h-11 flex-1 px-4 font-semibold text-white hover:brightness-95 sm:flex-none" style={{ backgroundColor: brandColor }}><a href={map} onClick={() => trackAnalyticsEvent({ type: "location_clicked", citySlug: restaurant.citySlug, restaurantId: restaurant.restaurantId })} target="_blank" rel="noopener noreferrer"><MapPin className="mr-2 size-4" aria-hidden="true" />Get directions</a></Button> : null}
        {phoneHref ? <Button asChild variant="outline" className="h-11 flex-1 px-4 font-semibold sm:flex-none"><a href={phoneHref} onClick={() => trackAnalyticsEvent({ type: "phone_clicked", citySlug: restaurant.citySlug, restaurantId: restaurant.restaurantId })} aria-label={`Call ${restaurant.restaurantName}`}><Phone className="mr-2 size-4" aria-hidden="true" />Call</a></Button> : null}
      </div>
      {socials.length ? <nav aria-label="Restaurant social links" className="mt-3 flex flex-wrap gap-2">
        {socials.map(({ key, label, href, Icon, colorClass }) => <Button key={key} asChild variant="ghost" size="sm" className={`h-8 rounded-sm px-3 transition-colors ${colorClass}`}><a href={href} onClick={() => trackAnalyticsEvent({ type: "social_clicked", citySlug: restaurant.citySlug, restaurantId: restaurant.restaurantId, network: key as "whatsapp" | "instagram" | "facebook" | "tiktok" })} target="_blank" rel="noopener noreferrer" aria-label={`Open ${restaurant.restaurantName} on ${label}`}><Icon className="mr-1.5 size-4" aria-hidden="true" />{label}</a></Button>)}
        <Button type="button" variant="ghost" size="sm" onClick={() => void shareRestaurant()} className="h-8 rounded-sm px-3 hover:opacity-80 transition-colors" style={{ color: brandColor, backgroundColor: `${brandColor}1A` }} aria-label={`Share ${restaurant.restaurantName}`}><span className="mr-1.5 inline-flex size-4 items-center justify-center" aria-hidden="true">{shareCopied ? <Check className="size-4" /> : <Share2 className="size-4" />}</span>{shareCopied ? "Link copied" : "Share"}</Button>
      </nav> : <div className="mt-3"><Button type="button" variant="ghost" size="sm" onClick={() => void shareRestaurant()} className="h-8 rounded-sm px-3 hover:opacity-80 transition-colors" style={{ color: brandColor, backgroundColor: `${brandColor}1A` }} aria-label={`Share ${restaurant.restaurantName}`}><span className="mr-1.5 inline-flex size-4 items-center justify-center" aria-hidden="true">{shareCopied ? <Check className="size-4" /> : <Share2 className="size-4" />}</span>{shareCopied ? "Link copied" : "Share"}</Button></div>}
    </div>
  </header>;
}

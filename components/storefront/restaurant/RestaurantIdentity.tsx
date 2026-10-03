"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, Clock3, ImageIcon, Info, MapPin, Phone, RotateCcw, Store, X, ZoomIn, ZoomOut } from "lucide-react";
import { IconBrandFacebook, IconBrandInstagram, IconBrandTiktok, IconBrandWhatsapp, IconToolsKitchen2 } from "@tabler/icons-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import type { StorefrontCapabilities } from "@/lib/storefront/storefront-capabilities";
import { flushEngagement, startAnalyticsActivity, trackAnalyticsEvent } from "@/lib/analytics/client";

type RestaurantIdentityProps = {
  restaurant: Pick<
    StorefrontCapabilities,
    | "restaurantId" | "citySlug" | "restaurantName" | "logoUrl" | "themeColor" | "bannerUrl" | "headline" | "description" | "location"
    | "menuImages" | "ownerAdminName" | "ownerAdminPhone"
    | "latitude" | "longitude" | "phoneNumber" | "socialLinks"
    | "acceptedPayments" | "isOpen" | "isPaused"
  >;
  tableName: string | null;
  cityHref: string;
};

function safeExternalUrl(value: string | undefined, provider: string): string | null {
  if (!value) return null;
  const rawValue = value.trim();
  if (!rawValue) return null;

  if (provider === "whatsapp" && /^[+\d\s().-]+$/.test(rawValue)) {
    const digits = rawValue.replace(/\D/g, "");
    return digits.length >= 8 ? `https://wa.me/${digits}` : null;
  }

  const username = rawValue.match(/^@([\w.]{2,})$/);
  if (username) {
    const hosts: Record<string, string> = {
      instagram: "instagram.com",
      tiktok: "tiktok.com",
      facebook: "facebook.com",
    };
    const host = hosts[provider];
    if (host) return `https://${host}/${encodeURIComponent(username[1])}`;
  }

  const normalizedValue = /^https?:\/\//i.test(rawValue) ? rawValue : `https://${rawValue.replace(/^\/\//, "")}`;
  try {
    const url = new URL(normalizedValue);
    if ((url.protocol !== "https:" && url.protocol !== "http:") || !url.hostname || url.username || url.password) return null;
    return url.protocol === "https:" ? url.toString() : `https://${url.host}${url.pathname}${url.search}${url.hash}`;
  } catch {
    return null;
  }
}

function statusLabel(isOpen: boolean, isPaused: boolean): string {
  if (isPaused) return "Paused";
  return isOpen ? "Open" : "Closed";
}

function RestaurantInfoDrawer({ restaurant }: { restaurant: RestaurantIdentityProps["restaurant"] }) {
  const location = restaurant.location?.trim();
  const phone = restaurant.phoneNumber?.trim() || "";
  const phoneHref = phone ? `tel:${phone.replace(/[^\d+]/g, "")}` : null;
  const ownerPhone = restaurant.ownerAdminPhone?.trim() || "";
  const ownerPhoneHref = ownerPhone ? `tel:${ownerPhone.replace(/[^\d+]/g, "")}` : null;
  const ownerName = restaurant.ownerAdminName?.trim() || null;
  const socials = [
    { key: "whatsapp", label: "WhatsApp", icon: IconBrandWhatsapp },
    { key: "instagram", label: "Instagram", icon: IconBrandInstagram },
    { key: "facebook", label: "Facebook", icon: IconBrandFacebook },
    { key: "tiktok", label: "TikTok", icon: IconBrandTiktok },
  ].flatMap(({ key, label, icon: Icon }) => {
    const href = safeExternalUrl(restaurant.socialLinks[key], key);
    return href ? [{ key, label, href, Icon }] : [];
  });

  return (
    <DrawerContent className="max-h-[85svh] rounded-t-2xl px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
      <DrawerHeader className="px-0 text-left">
        <DrawerTitle className="text-xl">About {restaurant.restaurantName}</DrawerTitle>
        <DrawerDescription>Restaurant details and accepted payment methods.</DrawerDescription>
      </DrawerHeader>
      <div className="space-y-4 overflow-y-auto pb-2 text-sm">
        {restaurant.description?.trim() ? <p className="whitespace-pre-line leading-6 text-foreground">{restaurant.description.trim()}</p> : null}
        <Separator />
        <section className="space-y-2">
          <h3 className="font-semibold">Restaurant details</h3>
          <p className="flex items-start gap-2 text-muted-foreground">
            <IconToolsKitchen2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{statusLabel(restaurant.isOpen, restaurant.isPaused)}</span>
          </p>
          {location ? <p className="flex items-start gap-2 text-muted-foreground"><MapPin className="mt-0.5 size-4 shrink-0" aria-hidden="true" /><span>{location}</span></p> : null}
          {phoneHref ? <a className="flex min-h-10 items-center gap-2 text-foreground underline-offset-4 hover:underline" href={phoneHref}><Phone className="size-4" aria-hidden="true" />{phone}</a> : null}
          {socials.length ? <div className="flex flex-wrap gap-2">{socials.map(({ key, label, href, Icon }) => <Button key={key} asChild variant="outline" size="sm" className="h-10 rounded-lg"><a href={href} target="_blank" rel="noopener noreferrer"><Icon className="mr-2 size-4" aria-hidden="true" />{label}</a></Button>)}</div> : null}
        </section>
        {ownerName || ownerPhoneHref ? <>
          <Separator />
          <section className="space-y-2" aria-label="Restaurant owner details">
            <h3 className="font-semibold">Restaurant owner</h3>
            {ownerName ? <p className="text-muted-foreground">{ownerName}</p> : null}
            {ownerPhoneHref ? <a className="flex min-h-10 items-center gap-2 text-foreground underline-offset-4 hover:underline" href={ownerPhoneHref}><Phone className="size-4" aria-hidden="true" />{ownerPhone}</a> : null}
          </section>
        </> : null}
        {restaurant.acceptedPayments.length ? <>
          <Separator />
          <section className="space-y-2">
            <h3 className="font-semibold">Accepted payments</h3>
            <div className="flex flex-wrap gap-2">{restaurant.acceptedPayments.map((method) => <Badge key={method} variant="secondary" className="rounded-md px-2.5 py-1 font-medium">{method}</Badge>)}</div>
          </section>
        </> : null}
      </div>
    </DrawerContent>
  );
}

export function RestaurantIdentity({ restaurant, tableName, cityHref }: RestaurantIdentityProps) {
  const router = useRouter();
  const [canExpandDescription, setCanExpandDescription] = useState(false);
  const [selectedMenuImageIndex, setSelectedMenuImageIndex] = useState<number | null>(null);
  const [menuImageZoom, setMenuImageZoom] = useState(1);
  const [menuImageNaturalSize, setMenuImageNaturalSize] = useState({ width: 0, height: 0 });
  const [menuImageFrameSize, setMenuImageFrameSize] = useState({ width: 0, height: 0 });
  const descriptionRef = useRef<HTMLParagraphElement>(null);
  const menuImageFrameRef = useRef<HTMLDivElement>(null);
  const menuImageSwipeRef = useRef<{ id: number; startX: number; startY: number } | null>(null);
  const initial = Array.from(restaurant.restaurantName.trim())[0]?.toLocaleUpperCase() ?? "R";
  const bannerUrl = restaurant.bannerUrl?.trim() || null;
  const logoUrl = restaurant.logoUrl?.trim() || null;
  const logoBorderColor = /^#[0-9a-fA-F]{6}$/.test(restaurant.themeColor) ? restaurant.themeColor : "#FF5733";
  const headline = restaurant.headline?.trim() || null;
  const description = restaurant.description?.trim() || null;
  const menuImages = restaurant.menuImages.filter((image) => image.trim().length > 0);
  const selectedMenuImage = selectedMenuImageIndex === null ? null : menuImages[selectedMenuImageIndex] ?? null;
  const location = restaurant.location?.trim() || null;
  const latitude = Number(restaurant.latitude);
  const longitude = Number(restaurant.longitude);
  const hasCoordinates = Number.isFinite(latitude) && Number.isFinite(longitude)
    && latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180;
  const mapQuery = hasCoordinates ? `${latitude},${longitude}` : [restaurant.restaurantName, location].filter(Boolean).join(" ");
  const mapHref = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}`;
  const phone = restaurant.phoneNumber?.trim() || "";
  const phoneHref = phone ? `tel:${phone.replace(/[^\d+]/g, "")}` : null;
  const hasOwnerDetails = Boolean(restaurant.ownerAdminName?.trim() || restaurant.ownerAdminPhone?.trim());
  const socials = [
    { key: "whatsapp", label: "WhatsApp", icon: IconBrandWhatsapp },
    { key: "instagram", label: "Instagram", icon: IconBrandInstagram },
    { key: "facebook", label: "Facebook", icon: IconBrandFacebook },
    { key: "tiktok", label: "TikTok", icon: IconBrandTiktok },
  ].flatMap(({ key, label, icon: Icon }) => {
    const href = safeExternalUrl(restaurant.socialLinks[key], key);
    return href ? [{ key, label, href, Icon }] : [];
  });

  useEffect(() => {
    const element = descriptionRef.current;
    if (!element || !description) return;
    const measure = () => setCanExpandDescription(element.scrollHeight > element.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [description]);

  useEffect(() => {
    trackAnalyticsEvent({ type: "restaurant_view", citySlug: restaurant.citySlug, restaurantId: restaurant.restaurantId });
    const stop = startAnalyticsActivity(window.location.pathname, restaurant.restaurantId);
    return () => { stop(); flushEngagement(restaurant.restaurantId); };
  }, [restaurant.citySlug, restaurant.restaurantId]);

  useEffect(() => {
    const frame = menuImageFrameRef.current;
    if (!frame || selectedMenuImageIndex === null) return;
    const observer = new ResizeObserver(([entry]) => {
      setMenuImageFrameSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(frame);
    return () => observer.disconnect();
  }, [selectedMenuImageIndex]);

  useEffect(() => {
    const frame = menuImageFrameRef.current;
    if (!frame) return;
    const animationFrame = window.requestAnimationFrame(() => {
      frame.scrollTo({
        left: menuImageZoom > 1 ? Math.max(0, (frame.scrollWidth - frame.clientWidth) / 2) : 0,
        top: menuImageZoom > 1 ? Math.max(0, (frame.scrollHeight - frame.clientHeight) / 2) : 0,
      });
    });
    return () => window.cancelAnimationFrame(animationFrame);
  }, [menuImageZoom, menuImageNaturalSize, menuImageFrameSize, selectedMenuImageIndex]);

  const status = restaurant.isPaused
    ? { label: "Paused", className: "border-amber-200 bg-amber-50 text-amber-950", Icon: Clock3 }
    : restaurant.isOpen
      ? { label: "Open", className: "border-emerald-200 bg-emerald-50 text-emerald-950", Icon: Store }
      : { label: "Closed", className: "border-red-200 bg-red-50 text-red-800", Icon: Store };

  const openMenuImage = (index: number) => {
    setSelectedMenuImageIndex(index);
    setMenuImageZoom(1);
    setMenuImageNaturalSize({ width: 0, height: 0 });
  };
  const moveMenuImage = (direction: -1 | 1) => {
    if (selectedMenuImageIndex === null || menuImages.length < 2) return;
    setSelectedMenuImageIndex((selectedMenuImageIndex + direction + menuImages.length) % menuImages.length);
    setMenuImageZoom(1);
    setMenuImageNaturalSize({ width: 0, height: 0 });
  };
  const handleMenuImagePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    menuImageSwipeRef.current = { id: event.pointerId, startX: event.clientX, startY: event.clientY };
  };
  const handleMenuImagePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const pointer = menuImageSwipeRef.current;
    if (!pointer || pointer.id !== event.pointerId) return;
    menuImageSwipeRef.current = null;
    if (menuImageZoom === 1) {
      const deltaX = event.clientX - pointer.startX;
      const deltaY = event.clientY - pointer.startY;
      if (Math.abs(deltaX) > 48 && Math.abs(deltaX) > Math.abs(deltaY)) moveMenuImage(deltaX < 0 ? 1 : -1);
    }
  };
  const imageFrameWidth = menuImageFrameSize.width || 800;
  const imageFrameHeight = menuImageFrameSize.height || 600;
  const naturalWidth = menuImageNaturalSize.width || 1800;
  const naturalHeight = menuImageNaturalSize.height || 1400;
  const imageFitScale = Math.min(imageFrameWidth / naturalWidth, imageFrameHeight / naturalHeight);
  const renderedImageWidth = naturalWidth * imageFitScale * menuImageZoom;
  const renderedImageHeight = naturalHeight * imageFitScale * menuImageZoom;

  return (
    <header className="relative z-10 bg-background">
      <div className="relative aspect-[16/7] w-full bg-muted shadow-[0_5px_8px_-6px_rgba(0,0,0,0.45)] sm:aspect-[16/6]">
        <div className="absolute inset-0 overflow-hidden">
          {bannerUrl ? <Image src={bannerUrl} alt={`${restaurant.restaurantName} cover photo`} fill sizes="100vw" className="object-cover" preload /> : <div className="absolute inset-0 bg-muted" aria-hidden="true" />}
        </div>
        <div className="absolute inset-x-0 top-0 flex items-center justify-between gap-3 p-3 sm:p-5">
          <Button type="button" variant="secondary" size="sm" onClick={() => {
            if (window.history.length > 1) router.back();
            else router.push(cityHref);
          }} aria-label="Go back" className="h-9 rounded-lg border border-white/70 bg-background/90 px-2.5 shadow-none backdrop-blur-sm hover:bg-background">
            <ArrowLeft className="mr-1 size-4" aria-hidden="true" /><span>Back</span>
          </Button>
          <Badge className={`flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold shadow-none ${status.className}`}>
            <status.Icon className="size-3.5" aria-hidden="true" />{status.label}
          </Badge>
        </div>
      </div>

      <div className="mx-auto max-w-6xl px-4 pb-5 sm:px-6 lg:px-8">
        <div className="relative -mt-4 flex min-w-0 items-end gap-3 sm:-mt-4 sm:gap-4">
          <div className="relative size-[76px] shrink-0 overflow-hidden rounded-full border-[3px] bg-background shadow-sm sm:size-20" style={{ borderColor: logoBorderColor }}>
            {logoUrl ? <Image src={logoUrl} alt={`${restaurant.restaurantName} logo`} fill sizes="80px" className="object-contain p-1.5" /> : <div className="flex size-full items-center justify-center bg-muted text-2xl font-semibold text-foreground" aria-hidden="true">{initial}</div>}
          </div>
          <div className="min-w-0 flex-1 pb-1">
            <h1 className="line-clamp-2 break-words text-xl font-semibold leading-tight tracking-tight sm:text-2xl">{restaurant.restaurantName}</h1>
            {headline ? <p className="mt-1 line-clamp-2 text-sm leading-5 text-muted-foreground sm:text-base">{headline}</p> : null}
          </div>
          {tableName ? <Badge variant="secondary" className="mb-1 hidden max-w-36 truncate rounded-md sm:inline-flex">Table {tableName}</Badge> : null}
        </div>

        {location ? <a href={mapHref} onClick={() => trackAnalyticsEvent({ type: "location_clicked", citySlug: restaurant.citySlug, restaurantId: restaurant.restaurantId })} target="_blank" rel="noopener noreferrer" aria-label={`Open ${restaurant.restaurantName} location in Google Maps`} className="mt-3 flex w-fit min-h-10 max-w-full items-center gap-1.5 text-sm text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <MapPin className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" /><span className="line-clamp-2 min-w-0 break-words">{location}</span>
        </a> : null}

        {phoneHref || socials.length || hasOwnerDetails || restaurant.acceptedPayments.length > 0 ? <nav aria-label="Restaurant contact and social links" className="mt-3 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {phoneHref ? <Button asChild variant="outline" size="sm" className="h-10 shrink-0 rounded-lg px-3"><a href={phoneHref} onClick={() => trackAnalyticsEvent({ type: "phone_clicked", citySlug: restaurant.citySlug, restaurantId: restaurant.restaurantId })} aria-label={`Call ${restaurant.restaurantName}`}><Phone className="mr-2 size-4" aria-hidden="true" />Call</a></Button> : null}
          {socials.map(({ key, label, href, Icon }) => <Button key={key} asChild variant="outline" size="sm" className="h-10 shrink-0 rounded-lg px-3"><a href={href} onClick={() => trackAnalyticsEvent({ type: "social_clicked", citySlug: restaurant.citySlug, restaurantId: restaurant.restaurantId, network: key as "whatsapp" | "instagram" | "facebook" | "tiktok" })} target="_blank" rel="noopener noreferrer" aria-label={`Open ${restaurant.restaurantName} on ${label}`}><Icon className="mr-2 size-4" aria-hidden="true" />{label}</a></Button>)}
          {hasOwnerDetails || restaurant.acceptedPayments.length > 0 ? <Drawer><DrawerTrigger asChild><Button type="button" variant="outline" size="sm" className="h-10 shrink-0 rounded-lg px-3"><Info className="mr-2 size-4" aria-hidden="true" />{hasOwnerDetails ? "Owner details" : "More info"}</Button></DrawerTrigger><RestaurantInfoDrawer restaurant={restaurant} /></Drawer> : null}
        </nav> : null}

        {tableName ? <p className="mt-2 text-xs font-medium text-muted-foreground sm:hidden">Dine-in · Table {tableName}</p> : null}

        {description ? <div className="mt-3 max-w-3xl">
          <p ref={descriptionRef} className="line-clamp-3 whitespace-pre-line break-words text-sm leading-6 text-muted-foreground">{description}</p>
          {canExpandDescription ? <Drawer>
            <DrawerTrigger asChild><Button type="button" variant="link" className="mt-1 h-8 px-0 text-sm font-medium text-foreground">Read more</Button></DrawerTrigger>
            <RestaurantInfoDrawer restaurant={restaurant} />
          </Drawer> : null}
        </div> : null}

        {menuImages.length > 0 ? <section aria-label="Restaurant menu photos" className="mt-4">
          <div className="mb-3 flex items-center gap-2">
            <ImageIcon className="size-4 text-muted-foreground" aria-hidden="true" />
            <h2 className="text-xl font-bold tracking-tight sm:text-2xl">Menu photos</h2>
          </div>
          <div className="flex gap-3 overflow-x-auto pb-2 [scrollbar-width:thin]">
            {menuImages.map((image, index) => <button
              key={`${image}-${index}`}
              type="button"
              onClick={() => openMenuImage(index)}
              aria-label={`View menu photo ${index + 1}`}
              className="relative aspect-[4/3] w-40 shrink-0 overflow-hidden rounded-xl border bg-muted text-left outline-none transition hover:border-primary focus-visible:ring-2 focus-visible:ring-ring sm:w-48"
            >
              <Image src={image} alt={`${restaurant.restaurantName} menu photo ${index + 1}`} fill sizes="(min-width: 640px) 192px, 160px" className="object-cover" />
            </button>)}
          </div>
          <Dialog open={selectedMenuImageIndex !== null} onOpenChange={(open) => { if (!open) { setSelectedMenuImageIndex(null); setMenuImageZoom(1); } }}>
            <DialogContent
              className="h-[min(90svh,900px)] w-[min(96vw,1100px)] max-w-none gap-0 overflow-hidden rounded-2xl border border-border bg-background p-0 text-foreground shadow-xl"
              onKeyDown={(event) => {
                if (event.key === "ArrowLeft") moveMenuImage(-1);
                if (event.key === "ArrowRight") moveMenuImage(1);
              }}
              showCloseButton={false}
            >
              <DialogTitle className="sr-only">{restaurant.restaurantName} menu photo</DialogTitle>
              {selectedMenuImage ? <>
                <div className="absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-3 border-b border-border bg-background px-3 py-2 sm:px-4">
                  <div><p className="text-sm font-semibold">Menu photo</p><p className="text-xs text-muted-foreground">{selectedMenuImageIndex! + 1} of {menuImages.length}</p></div>
                  <div className="flex items-center gap-1.5">
                    <Button type="button" variant="ghost" size="icon" aria-label="Zoom out" disabled={menuImageZoom <= 1} onClick={() => setMenuImageZoom((zoom) => Math.max(1, zoom - 0.5))} className="size-9 text-foreground hover:bg-muted"><ZoomOut className="size-5" /></Button>
                    <Button type="button" variant="ghost" size="icon" aria-label="Reset zoom" disabled={menuImageZoom === 1} onClick={() => setMenuImageZoom(1)} className="size-9 text-foreground hover:bg-muted"><RotateCcw className="size-4" /></Button>
                    <Button type="button" variant="ghost" size="icon" aria-label="Zoom in" disabled={menuImageZoom >= 3} onClick={() => setMenuImageZoom((zoom) => Math.min(3, zoom + 0.5))} className="size-9 text-foreground hover:bg-muted"><ZoomIn className="size-5" /></Button>
                    <DialogClose asChild><Button type="button" variant="ghost" size="icon" aria-label="Close gallery" className="ml-1 size-9 text-foreground hover:bg-muted"><X className="size-5" /></Button></DialogClose>
                  </div>
                </div>
                <div
                  ref={menuImageFrameRef}
                  className={`absolute inset-0 overflow-auto bg-muted/20 px-2 pb-12 pt-16 sm:px-12 ${menuImageZoom > 1 ? "touch-pan-x touch-pan-y" : "touch-pan-y"}`}
                  onPointerDown={handleMenuImagePointerDown}
                  onPointerUp={handleMenuImagePointerUp}
                  onPointerCancel={() => { menuImageSwipeRef.current = null; }}
                  onDoubleClick={() => setMenuImageZoom((zoom) => zoom === 1 ? 2 : 1)}
                >
                  <div className="relative mx-auto" style={{ width: Math.max(imageFrameWidth, renderedImageWidth), height: Math.max(imageFrameHeight, renderedImageHeight) }}>
                    <Image
                      src={selectedMenuImage}
                      alt={`${restaurant.restaurantName} menu photo ${selectedMenuImageIndex! + 1}`}
                      width={1800}
                      height={1400}
                      priority
                      draggable={false}
                      onLoad={(event) => setMenuImageNaturalSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
                      style={{ width: renderedImageWidth, height: renderedImageHeight }}
                      className="pointer-events-none absolute left-1/2 top-1/2 max-w-none -translate-x-1/2 -translate-y-1/2 select-none object-contain"
                    />
                  </div>
                </div>
                <p className="pointer-events-none absolute bottom-2 left-1/2 z-20 -translate-x-1/2 rounded-full border border-border bg-background/90 px-3 py-1 text-xs text-muted-foreground shadow-sm">{menuImages.length > 1 ? "Swipe to browse · drag to move when zoomed" : "Drag to move when zoomed · double-click to zoom"}</p>
                {menuImages.length > 1 ? <>
                  <Button type="button" variant="outline" size="icon" aria-label="Previous menu photo" onClick={() => moveMenuImage(-1)} className="absolute left-2 top-1/2 z-20 size-10 -translate-y-1/2 rounded-full border-border bg-background/95 text-foreground shadow-md hover:bg-muted sm:left-3"><ChevronLeft className="size-5" /></Button>
                  <Button type="button" variant="outline" size="icon" aria-label="Next menu photo" onClick={() => moveMenuImage(1)} className="absolute right-2 top-1/2 z-20 size-10 -translate-y-1/2 rounded-full border-border bg-background/95 text-foreground shadow-md hover:bg-muted sm:right-3"><ChevronRight className="size-5" /></Button>
                </> : null}
              </> : null}
            </DialogContent>
          </Dialog>
        </section> : null}
      </div>
    </header>
  );
}

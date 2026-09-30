"use client";

import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { Clock3, Filter, LocateFixed, Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Drawer, DrawerContent, DrawerDescription, DrawerFooter, DrawerHeader, DrawerTitle, DrawerTrigger } from "@/components/ui/drawer";
import { Separator } from "@/components/ui/separator";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import type { CityMenuSmartFilters, CityMenuSmartOptions, CityMenuSort } from "@/lib/storefront/city-menu-types";

const EMPTY_FILTERS: CityMenuSmartFilters = {
  product: { spicy: false, sweet: false, vegetarian: false, drinks: false, featured: false, popular: false, isNew: false },
  fulfillment: { delivery: false, pickup: false, dineIn: false },
  availability: { openNow: false },
  location: { nearMe: false },
};

type Coordinates = { latitude: number; longitude: number };
const LOCATION_STORAGE_KEY = "city-menu-smart-search-location";

function validCoordinates(value: unknown): Coordinates | null {
  if (typeof value !== "object" || value === null || !("latitude" in value) || !("longitude" in value)) return null;
  const { latitude, longitude } = value;
  return typeof latitude === "number" && Number.isFinite(latitude) && latitude >= -90 && latitude <= 90
    && typeof longitude === "number" && Number.isFinite(longitude) && longitude >= -180 && longitude <= 180
    ? { latitude, longitude }
    : null;
}

export function getSessionMenuCoordinates(citySlug: string): Coordinates | null {
  try {
    const stored: unknown = JSON.parse(sessionStorage.getItem(`${LOCATION_STORAGE_KEY}:${citySlug}`) ?? "null");
    return validCoordinates(stored);
  } catch {
    return null;
  }
}

function SmartSearchFields({
  filters,
  setFilters,
  sort,
  setSort,
  options,
  showSort = true,
  citySlug,
  locationMessage,
  setLocationMessage,
}: {
  filters: CityMenuSmartFilters;
  setFilters: Dispatch<SetStateAction<CityMenuSmartFilters>>;
  sort: CityMenuSort;
  setSort: (sort: CityMenuSort) => void;
  options: CityMenuSmartOptions;
  showSort?: boolean;
  citySlug: string;
  locationMessage: string | null;
  setLocationMessage: (message: string | null) => void;
}) {
  const updateProduct = (key: keyof CityMenuSmartFilters["product"], checked: boolean) => setFilters((current) => ({ ...current, product: { ...current.product, [key]: checked } }));
  const updateFulfillment = (key: keyof CityMenuSmartFilters["fulfillment"], checked: boolean) => setFilters((current) => ({ ...current, fulfillment: { ...current.fulfillment, [key]: checked } }));

  const setNearMe = (checked: boolean) => {
    if (!checked) {
      setFilters((current) => ({ ...current, location: { nearMe: false } }));
      setLocationMessage(null);
      return;
    }
    const stored = getSessionMenuCoordinates(citySlug);
    if (stored) {
      setFilters((current) => ({ ...current, location: { nearMe: true, ...stored } }));
      setLocationMessage(null);
      return;
    }
    if (!navigator.geolocation) {
      setLocationMessage("Location is not available in this browser.");
      return;
    }
    setLocationMessage("Finding your location…");
    navigator.geolocation.getCurrentPosition((position) => {
      const coordinates = { latitude: position.coords.latitude, longitude: position.coords.longitude };
      try { sessionStorage.setItem(`${LOCATION_STORAGE_KEY}:${citySlug}`, JSON.stringify(coordinates)); } catch { /* Session storage is an optional location cache. */ }
      setFilters((current) => ({ ...current, location: { nearMe: true, ...coordinates } }));
      setLocationMessage(null);
    }, (error) => {
      setLocationMessage(error.code === error.PERMISSION_DENIED ? "Location permission was denied. You can allow it in your browser settings and try again." : "Couldn’t get your location. Please try again.");
    }, { enableHighAccuracy: false, maximumAge: 60_000, timeout: 10_000 });
  };

  const productOptions: { key: keyof CityMenuSmartFilters["product"]; label: string }[] = [
    { key: "spicy", label: "Spicy" },
    { key: "sweet", label: "Sweet" },
    { key: "vegetarian", label: "Vegetarian" },
    { key: "drinks", label: "Drinks" },
    { key: "featured", label: "Featured" },
    { key: "popular", label: "Popular" },
    { key: "isNew", label: "New" },
  ];
  const fulfillmentOptions: { key: keyof CityMenuSmartFilters["fulfillment"]; label: string }[] = [
    { key: "delivery", label: "Delivery" },
    { key: "pickup", label: "Pickup" },
    { key: "dineIn", label: "Dine-in" },
  ];

  return <div className="space-y-5 px-4 py-4 sm:px-5">
    {showSort ? <fieldset className="space-y-2">
      <legend className="mb-1 text-sm font-bold">Sort results</legend>
      <RadioGroup value={sort} onValueChange={(value) => setSort(value === "top-rated" ? "top-rated" : "recommended")} className="grid grid-cols-2 gap-2">
        <label htmlFor="city-menu-sort-recommended" className="flex min-h-10 cursor-pointer items-center gap-2 rounded-md border border-border/70 px-3 text-sm hover:bg-muted/60">
          <RadioGroupItem id="city-menu-sort-recommended" value="recommended" /><span>Recommended</span>
        </label>
        <label htmlFor="city-menu-sort-top-rated" className="flex min-h-10 cursor-pointer items-center gap-2 rounded-md border border-border/70 px-3 text-sm hover:bg-muted/60">
          <RadioGroupItem id="city-menu-sort-top-rated" value="top-rated" /><Star className="size-4 text-amber-500" aria-hidden="true" /><span>Top rated</span>
        </label>
      </RadioGroup>
    </fieldset> : null}

    {showSort ? <Separator /> : null}

    {productOptions.some(({ key }) => options[key]) ? <fieldset className="space-y-2">
      <legend className="mb-1 text-sm font-bold">What are you in the mood for?</legend>
      <div className="grid grid-cols-2 gap-x-3 gap-y-1 sm:grid-cols-3">
        {productOptions.filter(({ key }) => options[key]).map(({ key, label }) => <label key={key} className="flex min-h-10 cursor-pointer items-center gap-2 rounded-md px-1 text-sm hover:bg-muted/60">
          <Checkbox checked={filters.product[key]} onCheckedChange={(checked) => updateProduct(key, checked === true)} />
          <span>{label}</span>
        </label>)}
      </div>
    </fieldset> : null}

    <Separator />

    <fieldset className="space-y-2">
      <legend className="mb-1 text-sm font-bold">How do you want it?</legend>
      <div className="grid grid-cols-2 gap-x-3 gap-y-1 sm:grid-cols-3">
        {fulfillmentOptions.map(({ key, label }) => <label key={key} className="flex min-h-10 cursor-pointer items-center gap-2 rounded-md px-1 text-sm hover:bg-muted/60">
          <Checkbox checked={filters.fulfillment[key]} onCheckedChange={(checked) => updateFulfillment(key, checked === true)} />
          <span>{label}</span>
        </label>)}
      </div>
      <p className="text-xs text-muted-foreground">If you choose more than one, restaurants offering any selected service are included.</p>
    </fieldset>

    <Separator />

    <fieldset className="space-y-2">
      <legend className="mb-1 text-sm font-bold">Availability and location</legend>
      <label className="flex min-h-10 cursor-pointer items-center gap-2 rounded-md px-1 text-sm hover:bg-muted/60">
        <Checkbox checked={filters.availability.openNow} onCheckedChange={(checked) => setFilters((current) => ({ ...current, availability: { openNow: checked === true } }))} />
        <Clock3 className="size-4 text-muted-foreground" aria-hidden="true" />
        <span>Open now</span>
      </label>
      <label className="flex min-h-10 cursor-pointer items-center gap-2 rounded-md px-1 text-sm hover:bg-muted/60">
        <Checkbox checked={filters.location.nearMe} onCheckedChange={(checked) => setNearMe(checked === true)} />
        <LocateFixed className="size-4 text-muted-foreground" aria-hidden="true" />
        <span>Near me</span>
      </label>
      {locationMessage ? <p role="status" className="text-xs text-muted-foreground">{locationMessage}</p> : null}
    </fieldset>
  </div>;
}

export function SmartSearchPanel({
  citySlug,
  activeFilters,
  activeSort,
  options,
  showSort = true,
  activeCount,
  onApply,
}: {
  citySlug: string;
  activeFilters: CityMenuSmartFilters;
  activeSort: CityMenuSort;
  options: CityMenuSmartOptions;
  showSort?: boolean;
  activeCount: number;
  onApply: (filters: CityMenuSmartFilters, sort: CityMenuSort) => void;
}) {
  const [open, setOpen] = useState(false);
  const [isDesktop, setIsDesktop] = useState(false);
  const [draft, setDraft] = useState(activeFilters);
  const [draftSort, setDraftSort] = useState<CityMenuSort>(activeSort);
  const [locationMessage, setLocationMessage] = useState<string | null>(null);

  useEffect(() => {
    const media = window.matchMedia("(min-width: 768px)");
    const update = () => setIsDesktop(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      const storedCoordinates = activeFilters.location.nearMe
        && activeFilters.location.latitude === undefined
        ? getSessionMenuCoordinates(citySlug)
        : null;
      setDraft(storedCoordinates
        ? { ...activeFilters, location: { nearMe: true, ...storedCoordinates } }
        : activeFilters);
      setDraftSort(activeSort);
      setLocationMessage(null);
    }
    setOpen(nextOpen);
  };
  const resetDraft = () => {
    setDraft(EMPTY_FILTERS);
    setDraftSort("recommended");
    setLocationMessage(null);
  };
  const applyDraft = () => {
    onApply(draft, draftSort);
    setOpen(false);
  };

  const trigger = <Button type="button" variant={activeCount > 0 ? "default" : "outline"} className={`h-10 shrink-0 rounded-full px-3 ${activeCount > 0 ? "text-white hover:text-white" : ""}`} aria-label="Open Smart Search filters">
    <Filter className="size-4" /><span>Smart Search</span>{activeCount > 0 ? <Badge variant="secondary" className="ml-0.5 h-5 min-w-5 justify-center rounded-full px-1 text-[10px]">{activeCount}</Badge> : null}
  </Button>;
  const fields = <SmartSearchFields filters={draft} setFilters={setDraft} sort={draftSort} setSort={setDraftSort} options={options} citySlug={citySlug} locationMessage={locationMessage} setLocationMessage={setLocationMessage} showSort={showSort} />;
  const footer = <div className="flex gap-2 border-t border-border/60 p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
    <Button type="button" variant="outline" className="flex-1 rounded-full" onClick={resetDraft}>Reset</Button>
    <Button type="button" className="flex-1 rounded-full" onClick={applyDraft}>Show results</Button>
  </div>;

  return <>
    {isDesktop ? <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="flex max-h-[min(80dvh,44rem)] max-w-lg flex-col gap-0 overflow-hidden p-0" showCloseButton>
        <DialogHeader className="shrink-0 border-b px-5 py-4 pr-12 text-left">
          <DialogTitle className="text-lg font-bold">Smart Search</DialogTitle>
          <DialogDescription>Choose a few preferences, then apply them together.</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto">{fields}</div>
        <DialogFooter className="shrink-0">{footer}</DialogFooter>
      </DialogContent>
    </Dialog> : <Drawer open={open} onOpenChange={handleOpenChange}>
      <DrawerTrigger asChild>{trigger}</DrawerTrigger>
      <DrawerContent className="flex max-h-[85dvh] min-h-[55dvh] flex-col overflow-hidden rounded-t-2xl p-0">
        <DrawerHeader className="shrink-0 border-b px-5 py-3 pr-12 text-left">
          <DrawerTitle className="text-lg font-bold">Smart Search</DrawerTitle>
          <DrawerDescription>Choose a few preferences, then apply them together.</DrawerDescription>
        </DrawerHeader>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{fields}</div>
        <DrawerFooter className="mt-0 shrink-0 p-0">{footer}</DrawerFooter>
      </DrawerContent>
    </Drawer>}
  </>;
}

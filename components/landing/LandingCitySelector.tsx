"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, LoaderCircle, MapPin, Navigation, Search } from "lucide-react";
import { toast } from "sonner";
import { findCityByLocation } from "@/server/actions/storefront";
import { useIsMobile } from "@/hooks/use-mobile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";

interface SupportedCity {
  slug: string;
  name: string;
}

const LANDING_CITY_CONTEXT_KEY = "eats-landing-location-v1";

function rememberLandingCity(citySlug: string, coordinates?: { latitude: number; longitude: number }) {
  try {
    sessionStorage.setItem(LANDING_CITY_CONTEXT_KEY, JSON.stringify({ citySlug, ...coordinates }));
  } catch {
    // Session storage is an enhancement; city selection should still navigate if unavailable.
  }
}

function CityOptions({
  cities,
  query,
  onQueryChange,
  onSelect,
  isLocating,
  onUseLocation,
}: {
  cities: SupportedCity[];
  query: string;
  onQueryChange: (value: string) => void;
  onSelect: (city: SupportedCity) => void;
  isLocating: boolean;
  onUseLocation: () => void;
}) {
  const filteredCities = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    if (!normalizedQuery) return cities;
    return cities.filter((city) => `${city.name} ${city.slug}`.toLocaleLowerCase().includes(normalizedQuery));
  }, [cities, query]);

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder="Search supported cities"
          aria-label="Search supported cities"
          className="h-11 pl-9"
        />
      </div>

      <div className="max-h-64 space-y-1 overflow-y-auto" aria-label="Supported cities">
        {filteredCities.length ? filteredCities.map((city) => (
          <Button
            key={city.slug}
            type="button"
            variant="ghost"
            onClick={() => onSelect(city)}
            className="h-11 w-full justify-start gap-3 px-3 text-left"
          >
            <MapPin className="size-4 shrink-0 text-primary" aria-hidden="true" />
            <span className="truncate">{city.name}</span>
          </Button>
        )) : (
          <p className="px-3 py-5 text-center text-sm text-muted-foreground" role="status">
            {cities.length ? "No supported city matches that search." : "No city marketplaces are available yet."}
          </p>
        )}
      </div>

      {cities.length ? (
        <Button type="button" variant="outline" disabled={isLocating} onClick={onUseLocation} className="h-11 w-full justify-start gap-2">
          {isLocating ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <Navigation className="size-4" aria-hidden="true" />}
          {isLocating ? "Finding your city…" : "Use my location"}
        </Button>
      ) : null}
    </div>
  );
}

export function LandingCitySelector({ cities }: { cities: SupportedCity[] }) {
  const router = useRouter();
  const isMobile = useIsMobile();
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [isLocating, setIsLocating] = useState(false);

  const selectCity = (city: SupportedCity) => {
    rememberLandingCity(city.slug);
    setIsOpen(false);
    router.push(`/${encodeURIComponent(city.slug)}`);
  };

  const useCurrentLocation = () => {
    if (!navigator.geolocation) {
      toast.error("Location isn’t available in this browser. Choose a city from the list instead.");
      return;
    }

    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        try {
          const result = await findCityByLocation(coords.latitude, coords.longitude);
          if (result.success && result.citySlug) {
            rememberLandingCity(result.citySlug, { latitude: coords.latitude, longitude: coords.longitude });
            setIsOpen(false);
            router.push(`/${encodeURIComponent(result.citySlug)}?lat=${coords.latitude}&lng=${coords.longitude}`);
          } else {
            toast.error(result.error || "We couldn’t find an Eats city near this location.");
          }
        } catch {
          toast.error("We couldn’t find your city. Choose one from the list instead.");
        } finally {
          setIsLocating(false);
        }
      },
      (error) => {
        const message = error.code === error.PERMISSION_DENIED
          ? "Location permission was denied. Choose a city from the list instead."
          : error.code === error.TIMEOUT
            ? "Location lookup timed out. Choose a city from the list instead."
            : "We couldn’t read your location. Choose a city from the list instead.";
        toast.error(message);
        setIsLocating(false);
      },
      { enableHighAccuracy: false, maximumAge: 60_000, timeout: 10_000 },
    );
  };

  const options = (
    <CityOptions
      cities={cities}
      query={query}
      onQueryChange={setQuery}
      onSelect={selectCity}
      isLocating={isLocating}
      onUseLocation={useCurrentLocation}
    />
  );

  return (
    <div id="find-food" data-eats-guide="city" className="w-full scroll-mt-24">

      <Button
        type="button"
        variant="outline"
        onClick={() => setIsOpen(true)}
        disabled={cities.length === 0}
        aria-haspopup="dialog"
        className="group h-auto min-h-[4.5rem] w-full justify-between gap-3 rounded-lg border border-primary/15 bg-background px-3 py-2.5 text-left text-foreground shadow-[0_10px_28px_rgba(0,0,0,.18)] transition duration-200 hover:-translate-y-0.5 hover:bg-background focus-visible:ring-2 focus-visible:ring-background focus-visible:ring-offset-2 focus-visible:ring-offset-primary sm:min-h-[5rem] sm:gap-4 sm:px-4 sm:py-3"
      >
        <span className="flex min-w-0 items-center gap-3 sm:gap-4">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary sm:size-11">
            <MapPin className="size-5 sm:size-[1.35rem]" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block text-[10px] font-extrabold uppercase tracking-[.16em] text-muted-foreground sm:text-xs">Start with your city</span>
            <span className="mt-0.5 block truncate text-sm font-bold sm:text-base">Where are you craving?</span>
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-2 rounded-md bg-primary px-3.5 py-3 !text-white shadow-sm shadow-primary/25 transition group-hover:brightness-95 sm:gap-2.5 sm:px-5">
          <Search className="size-4 text-white" aria-hidden="true" />
          <span className="text-sm font-bold text-white">Explore</span>
          <ArrowRight className="size-4 text-white transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </span>
      </Button>

      <Drawer open={isOpen && isMobile} onOpenChange={setIsOpen}>
        <DrawerContent className="max-h-[85dvh] rounded-t-2xl px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <DrawerHeader className="px-0 text-left">
            <DrawerTitle className="text-lg font-bold">Choose your city</DrawerTitle>
            <DrawerDescription>Pick a city to see its restaurants, food, and deals.</DrawerDescription>
          </DrawerHeader>
          {options}
        </DrawerContent>
      </Drawer>

      <Dialog open={isOpen && !isMobile} onOpenChange={setIsOpen}>
        <DialogContent className="gap-5 rounded-xl p-6 sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold">Choose your city</DialogTitle>
            <DialogDescription>Pick a city to see its restaurants, food, and deals.</DialogDescription>
          </DialogHeader>
          {options}
        </DialogContent>
      </Dialog>
    </div>
  );
}

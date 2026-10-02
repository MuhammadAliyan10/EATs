"use client";

import React, { useEffect, useState } from "react";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Menu } from "lucide-react";
import { IconBucket } from "@tabler/icons-react";
import { useCartStore } from "@/lib/store/cart-store";
import { usePathname } from "next/navigation";
import { isRestaurantStorefrontPath } from "@/lib/storefront/is-restaurant-storefront-path";
import { StorefrontSidebarContent } from "@/components/storefront/layout/StorefrontSidebarContent";

interface CityNavbarProps {
  citySlug: string;
}

export function CityNavbar({ citySlug }: CityNavbarProps) {
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  const [isCartHydrated, setIsCartHydrated] = useState(false);
  const totalItems = useCartStore((state) => state.getTotalItems());
  const setCartOpen = useCartStore((state) => state.setCartOpen);

  useEffect(() => {
    const markCartHydrated = () => setIsCartHydrated(true);
    if (useCartStore.persist.hasHydrated()) markCartHydrated();
    return useCartStore.persist.onFinishHydration(markCartHydrated);
  }, []);

  if (pathname === `/${citySlug}/checkout` || isRestaurantStorefrontPath(pathname, citySlug)) return null;

  const formattedCity = citySlug.replaceAll("-", " ").trim();
  const eatsMatch = formattedCity.match(/^(.*?)\s*eats$/i);
  const cityPrefix = (eatsMatch ? eatsMatch[1] : formattedCity).trim();
  const cityName = cityPrefix.replaceAll("-", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());

  return (
    <header className="sticky top-0 z-50 grid h-16 w-full grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-center border-b border-border/50 bg-card/95 px-4 shadow-sm backdrop-blur-md md:h-[4.5rem]">
      {/* Left: Sidebar Trigger */}
      <Sheet open={isOpen} onOpenChange={setIsOpen}>
        <SheetTrigger asChild>
          <Button variant="ghost" size="icon" aria-label="Open navigation" className="size-11 shrink-0 text-primary hover:bg-primary/10 hover:text-primary">
            <Menu className="size-6 text-black" stroke="currentColor" strokeWidth={2} aria-hidden="true" />
            <span className="sr-only">Open menu</span>
          </Button>
        </SheetTrigger>
        <SheetContent side="left" className="w-[min(22rem,88vw)] border-r-border/50 p-0">
          <StorefrontSidebarContent citySlug={citySlug} cityName={cityName} />
        </SheetContent>
      </Sheet>

      {/* Center: City Title */}
      <div className="flex min-w-0 justify-center">
        <h1 aria-label={`${cityName} Eats`} className="inline-flex items-center gap-1 whitespace-nowrap font-bold text-lg capitalize tracking-tight text-foreground md:gap-1.5 md:text-xl">
          <span className="leading-none">{cityPrefix}</span>
          <span className="inline-flex items-center">
            <span className="font-signature text-[28px] font-normal leading-none text-primary md:text-[30px]">Eats</span>
          </span>
        </h1>
      </div>

      {/* Right: Basket */}
      <div className="flex shrink-0 items-center justify-end">
        <Button 
          variant="ghost" 
          size="icon" 
          aria-label="Open bucket"
          className="relative size-11 shrink-0 text-primary hover:bg-primary/10 hover:text-primary"
          onClick={() => setCartOpen(true)}
        >
          <IconBucket className="size-6 text-black" color="currentColor" stroke={2} aria-hidden="true" />
          {isCartHydrated && totalItems > 0 && (
            <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full border border-primary/20 bg-background px-1 text-[10px] font-bold text-primary shadow-sm">
              {totalItems > 99 ? "99+" : totalItems}
            </span>
          )}
          <span className="sr-only">Bucket</span>
        </Button>
      </div>
    </header>
  );
}

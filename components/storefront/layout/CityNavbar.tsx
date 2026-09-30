"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Sheet, SheetContent, SheetTrigger, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Search, Receipt, MapPin, Globe, User, Home, Menu } from "lucide-react";
import { IconBucket } from "@tabler/icons-react";
import { useCartStore } from "@/lib/store/cart-store";
import { usePathname } from "next/navigation";
import { isRestaurantStorefrontPath } from "@/lib/storefront/is-restaurant-storefront-path";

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

  if (isRestaurantStorefrontPath(pathname, citySlug)) return null;

  const formattedCity = citySlug.replace("-", " ");
  const eatsMatch = formattedCity.match(/^(.*?)(eats)$/i);
  const cityPrefix = eatsMatch ? eatsMatch[1] : formattedCity;
  const hasEatsSuffix = !!eatsMatch;

  return (
    <header className="sticky top-0 z-50 w-full h-14 md:h-16 bg-background/80 backdrop-blur-md border-b border-border/50 flex items-center justify-between px-4">
      {/* Left: Sidebar Trigger */}
      <Sheet open={isOpen} onOpenChange={setIsOpen}>
        <SheetTrigger asChild>
          <Button variant="ghost" size="icon" className="text-foreground shrink-0">
            <Menu size={26} strokeWidth={2} />
            <span className="sr-only">Open menu</span>
          </Button>
        </SheetTrigger>
        <SheetContent side="left" className="w-[85vw] sm:w-[350px] p-0 flex flex-col border-r-border/50">
          {/* Header */}
          <div className="p-6 bg-muted/30 border-b border-border/50">
            <SheetHeader className="text-left mb-6">
              <SheetTitle className="flex items-center gap-2">
                <span className="font-signature font-normal text-4xl text-primary">Eats</span>
              </SheetTitle>
            </SheetHeader>
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center text-primary">
                <User size={24} />
              </div>
              <div>
                <p className="font-bold text-lg leading-none">Guest User</p>
                <Link href="#" onClick={() => setIsOpen(false)} className="text-sm font-medium text-primary hover:underline">
                  Sign In / Register
                </Link>
              </div>
            </div>
          </div>

          {/* Navigation Links */}
          <nav className="flex-1 overflow-y-auto py-4 flex flex-col px-4 space-y-1">
            <Link 
              href="/" 
              onClick={() => setIsOpen(false)}
              className="flex items-center gap-4 py-3 px-2 rounded-xl hover:bg-muted font-bold text-zinc-700 transition-colors"
            >
              <div className="h-10 w-10 rounded-full bg-zinc-100 flex items-center justify-center shrink-0">
                <Home className="h-5 w-5 text-zinc-900" />
              </div>
              <span className="text-lg">Home</span>
            </Link>
            
            <Link 
              href="#" 
              onClick={() => setIsOpen(false)}
              className="flex items-center gap-4 py-3 px-2 rounded-xl hover:bg-muted font-bold text-zinc-700 transition-colors"
            >
              <div className="h-10 w-10 rounded-full bg-zinc-100 flex items-center justify-center shrink-0">
                <Receipt className="h-5 w-5 text-zinc-900" />
              </div>
              <span className="text-lg">My Orders</span>
            </Link>
            
            <Link 
              href="#" 
              onClick={() => setIsOpen(false)}
              className="flex items-center gap-4 py-3 px-2 rounded-xl hover:bg-muted font-bold text-zinc-700 transition-colors"
            >
              <div className="h-10 w-10 rounded-full bg-zinc-100 flex items-center justify-center shrink-0">
                <MapPin className="h-5 w-5 text-zinc-900" />
              </div>
              <span className="text-lg">Saved Addresses</span>
            </Link>
            
            <Link 
              href="#" 
              onClick={() => setIsOpen(false)}
              className="flex items-center gap-4 py-3 px-2 rounded-xl hover:bg-muted font-bold text-zinc-700 transition-colors"
            >
              <div className="h-10 w-10 rounded-full bg-zinc-100 flex items-center justify-center shrink-0">
                <Globe className="h-5 w-5 text-zinc-900" />
              </div>
              <span className="text-lg">Language / Settings</span>
            </Link>
          </nav>

          {/* Footer Area */}
          <div className="p-6 border-t border-border/50 bg-zinc-50">
            <Link 
              href="/partner" 
              onClick={() => setIsOpen(false)}
              className="text-sm font-semibold text-zinc-500 hover:text-zinc-900 transition-colors flex items-center gap-2"
            >
              Add your restaurant
            </Link>
          </div>
        </SheetContent>
      </Sheet>

      {/* Center: City Title */}
      <div className="flex-1 flex justify-center">
        <h1 className="font-bold text-lg md:text-xl tracking-tight capitalize text-foreground flex items-center whitespace-nowrap">
          {cityPrefix}
          {hasEatsSuffix && (
            <span className="flex items-center">
              <span className="font-signature font-normal text-[28px] translate-y-1 text-primary">Eats</span>
            </span>
          )}
        </h1>
      </div>

      {/* Right: Actions */}
      <div className="flex items-center shrink-0">
        <Button variant="ghost" size="icon" className="text-foreground shrink-0" asChild>
          <Link href={`/${citySlug}/search`}>
            <Search size={26} strokeWidth={2} />
            <span className="sr-only">Search</span>
          </Link>
        </Button>
        <Button 
          variant="ghost" 
          size="icon" 
          className="relative text-foreground shrink-0" 
          onClick={() => setCartOpen(true)}
        >
          <IconBucket size={26} stroke={2} />
          {isCartHydrated && totalItems > 0 && (
            <span className="absolute -top-1 -right-1 h-5 w-5 rounded-full bg-primary text-[10px] font-bold text-primary-foreground flex items-center justify-center shadow-sm">
              {totalItems > 99 ? "99+" : totalItems}
            </span>
          )}
          <span className="sr-only">Bucket</span>
        </Button>
      </div>
    </header>
  );
}

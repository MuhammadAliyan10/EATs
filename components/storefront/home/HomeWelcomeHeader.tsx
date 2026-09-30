"use client";

import { useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { Menu, Search, ShoppingBag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { useCartStore } from "@/lib/store/cart-store";
import { StorefrontSidebarContent } from "@/components/storefront/layout/StorefrontSidebarContent";

const subscribeToNothing = () => () => {};

function formatCityName(citySlug: string): string {
  return citySlug.replace(/eats$/i, "").replaceAll("-", " ").replace(/\b\w/g, (letter) => letter.toUpperCase()).trim();
}

function getGreeting(): string {
  const hour = new Date().getHours();
  return hour >= 5 && hour < 12 ? "Good morning" : hour >= 12 && hour < 17 ? "Good afternoon" : "Good evening";
}

export function HomeWelcomeHeader({ citySlug }: { citySlug: string }) {
  const router = useRouter();
  const mounted = useSyncExternalStore(subscribeToNothing, () => true, () => false);
  const itemCount = useCartStore((state) => state.items.reduce((count, item) => count + item.quantity, 0));
  const setCartOpen = useCartStore((state) => state.setCartOpen);
  const greeting = mounted ? getGreeting() : "Good morning";

  const submitSearch = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const query = String(formData.get("search") ?? "").trim();
    if (query) router.push(`/${citySlug}/menu?search=${encodeURIComponent(query)}`);
  };

  return (
    <section className="w-full bg-zinc-100 px-2 pb-3 pt-2 sm:px-6 sm:pb-5 sm:pt-4">
      <div className="mx-auto max-w-7xl rounded-2xl bg-white px-4 py-4 shadow-sm sm:rounded-[2rem] sm:px-10 sm:py-7">
        <div className="grid grid-cols-[3rem_minmax(0,1fr)_3rem] items-center gap-3 sm:grid-cols-[4rem_minmax(0,1fr)_4rem] sm:gap-5">
          <Sheet>
            <SheetTrigger asChild>
              <Button type="button" variant="secondary" size="icon" aria-label="Open navigation" className="size-12 rounded-full bg-primary/10 text-primary hover:bg-primary/15 sm:size-16">
                <Menu className="size-6" aria-hidden="true" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-[min(22rem,88vw)] border-r-border/50 p-0">
              <StorefrontSidebarContent citySlug={citySlug} cityName={formatCityName(citySlug)} />
            </SheetContent>
          </Sheet>

          <div className="min-w-0 text-left">
            <span className="block text-[10px] font-bold uppercase tracking-[0.14em] text-primary sm:text-sm">Deliver to</span>
            <span className="mt-0.5 block truncate text-base font-semibold text-zinc-700 sm:mt-1 sm:text-xl">{formatCityName(citySlug)}</span>
          </div>

          <Button type="button" onClick={() => setCartOpen(true)} aria-label={`Open bucket${mounted && itemCount ? ` with ${itemCount} items` : ""}`} className="relative size-12 rounded-full bg-primary text-primary-foreground hover:bg-primary/90 sm:size-16">
            <ShoppingBag className="size-6" aria-hidden="true" />
            {mounted && itemCount > 0 ? <span className="absolute -right-1 -top-1 flex size-7 items-center justify-center rounded-full border border-primary/20 bg-background text-sm font-bold text-primary shadow-sm">{itemCount > 99 ? "99+" : itemCount}</span> : null}
          </Button>
        </div>

        <h1 className="mt-4 text-xl font-medium tracking-tight text-zinc-900 sm:mt-7 sm:text-3xl">{greeting}</h1>
        <form onSubmit={submitSearch} className="relative mt-3 sm:mt-5">
          <Search className="pointer-events-none absolute left-5 top-1/2 size-5 -translate-y-1/2 text-primary" aria-hidden="true" />
          <Input name="search" placeholder="Search dishes, restaurants" aria-label="Search dishes and restaurants" className="h-12 rounded-xl border-0 bg-zinc-100 pl-12 pr-4 text-sm shadow-none placeholder:text-zinc-500 focus-visible:ring-2 focus-visible:ring-primary/30 sm:h-16 sm:rounded-2xl sm:pl-14 sm:text-base" />
        </form>
      </div>
    </section>
  );
}

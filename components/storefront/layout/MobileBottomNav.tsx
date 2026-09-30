"use client";

import React, { useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Utensils, Tags, ClipboardCheck, Store } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { isRestaurantStorefrontPath } from "@/lib/storefront/is-restaurant-storefront-path";

interface MobileBottomNavProps {
  citySlug: string;
}

function subscribeToHashChange(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

const getHashSnapshot = () => window.location.hash;
const getServerHashSnapshot = () => "";

export function MobileBottomNav({ citySlug }: MobileBottomNavProps) {
  const pathname = usePathname();
  const currentHash = useSyncExternalStore(subscribeToHashChange, getHashSnapshot, getServerHashSnapshot);
  const basePath = `/${citySlug}`;
  const normalizedPath = pathname.replace(/\/+$/, "") || "/";
  const isCityHome = normalizedPath === basePath;
  if (!isCityHome && isRestaurantStorefrontPath(normalizedPath, citySlug)) return null;
  const navItems: { name: string; icon: LucideIcon; href: string; isFeatured?: boolean }[] = [
    {
      name: "Home",
      icon: Home,
      href: basePath,
    },
    {
      name: "Menu",
      icon: Utensils,
      href: `${basePath}/menu`,
    },
    {
      name: "Restaurant",
      icon: Store,
      href: `${basePath}#restaurants`,
      isFeatured: true,
    },
    {
      name: "Deals",
      icon: Tags,
      href: `${basePath}#deals`,
    },
    {
      name: "Track",
      icon: ClipboardCheck,
      href: `${basePath}/track`,
    },
  ];

  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 grid h-[calc(4.5rem+env(safe-area-inset-bottom))] grid-cols-5 items-stretch border-t border-border/70 bg-background/95 px-2 pb-[env(safe-area-inset-bottom)] pt-1 shadow-[0_-8px_24px_-20px_rgba(15,23,42,0.45)] backdrop-blur-xl lg:hidden"
      aria-label="Main navigation"
    >
      {navItems.map((item) => {
        const Icon = item.icon;
        const isHashDestination = item.href.includes("#");
        const isActive = isHashDestination
          ? normalizedPath === basePath && currentHash === item.href.slice(item.href.indexOf("#"))
          : normalizedPath === item.href || (item.name === "Home" && normalizedPath === basePath && currentHash === "");

        if (item.isFeatured) {
          return (
            <Link
              key={item.name}
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              className="flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1 text-center text-primary outline-none transition-transform active:scale-95 focus-visible:ring-2 focus-visible:ring-primary"
            >
              <span className="flex size-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-md shadow-primary/25 ring-1 ring-primary/20">
                <Icon className="size-6" aria-hidden="true" />
              </span>
              <span className="max-w-full truncate text-[10px] font-semibold leading-3">{item.name}</span>
            </Link>
          );
        }

        return (
          <Link
            key={item.name}
            href={item.href}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1 text-center outline-none transition-colors focus-visible:ring-2 focus-visible:ring-primary",
              isActive ? "bg-primary/5 text-primary" : "text-muted-foreground hover:text-primary",
            )}
          >
            <Icon className={cn("size-5 shrink-0", isActive && "stroke-[2.25px]")} aria-hidden="true" />
            <span className={cn("max-w-full truncate text-[10px] leading-3", isActive ? "font-semibold" : "font-medium")}>{item.name}</span>
          </Link>
        );
      })}
    </nav>
  );
}

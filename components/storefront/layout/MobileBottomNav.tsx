"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, LayoutGrid, Flame, Map, Store } from "lucide-react";
import { cn } from "@/lib/utils";
import { isRestaurantStorefrontPath } from "@/lib/storefront/is-restaurant-storefront-path";

interface MobileBottomNavProps {
  citySlug: string;
}

export function MobileBottomNav({ citySlug }: MobileBottomNavProps) {
  const pathname = usePathname();
  if (isRestaurantStorefrontPath(pathname, citySlug)) return null;
  
  const basePath = `/${citySlug}`;

  const navItems = [
    {
      name: "Home",
      icon: Home,
      href: basePath,
    },
    {
      name: "Menu",
      icon: LayoutGrid,
      href: `${basePath}/menu`,
    },
    {
      name: "Deals",
      icon: Flame,
      href: `${basePath}/deals`,
      isElevated: true,
    },
    {
      name: "Track",
      icon: Map,
      href: `${basePath}/track`,
    },
    {
      name: "Restaurants",
      icon: Store,
      href: `${basePath}/restaurants`,
    },
  ];

  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-[100] flex h-[calc(4rem+env(safe-area-inset-bottom))] items-center justify-around border-t border-border/50 bg-background/95 px-2 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg lg:hidden"
      style={{ position: "fixed", insetInline: 0, bottom: 0, zIndex: 100 }}
    >
      {navItems.map((item) => {
        const Icon = item.icon;
        const isActive = pathname === item.href;

        if (item.isElevated) {
          return (
            <div key={item.name} className="relative flex items-center justify-center h-full w-16">
              <Link
                href={item.href}
                className="absolute -top-5 flex flex-col items-center justify-center outline-none group"
              >
                <div className="h-14 w-14 rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/40 flex items-center justify-center active:scale-95 transition-transform hover:-translate-y-1">
                  <Icon className="w-6 h-6" />
                </div>
                <span className={cn(
                  "text-[10px] leading-none mt-1.5 transition-colors font-medium",
                  isActive ? "text-primary font-bold" : "text-muted-foreground group-hover:text-foreground"
                )}>
                  {item.name}
                </span>
              </Link>
            </div>
          );
        }

        return (
          <Link
            key={item.name}
            href={item.href}
            className={cn(
              "flex flex-col items-center justify-center w-16 h-full gap-1 outline-none transition-colors",
              isActive ? "text-primary font-bold" : "text-muted-foreground font-medium hover:text-foreground"
            )}
          >
            <div className="relative">
              <Icon className="w-5 h-5" />
            </div>
            <span className="text-[10px] leading-none">{item.name}</span>
          </Link>
        );
      })}
    </nav>
  );
}

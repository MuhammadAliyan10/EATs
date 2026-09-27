"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, LayoutGrid, Flame, Map, Store } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCartStore } from "@/lib/store/cart-store";

interface MobileBottomNavProps {
  citySlug: string;
}

export function MobileBottomNav({ citySlug }: MobileBottomNavProps) {
  const pathname = usePathname();
  const totalItems = useCartStore((state) => state.getTotalItems());
  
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
    <nav className="fixed bottom-0 left-0 right-0 z-50 flex md:hidden h-16 items-center justify-around px-2 pb-safe bg-background/90 backdrop-blur-lg border-t border-border/50">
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

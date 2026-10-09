"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, Home, MapPinned, Utensils, ClipboardList, Tags, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";
import { SheetClose, SheetTitle } from "@/components/ui/sheet";
import { EatsBrand } from "@/components/branding/EatsBrand";

interface StorefrontSidebarContentProps {
  citySlug: string;
  cityName: string;
}

export function StorefrontSidebarContent({ citySlug, cityName }: StorefrontSidebarContentProps) {
  const pathname = usePathname().replace(/\/+$/, "") || "/";
  const links = [
    { label: "Home", href: `/${citySlug}`, icon: Home },
    { label: "Browse menu", href: `/${citySlug}/menu`, icon: Utensils },
    { label: "Deals", href: `/${citySlug}/deals`, icon: Tags },
    { label: "Track an order", href: `/${citySlug}/track`, icon: ClipboardList },
    { label: "Restaurants nearby", href: `/${citySlug}/restaurants`, icon: MapPinned },
    { label: "Your account", href: "/account", icon: UserRound },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-border/70 bg-muted/30 px-5 pb-5 pt-7">
        <SheetTitle className="flex items-center gap-1 text-left">
          <EatsBrand variant="secondary" width={88} height={34} />
          <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">{cityName}</span>
        </SheetTitle>
        <p className="mt-2 text-sm text-muted-foreground">Find food and manage your orders.</p>
      </div>

      <nav aria-label="Storefront navigation" className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {links.map(({ label, href, icon: Icon }) => {
          // The city home URL is a prefix of every storefront route, so it must
          // match exactly. Other links can remain active on their nested pages.
          const isActive = label === "Home"
            ? pathname === href
            : pathname === href || pathname.startsWith(`${href}/`);

          return (
            <SheetClose asChild key={href}>
              <Link
                href={href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex min-h-12 items-center gap-3 rounded-xl px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isActive ? "bg-primary/10 text-primary" : "text-foreground hover:bg-muted",
                )}
              >
                <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", isActive ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                {label}
              </Link>
            </SheetClose>
          );
        })}
      </nav>

      <div className="border-t border-border/70 p-4">
        <SheetClose asChild>
          <Link href="/partner" className="flex min-h-12 items-center justify-between rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            Add your restaurant <ArrowUpRight className="size-5" aria-hidden="true" />
          </Link>
        </SheetClose>
      </div>
    </div>
  );
}

"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { CustomerNavMenu } from "@/components/storefront/layout/CustomerNavMenu";

const navItems = [
  { name: "Cities", href: "/#find-food" },
  { name: "Discover", href: "/#landing-latest-search-title" },
  { name: "Track order", href: "/account/orders" },
  { name: "For restaurants", href: "/partner" },
];

function isCurrentLandingRoute(pathname: string) {
  return pathname === "/" || pathname === "/partner";
}

export function Navbar({ customer }: { customer: { fullName: string } | null }) {
  const pathname = usePathname();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  if (!isCurrentLandingRoute(pathname)) {
    return null;
  }

  const closeMobileMenu = () => setIsMobileMenuOpen(false);

  return (
    <header className="sticky top-0 z-50 border-b border-border/70 bg-background/95 shadow-sm backdrop-blur supports-[backdrop-filter]:bg-background/85">
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link
          href="/"
          aria-label="Eats home"
          className="flex shrink-0 items-center gap-2 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={closeMobileMenu}
        >
          <Image
            src="/Eats/Logo.png"
            alt=""
            width={36}
            height={36}
            className="size-9 shrink-0 object-contain"
            preload
          />
          <span className="text-xl font-bold tracking-tight text-foreground">Eats</span>
        </Link>

        <nav aria-label="Main navigation" className="hidden items-center gap-1 lg:flex">
          {navItems.map((item) => (
            <Link
              key={item.name}
              href={item.href}
              className="rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {item.name}
            </Link>
          ))}
        </nav>

        <div className="hidden shrink-0 items-center gap-3 lg:flex">
          {customer ? (
            <CustomerNavMenu fullName={customer.fullName} />
          ) : (
            <>
              <Button asChild variant="outline" className="h-11 rounded-full px-6 text-sm font-semibold">
                <Link href="/account/login">Log in</Link>
              </Button>
              <Button asChild className="h-11 rounded-full px-6 text-sm font-bold !text-white shadow-sm">
                <Link href="/account/signup">Sign up</Link>
              </Button>
            </>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2 lg:hidden">
          {customer ? <CustomerNavMenu fullName={customer.fullName} /> : null}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-11 rounded-full"
            aria-label={isMobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={isMobileMenuOpen}
            aria-controls="landing-mobile-navigation"
            onClick={() => setIsMobileMenuOpen((open) => !open)}
          >
            {isMobileMenuOpen ? <X className="size-5" aria-hidden="true" /> : <Menu className="size-5" aria-hidden="true" />}
          </Button>
        </div>
      </div>

      {isMobileMenuOpen ? (
        <nav
          id="landing-mobile-navigation"
          aria-label="Mobile navigation"
          className="border-t border-border/70 bg-background px-4 pb-4 pt-2 shadow-lg lg:hidden sm:px-6"
        >
          <div className="mx-auto flex max-w-7xl flex-col gap-1">
            {navItems.map((item) => (
              <Link
                key={item.name}
                href={item.href}
                onClick={closeMobileMenu}
                className="flex min-h-11 items-center rounded-md px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {item.name}
              </Link>
            ))}
            {!customer ? (
              <div className="mt-2 grid grid-cols-2 gap-3 border-t border-border/70 pt-4">
                <Button asChild variant="outline" className="h-11 w-full rounded-full font-semibold">
                  <Link href="/account/login" onClick={closeMobileMenu}>Log in</Link>
                </Button>
                <Button asChild className="h-11 w-full rounded-full font-bold !text-white">
                  <Link href="/account/signup" onClick={closeMobileMenu}>Sign up</Link>
                </Button>
              </div>
            ) : null}
          </div>
        </nav>
      ) : null}
    </header>
  );
}

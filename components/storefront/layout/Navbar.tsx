"use client";
import React, { useState } from "react";
import { User } from "lucide-react";
import Link from "next/link";
import {
  Navbar as AceternityNavbar,
  NavBody,
  NavItems,
  MobileNav,
  NavbarLogo,
  NavbarButton,
  MobileNavHeader,
  MobileNavToggle,
  MobileNavMenu,
} from "@/components/ui/resizable-navbar";
import { usePathname } from "next/navigation";

export function Navbar() {
  const pathname = usePathname();
  // Hide this global navbar on city-specific routes (which handle their own mobile navbar)
  const isCityRoute = pathname !== "/" && pathname !== "/partner" && !pathname.startsWith("/admin") && !pathname.startsWith("/super-admin");
  
  if (isCityRoute) {
    return null; // Or you could use `className="hidden md:block"` if you want it on desktop
  }
  const navItems = [
    {
      name: "Offers",
      link: "#",
    },
    {
      name: "Cities",
      link: "#",
    },
    {
      name: "Track Order",
      link: "#",
    },
  ];

  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  return (
    <AceternityNavbar>
      {/* Desktop Navigation */}
      <NavBody>
        <NavbarLogo />
        <NavItems items={navItems} />
        <div className="flex items-center gap-2">
          <NavbarButton variant="secondary" className="px-0 w-11 h-11 flex items-center justify-center p-0 rounded-full">
            <User className="h-5 w-5" />
          </NavbarButton>
          <NavbarButton as={Link} href="/partner" variant="primary">
            Add your restaurant
          </NavbarButton>
        </div>
      </NavBody>

      {/* Mobile Navigation */}
      <MobileNav>
        <MobileNavHeader>
          <NavbarLogo />
          <MobileNavToggle
            isOpen={isMobileMenuOpen}
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
          />
        </MobileNavHeader>

        <MobileNavMenu
          isOpen={isMobileMenuOpen}
          onClose={() => setIsMobileMenuOpen(false)}
        >
          {navItems.map((item, idx) => (
            <a
              key={`mobile-link-${idx}`}
              href={item.link}
              onClick={() => setIsMobileMenuOpen(false)}
              className="relative text-zinc-900 font-bold hover:text-primary transition-colors text-lg"
            >
              <span className="block">{item.name}</span>
            </a>
          ))}
          <div className="flex w-full flex-col gap-4 mt-6 pt-6 border-t border-zinc-100">
            <NavbarButton
              as={Link}
              href="#"
              onClick={() => setIsMobileMenuOpen(false)}
              variant="secondary"
              className="w-full flex justify-center py-3"
            >
              <User className="h-5 w-5" />
              Sign In
            </NavbarButton>
            <NavbarButton
              as={Link}
              href="/partner"
              onClick={() => setIsMobileMenuOpen(false)}
              variant="primary"
              className="w-full py-3"
            >
              Add your restaurant
            </NavbarButton>
          </div>
        </MobileNavMenu>
      </MobileNav>
    </AceternityNavbar>
  );
}

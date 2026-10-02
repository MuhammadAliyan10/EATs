"use client";
import React, { useState } from "react";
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

export function LandingNavbar() {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  return (
    <AceternityNavbar className="fixed inset-x-0 top-0 pt-4 z-50">
      {/* Desktop Navigation */}
      <NavBody>
        <NavbarLogo />
        <NavItems 
          items={[{ name: "For Restaurants", link: "/partner" }]} 
        />
        <div className="flex items-center gap-2">
          <NavbarButton as={Link} href="#find-food" variant="primary">
            Find Food
          </NavbarButton>
        </div>
      </NavBody>

      {/* Mobile Navigation */}
      <MobileNav>
        <MobileNavHeader>
          <div className="flex items-center gap-1 md:gap-4 -ml-2">
            <MobileNavToggle
              isOpen={isMobileMenuOpen}
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            />
            <NavbarLogo />
          </div>
          <NavbarButton 
            as={Link} 
            href="/partner" 
            className="h-8 px-4 text-[11px] font-bold uppercase tracking-wider rounded-none bg-primary !text-white hover:bg-primary/90 transition-colors"
          >
            Register now
          </NavbarButton>
        </MobileNavHeader>

        <MobileNavMenu
          isOpen={isMobileMenuOpen}
          onClose={() => setIsMobileMenuOpen(false)}
        >
          <div className="flex w-full flex-col gap-4 mt-2">
            <NavbarButton
              as={Link}
              href="#find-food"
              onClick={() => setIsMobileMenuOpen(false)}
              variant="primary"
              className="w-full flex justify-center py-3"
            >
              Find Food
            </NavbarButton>
            <NavbarButton
              as={Link}
              href="/partner"
              onClick={() => setIsMobileMenuOpen(false)}
              variant="secondary"
              className="w-full flex justify-center py-3"
            >
              For Restaurants
            </NavbarButton>
          </div>
        </MobileNavMenu>
      </MobileNav>
    </AceternityNavbar>
  );
}

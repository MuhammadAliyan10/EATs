"use client";

import Link from "next/link";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

export function LandingMobileMenu() {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button type="button" variant="ghost" size="icon" aria-label="Open navigation" className="size-11 md:hidden">
          <Menu className="size-5" aria-hidden="true" />
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="w-[min(20rem,88vw)] p-5">
        <SheetTitle className="mb-6 text-left text-lg font-bold">Explore Eats</SheetTitle>
        <nav aria-label="Main navigation" className="flex flex-col gap-2">
          <SheetClose asChild>
            <Button asChild className="h-12 justify-start px-4 text-base bg-primary !text-white hover:bg-primary/90">
              <Link href="#find-food">Find Food</Link>
            </Button>
          </SheetClose>
          <SheetClose asChild>
            <Button asChild variant="ghost" className="h-12 justify-start px-4 text-base hover:text-primary">
              <Link href="/partner">For Restaurants</Link>
            </Button>
          </SheetClose>
        </nav>
      </SheetContent>
    </Sheet>
  );
}

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { LandingMobileMenu } from "@/components/landing/LandingMobileMenu";

export function LandingNavbar() {
  return (
    <header className="sticky top-0 z-40 w-full border-b border-border/60 bg-background">
      <div className="mx-auto grid h-16 w-full max-w-7xl grid-cols-[1fr_auto] items-center px-4 sm:px-6 md:h-[4.5rem] md:grid-cols-3 lg:px-8">
        <Link href="/" aria-label="Eats home" className="w-fit rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Eats<span className="text-primary">.</span>
        </Link>

        <nav aria-label="Main navigation" className="hidden items-center justify-center md:flex">
          <Link href="/partner" className="inline-flex min-h-11 items-center rounded-sm px-4 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            For Restaurants
          </Link>
        </nav>

        <div className="flex items-center justify-end gap-2">
          <Button asChild className="hidden h-11 px-5 text-sm font-semibold !text-white md:inline-flex">
            <Link href="#find-food">Find Food</Link>
          </Button>
          <LandingMobileMenu />
        </div>
      </div>
    </header>
  );
}

import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight, BadgePercent, Store, Utensils } from "lucide-react";
import { connection } from "next/server";
import { LandingAppPreview } from "@/components/landing/LandingAppPreview";
import { LandingCitySelector } from "@/components/landing/LandingCitySelector";
import { LandingFooter, LandingMarketingSections } from "@/components/landing/LandingMarketingSections";
import { LandingNavbar } from "@/components/landing/LandingNavbar";
import { getSupportedCities } from "@/lib/storefront/supported-cities";

const valuePoints = [
  { label: "Local restaurants", Icon: Store },
  { label: "Food in one place", Icon: Utensils },
  { label: "Deals to discover", Icon: BadgePercent },
];

export const metadata: Metadata = {
  title: { absolute: "Eats | Discover Local Restaurants, Food & Deals" },
  description: "Discover local restaurants, browse menus, find deals, and order food in supported cities across Pakistan.",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    url: "/",
    siteName: "Eats",
    title: "Discover Local Restaurants, Food & Deals | Eats",
    description: "Find restaurants, explore menus, discover local deals, and order food in your city with Eats.",
    images: [{ url: "/og-image.jpg", width: 1200, height: 630, alt: "Eats — Discover local restaurants and food" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Discover Local Restaurants, Food & Deals | Eats",
    description: "Find restaurants, explore menus, and order food in your city with Eats.",
    images: ["/og-image.jpg"],
  },
};

export default async function GlobalLandingPage() {
  await connection();
  const cities = await getSupportedCities();

  return (
    <div className="min-h-screen bg-background font-sans text-foreground selection:bg-primary/20">
      <LandingNavbar />
      <main>
        <section aria-labelledby="landing-hero-title" className="bg-background">
          <div className="mx-auto grid w-full max-w-7xl grid-cols-1 items-center gap-9 px-4 pb-10 pt-8 sm:px-6 sm:pb-12 sm:pt-10 md:min-h-[calc(100svh-4.5rem)] md:grid-cols-2 md:gap-10 md:px-8 md:py-12 lg:gap-16">
            <div className="min-w-0">
              <p className="mb-4 text-[11px] font-bold uppercase tracking-[0.2em] text-primary sm:mb-5">Your city. Your cravings. One place.</p>
              <h1 id="landing-hero-title" className="max-w-[13ch] text-[3rem] font-extrabold leading-[0.98] tracking-[-0.055em] text-foreground sm:max-w-[12ch] sm:text-6xl lg:text-[4.5rem]">
                Good food, <span className="text-primary">closer</span> to you.
              </h1>
              <p className="mt-5 max-w-lg text-base leading-7 text-muted-foreground sm:mt-6 sm:text-lg sm:leading-8">
                Find the places and dishes your city loves. Browse menus, discover deals, and order with ease.
              </p>

              <div className="mt-6 max-w-xl sm:mt-7">
                <LandingCitySelector cities={cities} />
              </div>

              <Link href="/partner" className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-sm text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                Own a restaurant? Join Eats <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="min-w-0 px-1 py-2 sm:px-4 md:px-0 md:py-0">
              <LandingAppPreview />
            </div>

            <ul aria-label="What you can do with Eats" className="grid grid-cols-1 gap-3 border-t border-border/70 pt-5 sm:grid-cols-3 sm:gap-4 md:col-span-2 md:pt-6">
              {valuePoints.map(({ label, Icon }) => (
                <li key={label} className="flex min-h-10 items-center gap-2.5 text-sm font-medium text-muted-foreground">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <Icon className="size-4" aria-hidden="true" />
                  </span>
                  {label}
                </li>
              ))}
            </ul>
          </div>
        </section>
        <LandingMarketingSections cities={cities} />
      </main>
      <LandingFooter />
    </div>
  );
}

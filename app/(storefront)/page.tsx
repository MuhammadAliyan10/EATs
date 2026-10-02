import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight, BadgePercent, Store, Utensils } from "lucide-react";
import { connection } from "next/server";
import { LandingAppPreview } from "@/components/landing/LandingAppPreview";
import { LandingCitySelector } from "@/components/landing/LandingCitySelector";
import { LandingFooter, LandingMarketingSections } from "@/components/landing/LandingMarketingSections";
import { getSupportedCities } from "@/lib/storefront/supported-cities";
import { HoverBorderGradient } from "@/components/ui/hover-border-gradient";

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
      <main>
        <section aria-labelledby="landing-hero-title" className="relative overflow-hidden bg-background">
          {/* Background Glow Effects */}
          <div className="absolute left-1/2 top-0 -z-10 h-[40rem] w-[80rem] -translate-x-1/2 opacity-20 dark:opacity-30">
            <div className="absolute inset-0 bg-gradient-to-b from-primary/30 via-primary/5 to-transparent blur-3xl"></div>
          </div>
          
          <div className="mx-auto grid w-full max-w-7xl grid-cols-1 items-center gap-10 px-4 pb-12 pt-32 sm:px-6 sm:pb-16 sm:pt-36 md:min-h-[calc(100svh-4.5rem)] md:grid-cols-2 md:gap-12 md:px-8 md:pb-16 md:pt-40 lg:gap-20">
            <div className="min-w-0 flex flex-col items-center md:items-start text-center md:text-left relative z-10">
              
              {/* Stylish Badge */}
              <HoverBorderGradient
                containerClassName="rounded-full mb-6 sm:mb-8"
                as="div"
                className="flex items-center space-x-2 bg-primary/10 border-primary/20 text-primary"
              >
                <span className="flex size-2 rounded-full bg-primary animate-pulse"></span>
                <p className="text-[10px] sm:text-xs font-bold uppercase tracking-[0.2em] text-primary">Your city. Your cravings. One place.</p>
              </HoverBorderGradient>
              
              {/* Hero Title */}
              <h1 id="landing-hero-title" className="max-w-[15ch] text-[3.25rem] font-extrabold leading-[0.95] tracking-tight text-foreground sm:max-w-[12ch] sm:text-7xl lg:text-[5rem]">
                Good food, <br className="hidden sm:block" />
                <span className="bg-gradient-to-r from-primary to-orange-400 bg-clip-text text-transparent">closer</span> to you.
              </h1>
              
              {/* Description */}
              <p className="mt-5 max-w-[20rem] sm:max-w-lg text-[15px] leading-relaxed text-muted-foreground sm:mt-6 sm:text-lg sm:leading-8">
                Find the places and dishes your city loves. Browse menus, discover deals, and order with ease.
              </p>

              {/* City Selector */}
              <div className="mt-8 w-full max-w-[22rem] sm:max-w-xl sm:mt-10 shadow-lg shadow-primary/5 rounded-lg border border-border/50 bg-background/50 backdrop-blur-sm p-1">
                <LandingCitySelector cities={cities} />
              </div>

              {/* Secondary CTA */}
              <Link href="/partner" className="mt-6 group inline-flex min-h-11 items-center gap-2 rounded-sm text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                Own a restaurant? <span className="text-primary underline decoration-primary/30 underline-offset-4 group-hover:decoration-primary transition-all">Join Eats</span> 
                <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
              </Link>
            </div>

            <div className="hidden md:block min-w-0 px-1 py-2 sm:px-4 md:px-0 md:py-0">
              <LandingAppPreview />
            </div>

            <ul aria-label="What you can do with Eats" className="hidden md:grid grid-cols-1 gap-3 border-t border-border/70 pt-5 sm:grid-cols-3 sm:gap-4 md:col-span-2 md:pt-6">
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

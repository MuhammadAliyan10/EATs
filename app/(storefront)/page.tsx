import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { ArrowDown, ArrowUpRight, BadgePercent, Coffee, MapPin, Sparkles, Utensils } from "lucide-react";
import { connection } from "next/server";
import { LandingCitySelector } from "@/components/landing/LandingCitySelector";
import { getLandingDiscoveryData } from "@/lib/storefront/landing-discovery-data";
import { LandingFooter, LandingMarketingSections } from "@/components/landing/LandingMarketingSections";
import { getSupportedCities } from "@/lib/storefront/supported-cities";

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
    description: "Find restaurants, explore menus, and discover local deals with Eats.",
    images: ["/og-image.jpg"],
  },
};

export default async function GlobalLandingPage() {
  await connection();
  const cities = await getSupportedCities();
  const latestData = await getLandingDiscoveryData(cities);

  return (
    <div className="min-h-screen bg-background font-sans text-foreground selection:bg-primary/20">
      <main>
        <section
          aria-labelledby="landing-hero-title"
          className="relative isolate flex min-h-[calc(100svh-4rem)] w-full items-center overflow-hidden bg-primary text-primary-foreground"
        >
          {/* Spray texture and hand-painted marks stay inside the full-bleed canvas. */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-25"
            style={{
              backgroundImage: "radial-gradient(circle, var(--primary-foreground) 1px, transparent 1.7px), radial-gradient(circle, var(--primary-foreground) 1px, transparent 1.7px)",
              backgroundPosition: "0 0, 11px 13px",
              backgroundSize: "23px 25px",
              maskImage: "radial-gradient(ellipse at 78% 44%, black, transparent 65%)",
            }}
          />
          <div aria-hidden="true" className="pointer-events-none absolute -left-24 top-8 size-80 rounded-full border-[48px] border-primary-foreground/10 blur-[1px] sm:size-[28rem]" />
          <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-28 size-[32rem] rounded-full bg-primary-foreground/10 blur-3xl sm:size-[42rem]" />

          <svg aria-hidden="true" className="pointer-events-none absolute inset-0 size-full" viewBox="0 0 1440 800" preserveAspectRatio="xMidYMid slice" fill="none">
            <path d="M-30 655C202 602 154 782 361 703s218-14 334-112 229 9 300-72 200-126 486-87" stroke="currentColor" strokeWidth="3" strokeDasharray="3 15" opacity=".5" />
            <path d="M-40 680c180-64 242 79 385 5 129-67 176-166 308-149 150 20 160 112 301 29 131-77 230-128 485-90" stroke="currentColor" strokeWidth="1.5" opacity=".28" />
            <g fill="currentColor" opacity=".72">
              <circle cx="116" cy="174" r="3"/><circle cx="132" cy="158" r="2"/><circle cx="153" cy="180" r="4"/><circle cx="174" cy="151" r="2"/>
              <circle cx="1235" cy="186" r="3"/><circle cx="1261" cy="168" r="2"/><circle cx="1294" cy="198" r="4"/><circle cx="1315" cy="165" r="2"/>
              <circle cx="1158" cy="656" r="4"/><circle cx="1185" cy="676" r="2"/><circle cx="1202" cy="643" r="3"/><circle cx="1226" cy="664" r="2"/>
            </g>
          </svg>

          <div className="relative mx-auto grid w-full max-w-[1500px] items-center gap-7 px-5 py-8 sm:px-8 sm:py-10 lg:min-h-[calc(100svh-4rem)] lg:grid-cols-[1.05fr_.95fr] lg:gap-4 lg:px-14 lg:py-10 xl:px-20">
            <div className="relative z-20 max-w-2xl">
              <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-primary-foreground/30 bg-primary-foreground/10 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[.2em] backdrop-blur-sm sm:mb-7 sm:text-xs">
                <Sparkles className="size-3.5" aria-hidden="true" />
                The city is serving
              </div>

              <h1 id="landing-hero-title" className="max-w-[11ch] text-[clamp(3rem,8vw,7.25rem)] font-black leading-[.88] tracking-[-.075em]">
                Good food
                <br />
                <span className="relative inline-block pr-2">
                  lives here<span aria-hidden="true" className="absolute -bottom-2 left-0 h-2 w-[94%] -rotate-2 rounded-full bg-primary-foreground/75 sm:-bottom-3 sm:h-3" />
                </span>
                <span className="font-signature ml-2 inline-block -rotate-6 text-[.64em] font-normal tracking-normal text-primary-foreground/80 sm:ml-4">near you</span>
              </h1>

              <p className="mt-5 max-w-lg text-base leading-7 text-primary-foreground/85 sm:mt-7 sm:text-lg sm:leading-8">
                Find the local spots, fresh menus, and little deals that make your day.
              </p>

              <div className="mt-6 max-w-xl sm:mt-8">
                <LandingCitySelector cities={cities} />
                <p className="mt-3 flex items-center gap-1.5 px-1 text-xs font-medium text-primary-foreground/75 sm:text-sm">
                  <MapPin className="size-3.5" aria-hidden="true" />
                  Pick your city to see what’s cooking.
                </p>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-bold uppercase tracking-[.14em] text-primary-foreground/75 sm:mt-8 sm:text-sm">
                <span className="inline-flex items-center gap-2"><Utensils className="size-4" aria-hidden="true" /> Restaurants</span>
                <span className="inline-flex items-center gap-2"><Coffee className="size-4" aria-hidden="true" /> Menus</span>
                <span className="inline-flex items-center gap-2"><BadgePercent className="size-4" aria-hidden="true" /> Local deals</span>
              </div>
            </div>

            <div className="relative mx-auto mt-1 h-32 w-full max-w-[22rem] lg:mt-0 lg:h-[min(70vh,650px)] lg:max-w-[650px]">
              <div aria-hidden="true" className="absolute right-12 top-2 size-28 rotate-[-9deg] rounded-full bg-primary-foreground/20 lg:right-[6%] lg:top-[11%] lg:h-[74%] lg:w-[76%] lg:rotate-[7deg] lg:rounded-[48%_52%_41%_59%/47%_42%_58%_53%]" />
              <div className="absolute right-14 top-0 size-28 rotate-[6deg] overflow-hidden rounded-full border-[5px] border-primary-foreground bg-background p-1 shadow-xl lg:right-[8%] lg:top-[9%] lg:h-[77%] lg:w-[77%] lg:rotate-[3deg] lg:rounded-[48%_52%_42%_58%/44%_43%_57%_56%] lg:border-[10px] lg:p-2 xl:border-[14px]">
                <div className="relative size-full overflow-hidden rounded-[inherit] bg-muted">
                  <Image
                    src="/Eats/hero-food.jpg"
                    alt="A delicious meal ready to discover on Eats"
                    fill
                    sizes="(min-width: 1024px) 48vw, 112px"
                    className="object-cover"
                    preload
                  />
                </div>
              </div>

              <div aria-hidden="true" className="absolute right-0 top-1 rotate-[-5deg] rounded-lg border border-primary-foreground/70 bg-background px-2.5 py-1.5 text-[10px] font-black uppercase tracking-[.14em] text-foreground shadow-lg lg:hidden">Made local</div>
              <div aria-hidden="true" className="absolute right-32 bottom-1 -rotate-6 font-signature text-2xl text-primary-foreground/80 lg:hidden">so good!</div>

              <div className="absolute left-[0%] top-[17%] z-10 hidden size-20 rotate-[-12deg] items-center justify-center rounded-full border-2 border-primary-foreground/80 bg-background text-foreground shadow-xl lg:flex xl:size-24">
                <Utensils className="size-8 xl:size-10" strokeWidth={1.8} aria-hidden="true" />
              </div>
              <div className="absolute bottom-[17%] left-[1%] z-10 hidden -rotate-6 rounded-xl border-2 border-primary-foreground/80 bg-background px-4 py-3 text-foreground shadow-xl lg:block xl:px-5 xl:py-4">
                <p className="text-[10px] font-black uppercase tracking-[.2em] opacity-65">Made around</p>
                <p className="font-heading text-xl font-black tracking-tight xl:text-2xl">Your corner.</p>
              </div>
              <div className="absolute right-[0%] top-[1%] z-10 hidden rotate-6 rounded-full border-2 border-dashed border-primary-foreground/75 px-4 py-2 text-[11px] font-black uppercase tracking-[.2em] text-primary-foreground lg:block xl:right-[-1%]">
                Good stuff ↑
              </div>
              <div className="absolute bottom-[12%] right-[0%] z-10 hidden size-14 rotate-12 place-items-center rounded-full bg-primary-foreground text-primary shadow-lg lg:grid xl:size-16">
                <ArrowUpRight className="size-7 xl:size-8" aria-hidden="true" />
              </div>

              <div aria-hidden="true" className="absolute left-[13%] top-[4%] hidden rotate-[-12deg] font-heading text-xs font-black uppercase tracking-[.28em] text-primary-foreground/75 lg:block">Eats · Local · Lovely</div>
              <div aria-hidden="true" className="absolute bottom-[3%] left-[32%] hidden rotate-[-5deg] font-signature text-4xl text-primary-foreground/80 lg:block">made with appetite</div>
            </div>

            <div aria-hidden="true" className="pointer-events-none absolute right-[-1rem] top-0 rotate-12 text-primary-foreground/60 lg:hidden">
              <Sparkles className="size-10" />
            </div>
            <Link href="#landing-latest-search-title" className="absolute bottom-3 right-5 z-20 hidden items-center gap-2 text-xs font-semibold text-primary-foreground/75 transition hover:text-primary-foreground sm:flex lg:bottom-8 lg:right-12">
              Scroll to explore <ArrowDown className="size-4" aria-hidden="true" />
            </Link>
          </div>
        </section>

        <LandingMarketingSections cities={cities} latestData={latestData} />
      </main>
      <LandingFooter />
    </div>
  );
}

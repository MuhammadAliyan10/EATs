import Link from "next/link";
import { ArrowRight, ArrowUpRight, Mail, MapPin, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { EatsBrand } from "@/components/branding/EatsBrand";
import { LandingCoverageSection } from "@/components/landing/LandingCoverageSection";
import { LandingLatestSearch } from "@/components/landing/LandingLatestSearch";
import type { LandingDiscoveryData } from "@/lib/storefront/landing-discovery-types";

interface SupportedCity {
  slug: string;
  name: string;
  mapRegionCode: string | null;
}



export function LandingMarketingSections({ cities, latestData }: { cities: SupportedCity[]; latestData: LandingDiscoveryData }) {
  const cityTones = [
    "bg-sky-100 text-sky-950",
    "bg-fuchsia-100 text-fuchsia-950",
    "bg-blue-100 text-blue-950",
    "bg-amber-100 text-amber-950",
  ];
  const faqs = [
    { question: "What can I discover on Eats?", answer: "Find local restaurants, browse their menus, and explore current deals in supported cities. Restaurant pages also show useful details such as location, contact information, and available order types." },
    { question: "How do I find restaurants near me?", answer: "Choose your city, or use the location option in the city picker. Eats will show restaurants and other discoveries for that area. You can also browse the currently supported cities below." },
    { question: "Do all restaurants offer delivery and pickup?", answer: "No. Each restaurant chooses which services it supports. Its page and checkout will show the available options, such as dine-in, pickup, or delivery." },
    { question: "Can I browse Eats without an account?", answer: "Yes. You can explore restaurants, menus, and deals without signing in. Some features, such as syncing favorites or managing your account, require an account." },
    { question: "How can I track an order?", answer: "After checkout, use the secure tracking link provided for your order. If you have an Eats account, you can also review your recent orders from your account." },
    { question: "How do I list my restaurant on Eats?", answer: "Visit the For restaurants page and contact the Eats team to discuss getting your restaurant listed." },
  ];

  return (
    <>
      <section aria-labelledby="browse-by-city-title" className="bg-background py-12 sm:py-16 md:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <header className="mb-8 text-center sm:mb-10">
            <p className="mb-2 text-xs font-bold uppercase tracking-[.18em] text-primary">Find your neighborhood favorites</p>
            <h2 id="browse-by-city-title" className="text-3xl font-extrabold leading-[1.05] tracking-[-.04em] text-foreground sm:text-4xl">Browse by city</h2>
            <p className="mx-auto mt-3 max-w-xl text-base leading-7 text-muted-foreground">Choose a city to see its restaurants, menus, and local deals.</p>
          </header>

          {cities.length ? (
            <>
              <ul className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 lg:grid-cols-4 lg:gap-5" aria-label="Top Eats cities">
                {cities.slice(0, 4).map((city, index) => (
                  <li key={city.slug}>
                    <Link
                      href={`/${encodeURIComponent(city.slug)}`}
                      className={`group relative flex min-h-44 flex-col items-center justify-center overflow-hidden rounded-xl border border-black/[.04] px-5 py-7 text-center shadow-sm transition duration-200 hover:-translate-y-1 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 sm:min-h-52 ${cityTones[index % cityTones.length]}`}
                    >
                      <span aria-hidden="true" className="absolute -right-8 -top-10 size-32 rounded-full border-[18px] border-current/5 transition-transform duration-300 group-hover:scale-110" />
                      <MapPin className="relative mb-4 size-8 transition-transform duration-200 group-hover:-translate-y-1" strokeWidth={1.8} aria-hidden="true" />
                      <span className="relative text-xl font-bold tracking-tight sm:text-2xl">{city.name}</span>
                      <span className="relative mt-1.5 text-xs font-semibold uppercase tracking-[.14em] opacity-65">Explore Eats</span>
                      <span className="absolute bottom-3 right-3 grid size-8 place-items-center rounded-full bg-white/65 opacity-0 shadow-sm transition group-hover:opacity-100 group-focus-visible:opacity-100">
                        <ArrowUpRight className="size-4" aria-hidden="true" />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              <div className="mt-6 flex justify-end">
                <Link href="#supported-cities-title" className="inline-flex min-h-10 items-center gap-2 font-semibold text-foreground underline decoration-border underline-offset-4 transition hover:text-primary hover:decoration-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  Browse all cities <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              </div>
            </>
          ) : (
            <p className="text-center text-sm text-muted-foreground">Eats is preparing its first city launch.</p>
          )}
        </div>
      </section>

      <LandingLatestSearch initialData={latestData} cities={cities} />
      <LandingCoverageSection cities={cities} />

      <section aria-labelledby="landing-faq-title" className="border-t border-border/60 bg-background py-14 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <h2 id="landing-faq-title" className="mb-9 text-center text-3xl font-extrabold tracking-[-.04em] text-foreground sm:mb-12 sm:text-4xl">Frequently asked questions</h2>
          <div className="grid gap-6 md:grid-cols-[minmax(0,1.8fr)_minmax(18rem,1fr)] md:gap-10">
            <Accordion type="single" collapsible defaultValue="faq-city" className="gap-3">
              {faqs.map((faq, index) => (
                <AccordionItem key={faq.question} value={`faq-${index === 1 ? "city" : index}`} className="rounded-lg border border-border bg-card px-4 shadow-sm sm:px-5">
                  <AccordionTrigger className="items-center gap-4 py-4 text-sm font-bold hover:no-underline sm:text-base">{faq.question}</AccordionTrigger>
                  <AccordionContent className="pb-4 text-sm leading-6 text-muted-foreground">{faq.answer}</AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>

            <aside className="flex flex-col items-center justify-center rounded-xl border border-border bg-muted/20 px-6 py-8 text-center sm:px-8 md:py-10">
              <span className="mb-5 grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary"><MessageCircle className="size-7" aria-hidden="true" /></span>
              <h3 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">Still have a question?</h3>
              <p className="mt-3 max-w-sm text-sm leading-6 text-muted-foreground">We’re happy to help with Eats, finding a restaurant, or getting your restaurant listed.</p>
              <Button asChild className="mt-7 h-12 w-full max-w-sm rounded-lg px-6 !text-white">
                <Link href="mailto:aliyannadeem10@gmail.com"><Mail className="mr-2 size-4" aria-hidden="true" />Contact Eats</Link>
              </Button>
            </aside>
          </div>
        </div>
      </section>

      <section aria-labelledby="final-landing-cta" className="relative isolate overflow-hidden bg-primary py-16 text-primary-foreground sm:py-20 md:py-24">
        <div aria-hidden="true" className="pointer-events-none absolute -left-28 -top-40 size-[26rem] rounded-full border-[3.5rem] border-primary-foreground/[0.08] sm:size-[34rem]" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-48 -right-24 size-[32rem] rounded-full bg-primary-foreground/[0.08] blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-[0.12]" style={{ backgroundImage: "radial-gradient(circle, var(--primary-foreground) 1px, transparent 1.6px)", backgroundSize: "22px 22px", maskImage: "linear-gradient(110deg, transparent 15%, black 100%)" }} />
        <div className="relative mx-auto flex max-w-7xl flex-col items-center px-4 text-center sm:px-6 lg:px-8">
          <p className="mb-3 inline-flex items-center rounded-full border border-primary-foreground/25 bg-primary-foreground/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[.18em] text-primary-foreground/90">Your next local favorite is close</p>
          <h2 id="final-landing-cta" className="max-w-3xl text-4xl font-black leading-[1.02] tracking-[-.055em] sm:text-5xl md:text-6xl">Ready to find your next meal?</h2>
          <p className="mt-4 max-w-xl text-base leading-7 text-primary-foreground/80 sm:text-lg">Explore the restaurants, menus, and local offers serving your city.</p>
          <div className="mt-8 flex w-full flex-col justify-center gap-3 sm:w-auto sm:flex-row">
            <Button asChild className="h-12 bg-background px-6 font-bold text-primary shadow-lg shadow-black/10 hover:bg-background/90 hover:text-primary"><Link href="#find-food">Choose your city <ArrowRight className="ml-2 size-4" aria-hidden="true" /></Link></Button>
            <Button asChild variant="outline" className="h-12 border-primary-foreground/40 bg-transparent px-6 font-semibold text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground"><Link href="/partner">Own a restaurant? Join Eats</Link></Button>
          </div>
        </div>
      </section>
    </>
  );
}

export function LandingFooter() {
  return (
    <footer className="relative isolate mt-8 overflow-hidden bg-[#171310] text-white sm:mt-12">
      <div aria-hidden="true" className="pointer-events-none absolute -right-28 -top-48 size-[34rem] rounded-full bg-primary/20 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-[0.07]" style={{ backgroundImage: "radial-gradient(circle, white 1px, transparent 1.5px)", backgroundSize: "22px 22px", maskImage: "linear-gradient(120deg, transparent 30%, black 100%)" }} />
      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-6 border-b border-white/15 py-10 sm:flex-row sm:items-end sm:justify-between sm:py-14">
          <div className="max-w-2xl">
            <p className="mb-3 text-[11px] font-bold uppercase tracking-[.2em] text-primary">A little closer to delicious</p>
            <h2 className="text-3xl font-black leading-[1.03] tracking-[-.05em] sm:text-4xl lg:text-5xl">Good food lives around the corner.</h2>
            <p className="mt-3 max-w-xl text-sm leading-6 text-white/65 sm:text-base">Find the local restaurants, menus, and deals worth coming back for.</p>
          </div>
          <Button asChild className="h-12 w-fit shrink-0 rounded-lg px-5 font-bold !text-white shadow-lg shadow-black/20">
            <Link href="#find-food">Find your city <ArrowRight className="ml-2 size-4" aria-hidden="true" /></Link>
          </Button>
        </div>

        <div className="grid gap-9 py-9 sm:grid-cols-2 sm:py-11 lg:grid-cols-[1.6fr_1fr_1fr_1fr] lg:gap-12">
          <div className="max-w-sm">
            <Link href="/" aria-label="Eats home" className="inline-flex rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              <EatsBrand markSize={34} wordmarkClassName="text-white" />
            </Link>
            <p className="mt-4 text-sm leading-6 text-white/60">Your guide to the neighborhood’s best bites. Discover independent restaurants and what’s cooking in your city.</p>
          </div>

          <nav aria-label="Discover Eats" className="flex flex-col items-start gap-3 text-sm">
            <h3 className="mb-1 text-xs font-bold uppercase tracking-[.16em] text-white/45">Discover</h3>
            <Link href="#landing-latest-search-title" className="text-white/75 transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">Restaurants</Link>
            <Link href="#landing-latest-search-title" className="text-white/75 transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">Menus &amp; deals</Link>
            <Link href="#supported-cities-title" className="text-white/75 transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">Browse cities</Link>
          </nav>

          <nav aria-label="Your account" className="flex flex-col items-start gap-3 text-sm">
            <h3 className="mb-1 text-xs font-bold uppercase tracking-[.16em] text-white/45">Your Eats</h3>
            <Link href="/account/login" className="text-white/75 transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">Sign in</Link>
            <Link href="/account/signup" className="text-white/75 transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">Create an account</Link>
            <Link href="#find-food" className="text-white/75 transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">Find food</Link>
          </nav>

          <nav aria-label="Restaurant owners" className="flex flex-col items-start gap-3 text-sm">
            <h3 className="mb-1 text-xs font-bold uppercase tracking-[.16em] text-white/45">For restaurants</h3>
            <Link href="/partner" className="text-white/75 transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">Join Eats</Link>
            <Link href="mailto:aliyannadeem10@gmail.com" className="inline-flex items-center gap-2 text-white/75 transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"><Mail className="size-4 text-primary" aria-hidden="true" />Contact our team</Link>
          </nav>
        </div>

        <div className="flex flex-col gap-3 border-t border-white/15 py-5 text-xs text-white/50 sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} Eats. Made for local food lovers.</p>
          <Link href="#landing-hero-title" className="inline-flex min-h-8 w-fit items-center gap-2 font-semibold text-white/75 transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            Back to top <ArrowUpRight className="size-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </footer>
  );
}

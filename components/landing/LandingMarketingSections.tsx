import Link from "next/link";
import { ArrowRight, BadgePercent, Bike, Check, MapPin, Search, ShoppingBag, Store, Utensils } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EatsBrand } from "@/components/branding/EatsBrand";

interface SupportedCity {
  slug: string;
  name: string;
}

const steps = [
  { title: "Choose your city", description: "Find supported restaurants near you.", Icon: MapPin },
  { title: "Discover food", description: "Browse restaurants, menus, deals, and recommendations.", Icon: Search },
  { title: "Order easily", description: "Customize your food, checkout, and track your order.", Icon: ShoppingBag },
];

const benefits = [
  { title: "Everything in one place", description: "Restaurants, food, deals, and ordering together.", Icon: Store },
  { title: "Find what you want", description: "Search, browse categories, or use Smart Search.", Icon: Search },
  { title: "Order from local restaurants", description: "Choose nearby businesses for your next meal.", Icon: Utensils },
  { title: "Track your order", description: "Follow an order without creating an account.", Icon: MapPin },
];

const restaurantTools = [
  "A digital storefront and online menu",
  "Manage orders and customer discovery",
  "Create deals for your menu",
  "Offer delivery, pickup, or dine-in",
];

function SectionHeading({ eyebrow, title, description }: { eyebrow?: string; title: string; description?: string }) {
  return (
    <header className="mb-7 max-w-2xl sm:mb-9">
      {eyebrow ? <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.19em] text-primary">{eyebrow}</p> : null}
      <h2 className="text-3xl font-extrabold leading-[1.05] tracking-[-0.04em] text-foreground sm:text-4xl">{title}</h2>
      {description ? <p className="mt-3 max-w-xl text-base leading-7 text-muted-foreground">{description}</p> : null}
    </header>
  );
}

export function LandingMarketingSections({ cities }: { cities: SupportedCity[] }) {
  const previewCards = [
    { title: "Restaurants", detail: "Find a place nearby", Icon: Store, tone: "bg-secondary" },
    { title: "Food", detail: "Explore dishes and menus", Icon: Utensils, tone: "bg-muted" },
    { title: "Deals", detail: "See current offers", Icon: BadgePercent, tone: "bg-primary/10" },
  ];

  return (
    <>
      <section aria-labelledby="how-eats-works" className="border-y border-border/60 bg-muted/30 py-12 sm:py-16 md:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SectionHeading eyebrow="Simple from the start" title="How Eats works" description="From choosing a city to following your order, it’s all straightforward." />
          <ol className="grid gap-4 md:grid-cols-3 md:gap-6">
            {steps.map(({ title, description, Icon }, index) => (
              <li key={title} className="flex gap-4 rounded-xl border border-border/70 bg-background p-5 sm:p-6">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Icon className="size-5" aria-hidden="true" /></span>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-primary">Step 0{index + 1}</p>
                  <h3 className="mt-2 text-lg font-bold leading-tight tracking-tight text-foreground">{title}</h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section aria-labelledby="why-use-eats" className="py-12 sm:py-16 md:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SectionHeading eyebrow="Made for everyday meals" title="Why use Eats" description="The useful parts of local food discovery, together in one place." />
          <ul className="grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
            {benefits.map(({ title, description, Icon }) => (
              <li key={title} className="flex gap-4 border-l-2 border-primary/25 pl-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><Icon className="size-[18px]" aria-hidden="true" /></span>
                <div><h3 className="text-base font-bold tracking-tight text-foreground">{title}</h3><p className="mt-1 text-sm leading-6 text-muted-foreground">{description}</p></div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section aria-labelledby="discover-local-food" className="border-y border-border/60 bg-muted/30 py-12 sm:py-16 md:py-20">
        <div className="mx-auto grid max-w-7xl items-center gap-8 px-4 sm:px-6 md:grid-cols-2 md:gap-12 lg:px-8">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.15em] text-primary">Explore your options</p>
            <h2 id="discover-local-food" className="text-3xl font-extrabold leading-[1.05] tracking-[-0.04em] text-foreground sm:text-4xl">Restaurants, food, and deals in one place.</h2>
            <p className="mt-4 max-w-xl text-base leading-7 text-muted-foreground">Browse nearby restaurants, see what’s on the menu, and find offers that fit what you’re craving.</p>
            <div className="mt-5 rounded-xl border border-border/70 bg-background p-4 sm:p-5">
              <div className="flex items-start gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><Search className="size-4" aria-hidden="true" /></span>
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-foreground">Not sure what to eat?</h3>
                  <p className="mt-1 text-sm leading-5 text-muted-foreground">Tell Eats what you’re in the mood for.</p>
                  <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Smart Search examples">
                    {["Spicy", "Sweet", "Vegetarian", "Breakfast", "Delivery", "Near me"].map((label) => <Badge key={label} variant="secondary" className="font-medium">{label}</Badge>)}
                  </div>
                </div>
              </div>
            </div>
            <Button asChild variant="link" className="mt-3 h-10 px-0 text-primary">
              <Link href="#find-food">Find Food <ArrowRight className="ml-1 size-4" aria-hidden="true" /></Link>
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-3 md:grid-cols-1 lg:grid-cols-3" aria-label="Eats discovery preview">
            {previewCards.map(({ title, detail, Icon, tone }) => (
              <article key={title} className="rounded-xl border border-border/70 bg-background p-3 shadow-sm sm:p-4">
                <div className={`mb-3 flex aspect-[2/1] items-center justify-center rounded-lg ${tone} text-primary`}><Icon className="size-7" aria-hidden="true" /></div>
                <h3 className="text-base font-bold tracking-tight text-foreground">{title}</h3>
                <p className="mt-1 text-sm leading-5 text-muted-foreground">{detail}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="for-restaurants" aria-labelledby="for-restaurants-title" className="py-12 sm:py-16 md:py-20">
        <div className="mx-auto grid max-w-7xl items-center gap-8 px-4 sm:px-6 md:grid-cols-2 md:gap-12 lg:px-8">
          <div className="order-2 rounded-2xl border border-border/70 bg-muted/30 p-4 sm:p-6 md:order-1" aria-label="Restaurant tools preview">
            <div className="rounded-xl border border-border/70 bg-background p-4 sm:p-5">
              <div className="flex items-center justify-between gap-3 border-b border-border/60 pb-4">
                <div className="flex min-w-0 items-center gap-3"><span className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary"><Store className="size-5" aria-hidden="true" /></span><div className="min-w-0"><p className="truncate text-sm font-semibold">Restaurant workspace</p><p className="text-xs text-muted-foreground">Your menu and orders</p></div></div>
                <Badge variant="outline">Eats</Badge>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2">
                {[{ label: "Online menu", Icon: Utensils }, { label: "Orders", Icon: ShoppingBag }, { label: "Offers", Icon: BadgePercent }, { label: "Fulfilment", Icon: Bike }].map(({ label, Icon }) => (
                  <div key={label} className="flex min-h-11 items-center gap-2 rounded-lg border border-border/60 px-3 text-xs font-medium text-foreground"><Icon className="size-4 text-primary" aria-hidden="true" />{label}</div>
                ))}
              </div>
            </div>
          </div>

          <div className="order-1 md:order-2">
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.15em] text-primary">For restaurants</p>
            <h2 id="for-restaurants-title" className="text-3xl font-extrabold leading-[1.05] tracking-[-0.04em] text-foreground sm:text-4xl">Your restaurant, online and ready to grow.</h2>
            <p className="mt-4 text-base leading-7 text-muted-foreground">Bring your menu online and manage orders from one clear workspace.</p>
            <ul className="mt-5 grid gap-3 sm:grid-cols-2">
              {restaurantTools.map((tool) => <li key={tool} className="flex items-start gap-2 text-sm text-foreground"><Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />{tool}</li>)}
            </ul>
            <Button asChild className="mt-6 h-11 px-5 !text-white"><Link href="/partner">Join Eats <ArrowRight className="ml-2 size-4 text-white" aria-hidden="true" /></Link></Button>
          </div>
        </div>
      </section>

      <section aria-labelledby="supported-cities-title" className="border-y border-border/60 bg-muted/30 py-12 sm:py-16 md:py-18">
        <div className="mx-auto max-w-7xl px-4 text-center sm:px-6 lg:px-8">
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.15em] text-primary">Availability</p>
          <h2 id="supported-cities-title" className="text-3xl font-extrabold tracking-[-0.04em] text-foreground sm:text-4xl">Growing city by city.</h2>
          <p className="mt-3 text-base text-muted-foreground">See if Eats is available where you live.</p>
          {cities.length ? (
            <ul className="mx-auto mt-6 grid max-w-3xl grid-cols-2 gap-3 sm:grid-cols-3">
              {cities.slice(0, 6).map((city) => <li key={city.slug}><Button asChild variant="outline" className="h-12 w-full justify-start gap-2 bg-background px-3 sm:px-4"><Link href={`/${encodeURIComponent(city.slug)}`}><MapPin className="size-4 shrink-0 text-primary" aria-hidden="true" /><span className="truncate">{city.name}</span></Link></Button></li>)}
            </ul>
          ) : <p className="mt-6 text-sm text-muted-foreground">City marketplaces are coming soon.</p>}
          {cities.length > 6 ? <Button asChild variant="link" className="mt-3 text-primary"><Link href="#find-food">View all supported cities <ArrowRight className="ml-1 size-4" aria-hidden="true" /></Link></Button> : null}
        </div>
      </section>

      <section aria-labelledby="final-landing-cta" className="py-12 sm:py-16 md:py-20">
        <div className="mx-auto max-w-4xl px-4 text-center sm:px-6 lg:px-8">
          <h2 id="final-landing-cta" className="text-3xl font-extrabold tracking-[-0.04em] text-foreground sm:text-4xl">Ready to find your next meal?</h2>
          <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
            <Button asChild className="h-11 px-5 !text-white"><Link href="#find-food">Choose your city</Link></Button>
            <Button asChild variant="outline" className="h-11 px-5"><Link href="/partner">Own a restaurant? Join Eats</Link></Button>
          </div>
        </div>
      </section>
    </>
  );
}

export function LandingFooter() {
  return (
    <footer className="border-t border-border/70 bg-muted/30">
      <div className="mx-auto flex max-w-7xl flex-col gap-5 px-4 py-7 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
        <Link href="/" aria-label="Eats home" className="w-fit focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><EatsBrand markSize={28} /></Link>
        <nav aria-label="Footer navigation" className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
          <Link href="/" className="min-h-8 hover:text-foreground">Home</Link>
          <Link href="#find-food" className="min-h-8 hover:text-foreground">Find Food</Link>
          <Link href="/partner" className="min-h-8 hover:text-foreground">For Restaurants</Link>
        </nav>
        <p className="text-xs text-muted-foreground">© {new Date().getFullYear()} Eats</p>
      </div>
    </footer>
  );
}

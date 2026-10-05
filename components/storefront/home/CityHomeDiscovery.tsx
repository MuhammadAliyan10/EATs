import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Store } from "lucide-react";
import type { CityHomeCategory, CityHomeData } from "@/lib/storefront/city-home-data";
import type { CityDealSummary } from "@/lib/storefront/city-deals-types";
import { HomeWelcomeHeader } from "@/components/storefront/home/HomeWelcomeHeader";
import { HomeDealsRail } from "@/components/storefront/home/HomeDealsRail";
import { HomeDiscoveryRails } from "@/components/storefront/home/HomeDiscoveryRails";
import { MarketplaceAnnouncementsTop, MarketplaceHero, MarketplaceHomeContent, MarketplacePromotions } from "@/components/storefront/home/MarketplaceHomeContent";
import type { MarketplaceHomeSection } from "@/lib/storefront/marketplace-content";

function DiscoveryRail({ title, subtitle, seeAllHref, children }: {
  title: string;
  subtitle?: string;
  seeAllHref?: string;
  children: React.ReactNode;
}) {
  return <section className="space-y-3 scroll-mt-20" aria-label={title}>
    <header className="flex min-h-9 items-end justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-lg font-bold leading-tight tracking-tight text-foreground sm:text-xl">{title}</h2>
        {subtitle ? <p className="mt-0.5 text-sm text-muted-foreground">{subtitle}</p> : null}
      </div>
      {seeAllHref ? <Link href={seeAllHref} className="inline-flex min-h-9 shrink-0 items-center gap-1 text-sm font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">See all <ArrowRight className="size-4" aria-hidden="true" /></Link> : null}
    </header>
    {children}
  </section>;
}

export function QuickCategoryRail({ categories, citySlug }: { categories: CityHomeCategory[]; citySlug: string }) {
  if (!categories.length) return null;
  return <nav aria-label="Browse food categories" className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0">
    <ul className="flex w-max gap-2 py-0.5">
      {categories.map((category) => <li key={category.id}>
        <Link href={`/${citySlug}/menu?tag=${encodeURIComponent(category.slug)}`} aria-label={`Browse ${category.name}, ${category.itemCount} available items`} className="inline-flex min-h-9 items-center gap-2 rounded-full border border-border/70 bg-card px-3 text-sm font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span className="flex size-5 items-center justify-center rounded-full bg-primary/10 text-[10px] font-bold text-primary" aria-hidden="true">{category.name.slice(0, 1).toUpperCase()}</span>
          {category.name}
        </Link>
      </li>)}
    </ul>
  </nav>;
}

function HomeRestaurantLogoRail({ restaurants, citySlug }: { restaurants: CityHomeData["restaurants"]; citySlug: string }) {
  if (!restaurants.length) return null;

  return <DiscoveryRail title="Restaurants" seeAllHref={`/${citySlug}/restaurants`}>
    <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0" aria-label="Restaurants; scroll horizontally" tabIndex={0}>
      <ul className="flex w-max snap-x snap-proximity gap-2.5 pb-1">
        {restaurants.map((restaurant) => <li key={restaurant.id} className="w-[88px] shrink-0 snap-start min-[390px]:w-[96px] sm:w-[108px]">
          <Link href={`/${restaurant.citySlug || citySlug}/menu?restaurant=${encodeURIComponent(restaurant.slug)}`} aria-label={`Browse ${restaurant.name} menu`} className="group flex min-h-[104px] flex-col items-center justify-center gap-2 rounded-xl bg-muted/60 px-2 py-2.5 text-center transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
            <span className="relative flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-background sm:size-14">
              {restaurant.logoUrl ? <Image src={restaurant.logoUrl} alt="" fill sizes="56px" loading="lazy" unoptimized className="object-contain p-1" /> : <span className="text-base font-semibold text-muted-foreground" aria-hidden="true">{restaurant.name.trim().slice(0, 1).toUpperCase() || <Store className="size-5" />}</span>}
            </span>
            <span className="block w-full truncate text-center text-[11px] font-medium leading-4 text-foreground group-hover:text-primary" title={restaurant.name}>{restaurant.name}</span>
          </Link>
        </li>)}
      </ul>
    </div>
  </DiscoveryRail>;
}

export function CityHomeDiscovery({ data, citySlug, deals, marketplace, failed }: {
  data: CityHomeData;
  citySlug: string;
  deals: CityDealSummary[];
  marketplace: MarketplaceHomeSection[];
  failed: { discovery: boolean; deals: boolean; marketplace: boolean };
}) {
  const popularIds = new Set(data.popular.map((product) => product.item.id));
  const featuredFallback = data.featured.filter((product) => !popularIds.has(product.item.id));
  const primaryProducts = data.popular.length ? data.popular : featuredFallback;
  const luckyProducts = [...new Map([...data.popular, ...data.featured].map((product) => [product.item.id, product])).values()];
  const primaryTitle = data.popular.length ? "Popular right now" : "Menu picks";
  const primarySubtitle = data.popular.length ? "Most ordered in your city over the past 30 days" : "A selection from restaurants in your city";

  return <div className="w-full min-w-0">
    <MarketplaceAnnouncementsTop sections={marketplace} />
    <MarketplaceHero sections={marketplace} />
    <HomeWelcomeHeader citySlug={citySlug} luckyProducts={luckyProducts} />
    <main className="mx-auto flex w-full max-w-[1440px] flex-col gap-6 px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-4 sm:gap-8 sm:px-6 sm:pb-12 lg:gap-9 lg:px-8">
      <HomeRestaurantLogoRail restaurants={data.restaurants} citySlug={citySlug} />
      <QuickCategoryRail categories={data.categories} citySlug={citySlug} />
      <HomeDiscoveryRails citySlug={citySlug} products={primaryProducts} restaurants={data.restaurants} productTitle={primaryTitle} productSubtitle={primarySubtitle} />
      <MarketplacePromotions sections={marketplace} />
      {deals.length ? <DiscoveryRail title="Deals worth checking" subtitle="Current offers you can order" seeAllHref={`/${citySlug}/deals`}><HomeDealsRail deals={deals.slice(0, 6)} inset="parent" /></DiscoveryRail> : null}
      {!data.popular.length && !data.featured.length && !data.restaurants.length ? <section className="rounded-xl border border-dashed bg-card px-5 py-10 text-center" role="status">
        <h2 className="text-lg font-bold">No restaurants in {citySlug.replace(/eats$/i, "").replaceAll("-", " ")} yet</h2>
        <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">We’re getting your local food options ready. Please check back soon.</p>
        <Link href="/" className="mt-4 inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground">Choose another city</Link>
      </section> : null}
      {failed.discovery || failed.deals || failed.marketplace ? <p role="status" className="text-xs text-muted-foreground">{failed.discovery && failed.deals ? "Some home picks are temporarily unavailable." : failed.discovery ? "Some food and restaurant picks are temporarily unavailable." : failed.deals ? "Deals are temporarily unavailable." : "Some featured picks are temporarily unavailable."}</p> : null}
      <MarketplaceHomeContent sections={marketplace} />
    </main>
  </div>;
}

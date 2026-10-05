import Link from "next/link";
import { getImageProps } from "next/image";
import { ArrowRight, ImageOff } from "lucide-react";
import { StorefrontProductCard } from "@/components/storefront/StorefrontProductCard";
import { HomeRestaurantCard } from "@/components/storefront/home/HomeDiscoveryRails";
import { HomeDealsRail } from "@/components/storefront/home/HomeDealsRail";
import type { MarketplaceHomeEntity, MarketplaceHomeSection } from "@/lib/storefront/marketplace-content";
import { CampaignAnalyticsBoundary } from "@/components/storefront/analytics/CampaignAnalyticsBoundary";

function CampaignImage({ src, mobileSrc, alt, priority = false, sizes }: {
  src: string | null; mobileSrc?: string | null; alt: string; priority?: boolean; sizes: string;
}) {
  const desktopSrc = src ?? mobileSrc;
  if (!desktopSrc) return <span className="absolute inset-0 flex items-center justify-center bg-muted text-muted-foreground"><ImageOff className="size-7" aria-hidden="true" /></span>;
  const common = { alt, sizes, quality: 80 };
  const { props: desktop } = getImageProps({ ...common, src: desktopSrc, width: 1800, height: 760, ...(priority ? { fetchPriority: "high" as const, loading: "eager" as const } : {}) });
  const mobile = mobileSrc && src ? getImageProps({ ...common, src: mobileSrc, width: 800, height: 900 }).props.srcSet : null;
  return <picture className="absolute inset-0 block">
    {mobile ? <source media="(max-width: 639px)" srcSet={mobile} sizes={sizes} /> : null}
    <img {...desktop} alt={alt} className="size-full object-cover" />
  </picture>;
}

function EntityRail({ section }: { section: MarketplaceHomeSection }) {
  const restaurants = section.entities.flatMap((entity) => entity.type === "restaurant" ? [entity.restaurant] : []);
  const products = section.entities.flatMap((entity) => entity.type === "item" ? [entity.product] : []);
  const deals = section.entities.flatMap((entity) => entity.type === "deal" ? [entity.deal] : []);
  if (section.collectionType === "deals") return <HomeDealsRail deals={deals} inset="section" />;
  return <div className="flex snap-x snap-proximity gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:px-6 lg:px-0" aria-label={`${section.title}; scroll horizontally`} tabIndex={0}>
    {section.collectionType === "restaurants" ? restaurants.slice(0, 8).map((restaurant) => <HomeRestaurantCard key={restaurant.id} restaurant={restaurant} />)
      : products.slice(0, 8).map((product, index) => <div key={product.item.id} className="w-[57%] shrink-0 snap-start min-[390px]:w-[53%] min-[440px]:w-[46%] sm:w-[34%] md:w-[27%] lg:w-[22%]">
        <StorefrontProductCard item={product.item} restaurant={product.restaurant} categoryName={product.categoryName} canOrder={product.canOrder} dineInOnly={product.dineInOnly} variant="rail" priority={index < 2} />
      </div>)}
  </div>;
}

function CampaignSection({ section, priority }: { section: MarketplaceHomeSection; priority: boolean }) {
  if (section.type === "hero") return <CampaignAnalyticsBoundary campaignId={section.campaignId} citySlug={section.citySlug}><section aria-label={section.title} className="relative min-h-52 w-full overflow-hidden bg-neutral-900 sm:min-h-72 lg:min-h-80">
    <CampaignImage src={section.imageUrl} mobileSrc={section.mobileImageUrl} alt={section.title} priority={priority} sizes="100vw" />
    <div className="absolute inset-0 bg-gradient-to-r from-black/75 via-black/35 to-transparent" aria-hidden="true" />
    <div className="relative z-10 flex min-h-52 max-w-2xl flex-col items-start justify-center gap-2 p-5 text-white sm:min-h-72 sm:p-9 lg:min-h-80 lg:p-12">
      <h1 className="text-2xl font-bold leading-tight sm:text-4xl">{section.title}</h1>
      {section.subtitle ? <p className="max-w-xl text-sm text-white/90 sm:text-base">{section.subtitle}</p> : null}
      {section.ctaHref && section.ctaLabel ? <Link href={section.ctaHref} className="mt-1 inline-flex min-h-11 items-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-white hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">{section.ctaLabel}<ArrowRight className="size-4" aria-hidden="true" /></Link> : null}
    </div>
  </section></CampaignAnalyticsBoundary>;

  if (section.type === "announcement") return <CampaignAnalyticsBoundary campaignId={section.campaignId} citySlug={section.citySlug}><aside role="status" className="flex w-full items-center justify-between gap-3 border-b border-primary/10 bg-primary/5 px-4 py-3 sm:px-6 lg:px-8">
    <div className="min-w-0"><p className="truncate text-sm font-semibold text-foreground">{section.title}</p>{section.message ? <p className="line-clamp-2 text-xs text-muted-foreground">{section.message}</p> : null}</div>
    {section.ctaHref && section.ctaLabel ? <Link className="inline-flex min-h-10 shrink-0 items-center gap-1 text-sm font-semibold text-primary" href={section.ctaHref}>{section.ctaLabel}<ArrowRight className="size-4" aria-hidden="true" /></Link> : null}
  </aside></CampaignAnalyticsBoundary>;

  if (section.type === "banner") return <CampaignAnalyticsBoundary campaignId={section.campaignId} citySlug={section.citySlug}><Link href={section.ctaHref!} className={`group relative block min-h-28 w-full overflow-hidden sm:min-h-32 ${section.imageUrl ? "bg-muted" : "border-y border-primary/10 bg-primary/5"}`}>
    {section.imageUrl ? <><CampaignImage src={section.imageUrl} alt={section.title} sizes="100vw" /><div className="absolute inset-0 bg-gradient-to-r from-black/70 to-transparent" aria-hidden="true" /></> : null}
    <div className={`relative z-10 flex min-h-28 flex-col justify-center px-5 py-4 sm:px-7 ${section.imageUrl ? "text-white" : "text-foreground"}`}><p className="font-bold">{section.title}</p>{section.subtitle ? <p className={section.imageUrl ? "text-sm text-white/90" : "text-sm text-muted-foreground"}>{section.subtitle}</p> : null}{section.ctaLabel ? <span className={`mt-1 inline-flex items-center gap-1 text-sm font-semibold ${section.imageUrl ? "" : "text-primary"}`}>{section.ctaLabel}<ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" /></span> : null}</div>
  </Link></CampaignAnalyticsBoundary>;

  if (!section.entities.length) return null;
  return <CampaignAnalyticsBoundary campaignId={section.campaignId} citySlug={section.citySlug}><section className="mx-auto w-full max-w-7xl space-y-3" aria-label={section.title}>
    <header className="flex items-end justify-between gap-3 px-4 sm:px-6 lg:px-0"><div className="min-w-0"><h2 className="text-lg font-bold leading-tight sm:text-xl">{section.title}</h2>{section.subtitle ? <p className="text-sm text-muted-foreground">{section.subtitle}</p> : null}</div>
      {section.ctaHref && section.ctaLabel ? <Link className="inline-flex min-h-9 shrink-0 items-center gap-1 text-sm font-semibold text-primary" href={section.ctaHref}>{section.ctaLabel}<ArrowRight className="size-4" aria-hidden="true" /></Link> : null}
    </header>
    <EntityRail section={section} />
  </section></CampaignAnalyticsBoundary>;
}

export function MarketplaceHero({ sections }: { sections: MarketplaceHomeSection[] }) {
  const hero = sections.find((section) => section.type === "hero");
  return hero ? <CampaignSection section={hero} priority /> : null;
}

/** Announcements lead the city experience, flush below the city navbar. */
export function MarketplaceAnnouncementsTop({ sections }: { sections: MarketplaceHomeSection[] }) {
  const announcements = sections.filter((section) => section.type === "announcement");
  return announcements.length ? <div className="flex w-full flex-col">{announcements.map((section, index) => <CampaignSection key={`${section.type}-${section.title}-${index}`} section={section} priority={false} />)}</div> : null;
}

/** Restaurant-specific announcement bars sit directly beneath the storefront navbar. */
export function MarketplaceRestaurantAnnouncements({ sections }: { sections: MarketplaceHomeSection[] }) {
  return sections.length ? <div className="flex w-full flex-col">{sections.map((section, index) => <CampaignSection key={`${section.campaignId}-${index}`} section={section} priority={false} />)}</div> : null;
}

/** Promotional banners follow the first discovery rail. */
export function MarketplacePromotions({ sections }: { sections: MarketplaceHomeSection[] }) {
  const promotions = sections.filter((section) => section.type === "banner");
  return promotions.length ? <div className="relative left-1/2 w-screen max-w-[100vw] -translate-x-1/2 flex shrink-0 flex-col">{promotions.map((section, index) => <CampaignSection key={`${section.type}-${section.title}-${index}`} section={section} priority={index === 0} />)}</div> : null;
}

/** Curated collections are deliberately the final content on the city page. */
export function MarketplaceHomeContent({ sections }: { sections: MarketplaceHomeSection[] }) {
  const ordered = sections.filter((section) => section.type === "collection" && section.entities.length > 0);
  return <div className="flex w-full flex-col gap-5 sm:gap-7">
    {ordered.map((section, index) => <CampaignSection key={`${section.type}-${section.title}-${index}`} section={section} priority={false} />)}
  </div>;
}

export function replaceMarketplaceDeals(sections: MarketplaceHomeSection[], dealsById: ReadonlyMap<string, import("@/lib/storefront/city-deals-types").CityDealSummary>): MarketplaceHomeSection[] {
  return sections.flatMap((section) => {
    if (section.collectionType !== "deals") return [section];
    const entities: MarketplaceHomeEntity[] = section.entities.flatMap((entity) => {
      if (entity.type !== "deal") return [];
      const deal = dealsById.get(entity.id);
      return deal ? [{ type: "deal" as const, id: deal.id, deal }] : [];
    });
    return entities.length ? [{ ...section, entities }] : [];
  });
}

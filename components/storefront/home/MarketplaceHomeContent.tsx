import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ImageOff } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { CityDealSummary } from "@/lib/storefront/city-deals-types";
import type { MarketplaceHomeSection } from "@/lib/storefront/marketplace-content";

function Artwork({ src, mobileSrc, alt, priority = false }: { src: string | null; mobileSrc?: string | null; alt: string; priority?: boolean }) {
  if (!src && !mobileSrc) return <span className="flex size-full items-center justify-center bg-muted text-muted-foreground"><ImageOff className="size-7" aria-hidden="true" /></span>;
  return <>
    {mobileSrc ? <Image src={mobileSrc} alt={alt} fill sizes="100vw" priority={priority} loading={priority ? "eager" : "lazy"} className="object-cover sm:hidden" /> : null}
    <Image src={src ?? mobileSrc!} alt={alt} fill sizes="(max-width: 640px) 100vw, 1200px" priority={priority} loading={priority ? "eager" : "lazy"} className={mobileSrc ? "hidden object-cover sm:block" : "object-cover"} />
  </>;
}

export function MarketplaceHomeContent({ sections, deals }: { sections: MarketplaceHomeSection[]; deals: CityDealSummary[] }) {
  const eligibleDealIds = new Set(deals.map((deal) => deal.id));
  const hero = sections.find((section) => section.type === "hero");
  const remaining = sections.filter((section) => section.id !== hero?.id).flatMap((section) => {
    const entities = section.collectionType === "deals" ? section.entities.filter((entity) => eligibleDealIds.has(entity.id)) : section.entities;
    return section.type === "collection" && !entities.length ? [] : [{ ...section, entities }];
  });
  return <>
    {hero ? <section aria-label={hero.title} className="relative mx-auto mt-3 min-h-52 w-[calc(100%-2rem)] max-w-7xl overflow-hidden rounded-xl bg-neutral-900 sm:mt-5 sm:min-h-72 sm:w-[calc(100%-3rem)] lg:min-h-80">
      <Artwork src={hero.imageUrl} mobileSrc={hero.mobileImageUrl} alt="" priority />
      <div className="absolute inset-0 bg-gradient-to-r from-black/75 via-black/35 to-transparent" aria-hidden="true" />
      <div className="relative z-10 flex min-h-52 max-w-2xl flex-col items-start justify-center gap-2 p-5 text-white sm:min-h-72 sm:p-9 lg:min-h-80 lg:p-12">
        <h1 className="text-2xl font-bold leading-tight sm:text-4xl">{hero.title}</h1>
        {hero.subtitle ? <p className="max-w-xl text-sm text-white/90 sm:text-base">{hero.subtitle}</p> : null}
        {hero.ctaHref && hero.ctaLabel ? <Link href={hero.ctaHref} className="mt-1 inline-flex min-h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">{hero.ctaLabel}<ArrowRight className="size-4" aria-hidden="true" /></Link> : null}
      </div>
    </section> : null}
    {remaining.map((section) => section.type === "announcement" ? <aside key={section.id} role="status" className="mx-auto flex w-full max-w-7xl items-center justify-between gap-3 bg-primary/5 px-4 py-3 sm:rounded-lg sm:px-5">
      <div className="min-w-0"><p className="truncate text-sm font-semibold text-foreground">{section.title}</p>{section.message ? <p className="line-clamp-2 text-xs text-muted-foreground">{section.message}</p> : null}</div>
      {section.ctaHref && section.ctaLabel ? <Link className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-primary" href={section.ctaHref}>{section.ctaLabel}<ArrowRight className="size-4" /></Link> : null}
    </aside> : section.type === "banner" ? <Link key={section.id} href={section.ctaHref!} className="group relative mx-auto block min-h-28 w-full max-w-7xl overflow-hidden bg-muted sm:rounded-xl">
      <Artwork src={section.imageUrl} alt="" />
      <div className="absolute inset-0 bg-gradient-to-r from-black/70 to-transparent" aria-hidden="true" />
      <div className="relative z-10 flex min-h-28 flex-col justify-center px-5 py-4 text-white sm:px-7"><p className="font-bold">{section.title}</p>{section.subtitle ? <p className="text-sm text-white/90">{section.subtitle}</p> : null}{section.ctaLabel ? <span className="mt-1 inline-flex items-center gap-1 text-sm font-semibold">{section.ctaLabel}<ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" /></span> : null}</div>
    </Link> : <section key={section.id} className="mx-auto w-full max-w-7xl space-y-3 px-4 sm:px-6 lg:px-8" aria-label={section.title}>
      <header><h2 className="text-lg font-bold leading-tight sm:text-xl">{section.title}</h2>{section.subtitle ? <p className="text-sm text-muted-foreground">{section.subtitle}</p> : null}</header>
      <div className="flex snap-x snap-proximity gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label={`${section.title}; scroll horizontally`}>
        {section.entities.slice(0, 8).map((entity) => <Link key={entity.id} href={entity.href} className="group w-[58%] shrink-0 snap-start overflow-hidden rounded-lg border bg-card sm:w-[34%] md:w-[25%] lg:w-[20%]">
          <div className="relative aspect-[16/10] bg-muted">{entity.imageUrl ? <Artwork src={entity.imageUrl} alt="" /> : <span className="flex size-full items-center justify-center"><Badge variant="secondary">{entity.entityType === "restaurant" ? "Restaurant" : entity.entityType === "deal" ? "Deal" : "Eats pick"}</Badge></span>}</div>
          <div className="p-3"><h3 className="truncate text-sm font-semibold">{entity.title}</h3><p className="truncate text-xs text-muted-foreground">{entity.subtitle}</p>{entity.price !== null ? <p className="mt-2 text-sm font-bold">Rs. {entity.price.toLocaleString()}</p> : null}</div>
        </Link>)}
      </div>
    </section>)}
  </>;
}

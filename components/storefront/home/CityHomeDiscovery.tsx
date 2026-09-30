import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Bike, Clock3, MapPin, ShoppingBag, Star, Utensils } from "lucide-react";
import { StorefrontProductCard } from "@/components/storefront/StorefrontProductCard";
import { Badge } from "@/components/ui/badge";
import { formatCurrency } from "@/lib/utils";
import type { CityHomeCategory, CityHomeData, CityHomeDeal, CityHomeProduct, CityHomeRestaurant } from "@/lib/storefront/city-home-data";
import { HomeWelcomeHeader } from "@/components/storefront/home/HomeWelcomeHeader";

function DiscoveryRail({
  title,
  subtitle,
  seeAllHref,
  id,
  children,
}: {
  title: string;
  subtitle?: string;
  seeAllHref?: string;
  id?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="space-y-3 scroll-mt-20" aria-label={title}>
      <header className="flex min-h-10 items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold tracking-tight text-zinc-950 sm:text-xl">{title}</h2>
          {subtitle ? <p className="mt-0.5 text-sm text-muted-foreground">{subtitle}</p> : null}
        </div>
        {seeAllHref ? <Link href={seeAllHref} className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">See all <ArrowRight className="size-4" aria-hidden="true" /></Link> : null}
      </header>
      <div tabIndex={0} aria-label={`${title} items; scroll horizontally`} className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 outline-none focus-visible:ring-2 focus-visible:ring-ring sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0 [&::-webkit-scrollbar]:hidden [scrollbar-width:none]">
        {children}
      </div>
    </section>
  );
}

export function CityHomeHero({ hero }: { hero: CityHomeData["hero"] }) {
  if (!hero) return null;
  return (
    <section className="relative isolate h-[228px] w-full overflow-hidden bg-zinc-900 sm:h-[250px] lg:h-[300px]" aria-label="Featured on Eats">
      <Image src={hero.imageUrl} alt="" fill loading="eager" sizes="100vw" className="-z-20 object-cover" />
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-black/80 via-black/50 to-black/10" />
      <div className="flex h-full max-w-2xl flex-col items-start justify-center gap-2.5 px-5 py-5 sm:px-8 lg:px-12">
        <p className="text-[11px] font-bold tracking-[0.18em] text-orange-300">{hero.eyebrow}</p>
        <h1 className="line-clamp-2 max-w-xl text-2xl font-extrabold leading-tight text-white sm:text-3xl lg:text-4xl">{hero.title}</h1>
        <Link href={hero.href} className="mt-1 inline-flex min-h-10 items-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black">
          Explore now <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}

export function QuickCategoryRail({ categories, citySlug }: { categories: CityHomeCategory[]; citySlug: string }) {
  if (!categories.length) return null;
  return (
    <nav aria-label="Browse food categories" className="-mx-4 overflow-x-auto px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0 [&::-webkit-scrollbar]:hidden [scrollbar-width:none]">
      <ul className="flex w-max gap-2 py-0.5">
        {categories.map((category, index) => (
          <li key={category.id}>
            <Link href={`/${citySlug}/menu`} aria-label={`Browse ${category.name}, ${category.itemCount} available items`} className="inline-flex min-h-10 items-center gap-2 rounded-full border border-zinc-200 bg-white px-3.5 text-sm font-medium text-zinc-800 transition-colors hover:border-primary/40 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span className={`flex size-6 items-center justify-center rounded-full text-[11px] font-bold text-white ${index % 4 === 0 ? "bg-orange-500" : index % 4 === 1 ? "bg-rose-500" : index % 4 === 2 ? "bg-amber-600" : "bg-emerald-600"}`} aria-hidden="true">{category.name.slice(0, 1).toUpperCase()}</span>
              {category.name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function ProductDiscoveryRail({
  title,
  subtitle,
  products,
  citySlug,
}: {
  title: string;
  subtitle?: string;
  products: CityHomeProduct[];
  citySlug: string;
}) {
  if (!products.length) return null;
  return (
    <DiscoveryRail title={title} subtitle={subtitle} seeAllHref={`/${citySlug}/menu`}>
      {products.map((product) => (
        <div className="w-[56%] shrink-0 snap-start sm:w-[34%] md:w-[27%] lg:w-[22%]" key={product.item.id}>
          <StorefrontProductCard item={product.item} restaurant={product.restaurant} categoryName={product.categoryName} canOrder={product.canOrder} variant="rail" />
        </div>
      ))}
    </DiscoveryRail>
  );
}

function DealCard({ deal }: { deal: CityHomeDeal }) {
  const discount = deal.originalPrice > 0 ? Math.max(0, Math.round((1 - deal.dealPrice / deal.originalPrice) * 100)) : 0;
  return (
    <Link href={`/${deal.citySlug}/${deal.restaurantSlug}`} className="group w-[56%] shrink-0 snap-start overflow-hidden rounded-xl border border-zinc-200 bg-white transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-[34%] md:w-[27%] lg:w-[22%]">
      <div className="relative aspect-[16/9] overflow-hidden bg-orange-50">
        {deal.imageUrl ? <Image src={deal.imageUrl} alt="" fill sizes="(max-width: 639px) 70vw, 330px" className="object-cover transition-transform duration-300 group-hover:scale-[1.02]" /> : <div className="flex size-full items-center justify-center text-primary"><ShoppingBag className="size-9" aria-hidden="true" /></div>}
        {discount > 0 ? <Badge className="absolute left-3 top-3 bg-primary text-primary-foreground">{discount}% off</Badge> : null}
        {!deal.isOpen ? <Badge variant="secondary" className="absolute right-3 top-3">Closed</Badge> : null}
      </div>
      <div className="space-y-1.5 p-3">
        <h3 className="line-clamp-1 text-sm font-bold text-zinc-950">{deal.name}</h3>
        <p className="truncate text-xs text-muted-foreground">{deal.restaurantName}</p>
        {deal.description ? <p className="line-clamp-1 text-xs text-muted-foreground">{deal.description}</p> : null}
        <div className="flex items-baseline gap-2 pt-0.5"><span className="text-sm font-bold text-zinc-950">{formatCurrency(deal.dealPrice)}</span>{deal.originalPrice > deal.dealPrice ? <span className="text-xs text-muted-foreground line-through">{formatCurrency(deal.originalPrice)}</span> : null}</div>
      </div>
    </Link>
  );
}

function RestaurantCard({ restaurant }: { restaurant: CityHomeRestaurant }) {
  return (
    <Link href={`/${restaurant.citySlug}/${restaurant.slug}`} className="group w-[58%] shrink-0 snap-start overflow-hidden rounded-xl border border-zinc-200 bg-white transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-[36%] md:w-[27%] lg:w-[22%]">
      <div className="relative aspect-[16/9] overflow-hidden bg-zinc-100">
        {restaurant.imageUrl ? <Image src={restaurant.imageUrl} alt={`${restaurant.name} restaurant`} fill sizes="(max-width: 639px) 58vw, 280px" className="object-cover transition-transform duration-300 group-hover:scale-[1.02]" /> : <div className="flex size-full items-center justify-center text-zinc-400"><Utensils className="size-8" aria-hidden="true" /></div>}
        <Badge className={`absolute left-2.5 top-2.5 ${restaurant.isOpen ? "bg-emerald-600 text-white hover:bg-emerald-600" : "bg-zinc-700 text-white hover:bg-zinc-700"}`}>{restaurant.isPaused ? "Paused" : restaurant.isOpen ? "Open" : "Closed"}</Badge>
      </div>
      <div className="space-y-1.5 p-3">
        <h3 className="truncate text-sm font-bold text-zinc-950">{restaurant.name}</h3>
        <div className="flex min-h-4 items-center gap-3 text-xs text-muted-foreground">
          {restaurant.rating !== null && restaurant.reviewCount > 0 ? <span className="inline-flex items-center gap-1" aria-label={`${restaurant.rating.toFixed(1)} stars from ${restaurant.reviewCount} reviews`}><Star className="size-3.5 fill-amber-400 text-amber-500" aria-hidden="true" />{restaurant.rating.toFixed(1)} ({restaurant.reviewCount})</span> : null}
          {restaurant.distanceKm !== null ? <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" aria-hidden="true" />{restaurant.distanceKm.toFixed(1)} km</span> : null}
        </div>
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          {restaurant.deliveryEnabled ? <span className="inline-flex items-center gap-1"><Bike className="size-3.5" aria-hidden="true" />Delivery</span> : null}
          {restaurant.pickupEnabled ? <span className="inline-flex items-center gap-1"><Clock3 className="size-3.5" aria-hidden="true" />Pickup</span> : null}
        </div>
        {restaurant.location ? <p className="truncate text-xs text-muted-foreground">{restaurant.location}</p> : null}
      </div>
    </Link>
  );
}

export function CityHomeDiscovery({ data, citySlug }: { data: CityHomeData; citySlug: string }) {
  const popularIds = new Set(data.popular.map((product) => product.item.id));
  const distinctTrending = data.trending.filter((product) => !popularIds.has(product.item.id));
  return (
    <div className="w-full">
      <HomeWelcomeHeader citySlug={citySlug} />
      <CityHomeHero hero={data.hero} />
      <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-7 px-4 pb-[calc(4rem+env(safe-area-inset-bottom))] pt-4 sm:gap-9 sm:px-6 sm:pb-10 lg:gap-10 lg:px-8">
        <QuickCategoryRail categories={data.categories} citySlug={citySlug} />
        <ProductDiscoveryRail title="Popular near you" subtitle="Most ordered in the last 30 days" products={data.popular} citySlug={citySlug} />
        <ProductDiscoveryRail title="Trending this week" subtitle="Most ordered in the last 7 days" products={distinctTrending} citySlug={citySlug} />
        <ProductDiscoveryRail title="Featured picks" subtitle="Highlighted by restaurants" products={data.featured} citySlug={citySlug} />
        {data.deals.length ? <DiscoveryRail id="deals" title="Today’s deals" subtitle="Real offers available from local restaurants">{data.deals.map((deal) => <DealCard key={deal.id} deal={deal} />)}</DiscoveryRail> : null}
        {data.restaurants.length ? <DiscoveryRail id="restaurants" title="Restaurants near you" subtitle="Explore active restaurants in your city" seeAllHref={`/${citySlug}/restaurants`}>{data.restaurants.map((restaurant) => <RestaurantCard key={restaurant.id} restaurant={restaurant} />)}</DiscoveryRail> : null}
      </div>
    </div>
  );
}

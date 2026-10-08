import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { HomeDealsRail } from "@/components/storefront/home/HomeDealsRail";
import { PersonalizedHomeFeed } from "@/components/storefront/home/PersonalizedHomeFeed";
import type { PublicHomeFeed } from "@/lib/storefront/personalized-home-feed";
import type { CityDealSummary } from "@/lib/storefront/city-deals-types";

const EMPTY_FEED: PublicHomeFeed = {
  epoch: "cold-start", sections: [], dealIds: [], dealTitle: "Deals worth checking",
};

async function resolveFeed(feed: Promise<PublicHomeFeed>): Promise<PublicHomeFeed> {
  try {
    return await feed;
  } catch (error) {
    console.error("[storefront] Personalized home feed could not be loaded", error);
    return EMPTY_FEED;
  }
}

export async function PersonalizedHomeFeedServer({ citySlug, feed }: { citySlug: string; feed: Promise<PublicHomeFeed> }) {
  const initialFeed = await resolveFeed(feed);
  return <PersonalizedHomeFeed citySlug={citySlug} initialFeed={initialFeed} />;
}

export async function PersonalizedHomeDealsServer({ citySlug, deals, feed }: {
  citySlug: string;
  deals: CityDealSummary[];
  feed: Promise<PublicHomeFeed>;
}) {
  const initialFeed = await resolveFeed(feed);
  const rank = new Map(initialFeed.dealIds.map((id, index) => [id, index]));
  const orderedDeals = [...deals].sort((left, right) => (rank.get(left.id) ?? Number.MAX_SAFE_INTEGER) - (rank.get(right.id) ?? Number.MAX_SAFE_INTEGER));
  if (!orderedDeals.length) return null;
  return <section className="space-y-3 scroll-mt-20" aria-label={initialFeed.dealTitle}>
    <header className="flex min-h-9 items-end justify-between gap-3">
      <div className="min-w-0"><h2 className="text-lg font-bold leading-tight tracking-tight text-foreground sm:text-xl">{initialFeed.dealTitle}</h2><p className="mt-0.5 text-sm text-muted-foreground">Current offers you can order</p></div>
      <Link href={`/${citySlug}/deals`} className="inline-flex min-h-9 shrink-0 items-center gap-1 text-sm font-semibold text-primary hover:underline">See all <ArrowRight className="size-4" aria-hidden="true" /></Link>
    </header>
    <HomeDealsRail deals={orderedDeals.slice(0, 6)} inset="parent" />
  </section>;
}

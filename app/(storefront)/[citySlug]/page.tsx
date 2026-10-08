import type { Metadata } from "next";
import { CityHomeDiscovery } from "@/components/storefront/home/CityHomeDiscovery";
import { getCityHomeData, type CityHomeData } from "@/lib/storefront/city-home-data";
import { getCityDealsByIds, getCityDealsPage } from "@/server/actions/city-deals";
import type { CityDealSummary } from "@/lib/storefront/city-deals-types";
import type { CityMenuSmartFilters } from "@/lib/storefront/city-menu-types";
import { getMarketplaceHomeContent } from "@/lib/storefront/marketplace-content";
import { replaceMarketplaceDeals } from "@/components/storefront/home/MarketplaceHomeContent";
import { getCustomerSession } from "@/lib/auth/customer-session";
import { getPersonalizedHomeFeed } from "@/lib/storefront/personalized-home-feed";

export async function generateMetadata({ params }: { params: Promise<{ citySlug: string }> }): Promise<Metadata> {
  const { citySlug } = await params;
  const cityName = citySlug.replace(/eats$/i, "").replaceAll("-", " ").replace(/\b\w/g, (letter) => letter.toUpperCase()).trim();
  const title = `Food, Restaurants & Deals in ${cityName}`;
  const description = `Discover popular food, local restaurant menus, and current deals in ${cityName}. Browse Eats and find your next meal.`;
  return {
    title,
    description,
    alternates: { canonical: `/${encodeURIComponent(citySlug)}` },
    openGraph: { title, description, url: `/${encodeURIComponent(citySlug)}`, siteName: "Eats", type: "website" },
    twitter: { card: "summary_large_image", title, description, images: ["/og-image.jpg"] },
  };
}

const EMPTY_HOME: CityHomeData = { categories: [], popular: [], featured: [], restaurants: [] };
const EMPTY_FEED = { epoch: "cold-start", sections: [], dealIds: [], dealTitle: "Deals worth checking" };
const defaultSmartFilters: CityMenuSmartFilters = {
  product: { spicy: false, sweet: false, vegetarian: false, drinks: false, featured: false, popular: false, isNew: false },
  fulfillment: { delivery: false, pickup: false, dineIn: false },
  availability: { openNow: false },
  location: { nearMe: false },
};

export default async function CityPortalPage({ params }: { params: Promise<{ citySlug: string }> }) {
  const { citySlug } = await params;
  const customerPromise = getCustomerSession();
  const feedPromise = customerPromise.then((customer) => getPersonalizedHomeFeed({
    citySlug,
    customer: customer ? { customerAccountId: customer.id } : null,
  })).catch((error) => {
    console.error("[storefront] Personalized home feed could not be loaded", error);
    return EMPTY_FEED;
  });
  const [discoveryResult, dealsResult, marketplaceResult] = await Promise.allSettled([
    getCityHomeData(citySlug, null),
    getCityDealsPage({ citySlug, search: "", types: [], smartFilters: defaultSmartFilters, cursor: null, limit: 6 }),
    getMarketplaceHomeContent(citySlug),
  ]);
  const data = discoveryResult.status === "fulfilled" ? discoveryResult.value : EMPTY_HOME;
  const deals: CityDealSummary[] = dealsResult.status === "fulfilled" ? dealsResult.value.items.slice(0, 6) : [];
  const cmsPayload = marketplaceResult.status === "fulfilled" ? marketplaceResult.value : { sections: [], dealSelections: [] };
  if (marketplaceResult.status === "rejected") console.error("[storefront] Marketplace content could not be loaded", marketplaceResult.reason);
  const dealGroups = new Map<string, { capability: "all" | "delivery" | "pickup" | "dine_in"; ids: string[] }>();
  for (const selection of cmsPayload.dealSelections) {
    const group = dealGroups.get(selection.capability) ?? { capability: selection.capability, ids: [] };
    if (!group.ids.includes(selection.id)) group.ids.push(selection.id);
    dealGroups.set(selection.capability, group);
  }
  const dealResults = await Promise.allSettled([...dealGroups.values()].map((group) => getCityDealsByIds({ citySlug, ids: group.ids, capability: group.capability })));
  const cmsDealById = new Map<string, CityDealSummary>();
  let marketplaceDealFailed = false;
  dealResults.forEach((result) => {
    if (result.status === "rejected") {
      marketplaceDealFailed = true;
      console.error("[storefront] Marketplace deal references could not be resolved", result.reason);
      return;
    }
    for (const deal of result.value.items) cmsDealById.set(deal.id, deal);
  });
  const marketplace = replaceMarketplaceDeals(cmsPayload.sections, cmsDealById);
  return <CityHomeDiscovery
    data={data}
    feedPromise={feedPromise}
    citySlug={citySlug}
    deals={deals}
    marketplace={marketplace}
    failed={{ discovery: discoveryResult.status === "rejected", deals: dealsResult.status === "rejected", marketplace: marketplaceResult.status === "rejected" || marketplaceDealFailed }}
  />;
}

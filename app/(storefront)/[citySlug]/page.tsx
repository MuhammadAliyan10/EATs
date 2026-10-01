import type { Metadata } from "next";
import { CityHomeDiscovery } from "@/components/storefront/home/CityHomeDiscovery";
import { getCityHomeData, type CityHomeData } from "@/lib/storefront/city-home-data";
import { getCityDealsPage } from "@/server/actions/city-deals";
import type { CityDealSummary } from "@/lib/storefront/city-deals-types";
import type { CityMenuSmartFilters } from "@/lib/storefront/city-menu-types";
import { getMarketplaceHomeContent } from "@/lib/storefront/marketplace-content";

export async function generateMetadata({ params }: { params: Promise<{ citySlug: string }> }): Promise<Metadata> {
  const { citySlug } = await params;
  const cityName = citySlug.replace(/eats$/i, "").replaceAll("-", " ").replace(/\b\w/g, (letter) => letter.toUpperCase()).trim();
  const title = `Food, Restaurants & Deals in ${cityName} | Eats`;
  const description = `Discover popular food, local restaurant menus, and current deals in ${cityName}. Browse Eats and find your next meal.`;
  return {
    title,
    description,
    alternates: { canonical: `/${encodeURIComponent(citySlug)}` },
    openGraph: { title, description, url: `/${encodeURIComponent(citySlug)}`, siteName: "Eats", type: "website" },
  };
}

const EMPTY_HOME: CityHomeData = { categories: [], popular: [], featured: [], restaurants: [] };
const defaultSmartFilters: CityMenuSmartFilters = {
  product: { spicy: false, sweet: false, vegetarian: false, drinks: false, featured: false, popular: false, isNew: false },
  fulfillment: { delivery: false, pickup: false, dineIn: false },
  availability: { openNow: false },
  location: { nearMe: false },
};

export default async function CityPortalPage({ params }: { params: Promise<{ citySlug: string }> }) {
  const { citySlug } = await params;
  const [discoveryResult, dealsResult, marketplaceResult] = await Promise.allSettled([
    getCityHomeData(citySlug, null),
    getCityDealsPage({ citySlug, search: "", types: [], smartFilters: defaultSmartFilters, cursor: null, limit: 6 }),
    getMarketplaceHomeContent(citySlug),
  ]);
  const data = discoveryResult.status === "fulfilled" ? discoveryResult.value : EMPTY_HOME;
  const deals: CityDealSummary[] = dealsResult.status === "fulfilled" ? dealsResult.value.items.slice(0, 6) : [];
  const marketplace = marketplaceResult.status === "fulfilled" ? marketplaceResult.value : [];
  return <CityHomeDiscovery
    data={data}
    citySlug={citySlug}
    deals={deals}
    marketplace={marketplace}
    failed={{ discovery: discoveryResult.status === "rejected", deals: dealsResult.status === "rejected" }}
  />;
}

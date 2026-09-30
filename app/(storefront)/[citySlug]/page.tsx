import type { Metadata } from "next";
import { CityHomeDiscovery } from "@/components/storefront/home/CityHomeDiscovery";
import { getCityHomeData, type CityHomeData } from "@/lib/storefront/city-home-data";
import { getCityDealsPage } from "@/server/actions/city-deals";
import type { CityDealSummary } from "@/lib/storefront/city-deals-types";
import type { CityMenuSmartFilters } from "@/lib/storefront/city-menu-types";

export const metadata: Metadata = {
  title: "Eats | Find food near you",
  description: "Discover popular food, local restaurant deals, and places to order in your city.",
};

const EMPTY_HOME: CityHomeData = { categories: [], popular: [], featured: [], restaurants: [] };
const defaultSmartFilters: CityMenuSmartFilters = {
  product: { spicy: false, sweet: false, vegetarian: false, drinks: false, featured: false, popular: false, isNew: false },
  fulfillment: { delivery: false, pickup: false, dineIn: false },
  availability: { openNow: false },
  location: { nearMe: false },
};

export default async function CityPortalPage({ params }: { params: Promise<{ citySlug: string }> }) {
  const { citySlug } = await params;
  const [discoveryResult, dealsResult] = await Promise.allSettled([
    getCityHomeData(citySlug, null),
    getCityDealsPage({ citySlug, search: "", types: [], smartFilters: defaultSmartFilters, cursor: null, limit: 6 }),
  ]);
  const data = discoveryResult.status === "fulfilled" ? discoveryResult.value : EMPTY_HOME;
  const deals: CityDealSummary[] = dealsResult.status === "fulfilled" ? dealsResult.value.items.slice(0, 6) : [];
  return <CityHomeDiscovery
    data={data}
    citySlug={citySlug}
    deals={deals}
    failed={{ discovery: discoveryResult.status === "rejected", deals: dealsResult.status === "rejected" }}
  />;
}

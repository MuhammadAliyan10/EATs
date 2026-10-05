import type { CityDealSummary } from "@/lib/storefront/city-deals-types";
import type { CityHomeProduct, CityHomeRestaurant } from "@/lib/storefront/city-home-data";

export interface LandingDiscoveryData {
  citySlug: string | null;
  cityName: string | null;
  source: "top-picks" | "personalized" | "nearby";
  restaurants: CityHomeRestaurant[];
  products: CityHomeProduct[];
  deals: CityDealSummary[];
}

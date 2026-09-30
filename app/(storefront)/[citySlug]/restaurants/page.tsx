import type { Metadata } from "next";
import { RestaurantDirectory } from "@/components/storefront/directory/RestaurantDirectory";
import { getRestaurantDirectory } from "@/lib/storefront/restaurant-directory";

export const metadata: Metadata = {
  title: "Restaurants",
  description: "Browse active restaurants and find your next meal.",
};

function formatCityName(citySlug: string): string {
  return citySlug.replace(/eats$/i, "").replaceAll("-", " ").replace(/\b\w/g, (letter) => letter.toUpperCase()).trim();
}

function parsePage(value: string | string[] | undefined): number {
  if (typeof value !== "string" || !/^\d{1,6}$/.test(value)) return 1;
  const page = Number(value);
  return Number.isSafeInteger(page) && page > 0 ? page : 1;
}

export default async function RestaurantsPage({
  params,
  searchParams,
}: {
  params: Promise<{ citySlug: string }>;
  searchParams: Promise<{ page?: string | string[]; search?: string | string[]; delivery?: string | string[]; pickup?: string | string[] }>;
}) {
  const [{ citySlug }, query] = await Promise.all([params, searchParams]);
  const search = typeof query.search === "string" ? query.search.trim().slice(0, 80) : "";
  const filters = {
    delivery: query.delivery === "true",
    pickup: query.pickup === "true",
  };
  const data = await getRestaurantDirectory(citySlug, parsePage(query.page), search, filters);

  return <RestaurantDirectory citySlug={citySlug} cityName={formatCityName(citySlug)} data={data} filters={filters} />;
}

import type { Metadata } from "next";
import { RestaurantDirectoryClient } from "@/components/storefront/directory/RestaurantDirectoryClient";
import { getRestaurantDirectory } from "@/lib/storefront/restaurant-directory";

export const metadata: Metadata = {
  title: "Restaurants",
  description: "Browse active restaurants and find your next meal.",
};

function formatCityName(citySlug: string): string {
  return citySlug.replace(/eats$/i, "").replaceAll("-", " ").replace(/\b\w/g, (letter) => letter.toUpperCase()).trim();
}

function parseCursor(value: string | string[] | undefined): number {
  if (typeof value !== "string" || !/^\d{1,7}$/.test(value)) return 0;
  const cursor = Number(value);
  return Number.isSafeInteger(cursor) && cursor >= 0 && cursor <= 1_000_000 ? cursor : 0;
}

export default async function RestaurantsPage({
  params,
  searchParams,
}: {
  params: Promise<{ citySlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ citySlug }, query] = await Promise.all([params, searchParams]);
  const search = typeof query.search === "string" ? query.search.trim().slice(0, 80) : "";
  const data = await getRestaurantDirectory({
    citySlug,
    search,
    openNow: query.open === "true",
    delivery: query.delivery === "true",
    pickup: query.pickup === "true",
    dineIn: query.dineIn === "true",
    sort: query.sort === "top-rated" || (query.sort === "nearest" && query.near === "true") ? query.sort : "recommended",
    cursor: parseCursor(query.cursor),
  });
  const filters = {
    openNow: query.open === "true",
    delivery: query.delivery === "true",
    pickup: query.pickup === "true",
    dineIn: query.dineIn === "true",
    nearMe: query.near === "true",
  };

  return <RestaurantDirectoryClient key={citySlug} citySlug={citySlug} cityName={formatCityName(citySlug)} initialData={data} initialFilters={filters} initialSearch={search} initialSort={query.sort === "top-rated" || (query.sort === "nearest" && filters.nearMe) ? query.sort : "recommended"} />;
}

import type { Metadata } from "next";
import { MenuClient } from "@/components/storefront/menu/MenuClient";
import { getCityMenuPage, getCityMenuSmartOptions, getCityMenuTags } from "@/server/actions/city-menu";
import { CITY_MENU_PAGE_SIZE, type CityMenuSort } from "@/lib/storefront/city-menu-types";

type SearchParams = Record<string, string | string[] | undefined>;

export async function generateMetadata({ params }: { params: Promise<{ citySlug: string }> }): Promise<Metadata> {
  const { citySlug } = await params;
  const cityName = citySlug.replace(/eats$/i, "").replaceAll("-", " ").replace(/\b\w/g, (letter) => letter.toUpperCase()).trim();
  const title = `Food Menu in ${cityName} | Eats`;
  const description = `Explore dishes and restaurant menus in ${cityName}. Find local favorites, compare options, and order with Eats.`;
  return {
    title,
    description,
    alternates: { canonical: `/${encodeURIComponent(citySlug)}/menu` },
    openGraph: { title, description, url: `/${encodeURIComponent(citySlug)}/menu`, siteName: "Eats", type: "website" },
  };
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function enabled(value: string | string[] | undefined): boolean {
  return first(value) === "1";
}

function includes(value: string | string[] | undefined, expected: string): boolean {
  return Array.isArray(value) ? value.includes(expected) : value === expected;
}

export default async function MenuPage({
  params,
  searchParams,
}: {
  params: Promise<{ citySlug: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const [{ citySlug }, query] = await Promise.all([params, searchParams]);
  const search = first(query.q) ?? "";
  const restaurantSlug = first(query.restaurant)?.trim().toLowerCase();
  const tags = (Array.isArray(query.tag) ? query.tag : query.tag ? [query.tag] : []).slice(0, 8);
  const sort: CityMenuSort = first(query.sort) === "top-rated" ? "top-rated" : "recommended";
  const initialFilters = {
    citySlug,
    ...(restaurantSlug ? { restaurantSlug } : {}),
    search,
    tags,
    smartFilters: {
      product: {
        spicy: enabled(query.spicy),
        sweet: enabled(query.sweet),
        vegetarian: enabled(query.vegetarian),
        drinks: enabled(query.drinks),
        featured: enabled(query.featured),
        popular: enabled(query.popular),
        isNew: enabled(query.new),
      },
      fulfillment: {
        delivery: includes(query.service, "delivery") || enabled(query.delivery),
        pickup: includes(query.service, "pickup") || enabled(query.pickup),
        dineIn: includes(query.service, "dine-in") || enabled(query.dineIn),
      },
      availability: { openNow: enabled(query.open) },
      location: { nearMe: enabled(query.near) },
    },
    sort,
    cursor: null,
    limit: CITY_MENU_PAGE_SIZE,
  };
  const [initialPage, tagsData, smartOptions] = await Promise.all([
    getCityMenuPage(initialFilters),
    getCityMenuTags(citySlug),
    getCityMenuSmartOptions(citySlug),
  ]);

  return (
    <div className="min-h-screen bg-background pb-[calc(env(safe-area-inset-bottom)+6rem)]">
      <MenuClient citySlug={citySlug} initialFilters={initialFilters} initialPage={initialPage} tags={tagsData} smartOptions={smartOptions} />
    </div>
  );
}

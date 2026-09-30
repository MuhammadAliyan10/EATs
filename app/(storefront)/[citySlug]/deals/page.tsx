import { DealsClient } from "@/components/storefront/deals/DealsClient";
import { getCityDealsPage, getCityDealsSmartOptions } from "@/server/actions/city-deals";
import { CITY_DEALS_PAGE_SIZE } from "@/lib/storefront/city-deals-types";
import type { CityMenuSmartFilters } from "@/lib/storefront/city-menu-types";

type SearchParams = Record<string, string | string[] | undefined>;
const first = (value: string | string[] | undefined) => Array.isArray(value) ? value[0] : value;
const on = (value: string | string[] | undefined) => first(value) === "1";
const has = (value: string | string[] | undefined, expected: string) => Array.isArray(value) ? value.includes(expected) : value === expected;

export default async function DealsPage({ params, searchParams }: { params: Promise<{ citySlug: string }>; searchParams: Promise<SearchParams> }) {
  const [{ citySlug }, query] = await Promise.all([params, searchParams]);
  const initialFilters = {
    search: first(query.q) ?? "",
    types: (Array.isArray(query.type) ? query.type : query.type ? [query.type] : []).filter((value): value is "combo" | "event" => value === "combo" || value === "event"),
    smartFilters: {
      product: { spicy: on(query.spicy), sweet: on(query.sweet), vegetarian: on(query.vegetarian), drinks: on(query.drinks), featured: on(query.featured), popular: on(query.popular), isNew: on(query.new) },
      fulfillment: { delivery: has(query.service, "delivery"), pickup: has(query.service, "pickup"), dineIn: has(query.service, "dine-in") },
      availability: { openNow: on(query.open) }, location: { nearMe: on(query.near) },
    } satisfies CityMenuSmartFilters,
  };
  const [initialPage, smartOptions] = await Promise.all([
    getCityDealsPage({ citySlug, ...initialFilters, cursor: null, limit: CITY_DEALS_PAGE_SIZE }),
    getCityDealsSmartOptions(citySlug),
  ]);
  return <DealsClient citySlug={citySlug} initialFilters={initialFilters} initialPage={initialPage} smartOptions={smartOptions} />;
}

const CITY_ROUTES = new Set([
  "checkout",
  "deals",
  "menu",
  "restaurants",
  "search",
  "track",
]);

/** Identifies direct restaurant routes without confusing city-level pages for tenants. */
export function isRestaurantStorefrontPath(pathname: string, citySlug: string): boolean {
  const segments = pathname.split("/").filter(Boolean);
  return segments.length === 2 && segments[0] === citySlug && !CITY_ROUTES.has(segments[1] ?? "");
}

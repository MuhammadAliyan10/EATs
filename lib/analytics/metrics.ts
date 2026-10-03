export const FUNNEL_STEPS = [
  { key: "restaurant_impression", label: "Restaurant impressions" },
  { key: "restaurant_view", label: "Restaurant visits" },
  { key: "item_view", label: "Item views" },
  { key: "add_to_cart", label: "Added to cart" },
  { key: "checkout_started", label: "Checkout started" },
  { key: "order_completed", label: "Orders" },
] as const;

export type FunnelEvent = typeof FUNNEL_STEPS[number]["key"];

export function conversionRate(numerator: number, denominator: number): number | null {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) return null;
  return (numerator / denominator) * 100;
}

export function growthRate(current: number, previous: number): number | null {
  if (!Number.isFinite(current) || !Number.isFinite(previous)) return null;
  if (previous === 0) return current === 0 ? 0 : null;
  return ((current - previous) / previous) * 100;
}

/** All dashboards share this definition: authoritative orders divided by restaurant visits. */
export function visitToOrderConversion(restaurantVisits: number, orders: number): number | null {
  return conversionRate(orders, restaurantVisits);
}

export function formatGrowth(value: number | null): string {
  if (value === null) return "New";
  if (Math.abs(value) < 0.05) return "—";
  return `${value > 0 ? "+" : "−"}${Math.abs(value).toFixed(1)}%`;
}

/** The immediately preceding window, with the same inclusive day count as the selected range. */
export function previousPeriod(from: string, to: string): { from: string; to: string } {
  const start = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  const days = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
  const previousTo = new Date(start.getTime() - 86_400_000);
  const previousFrom = new Date(previousTo.getTime() - Math.max(0, days - 1) * 86_400_000);
  return { from: previousFrom.toISOString().slice(0, 10), to: previousTo.toISOString().slice(0, 10) };
}

export function itemConversion(views: number, orders: number): number | null {
  return conversionRate(orders, views);
}

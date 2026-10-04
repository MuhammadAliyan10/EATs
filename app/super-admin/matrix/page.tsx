import type { Metadata } from "next";
import { MatrixClient } from "./_components/matrix-client";

export const metadata: Metadata = { title: "Platform Analytics" };

type SearchParams = Promise<{ range?: string; city?: string; tab?: string }>;
const RANGE_VALUES = [7, 30, 90, 365] as const;
const TAB_VALUES = ["overview", "restaurants", "cities", "orders", "revenue"] as const;

export default async function MatrixAnalyticsPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const requestedRange = Number(params.range);
  const range = RANGE_VALUES.find((value) => value === requestedRange) ?? 30;
  const requestedTab = params.tab === "restaurant" ? "restaurants" : params.tab;
  const tab = TAB_VALUES.find((value) => value === requestedTab) ?? "overview";
  return <MatrixClient initialRange={range} initialCity={params.city ?? "all"} initialTab={tab} />;
}

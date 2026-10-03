import type { Metadata } from "next";
import { getRestaurantAnalytics } from "@/server/actions/analytics-reports";
import { RestaurantAnalyticsClient } from "./restaurant-analytics-client";

export const metadata: Metadata = { title: "Growth Analytics" };
function dateKey(date: Date) { return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit" }).format(date); }
export default async function RestaurantAnalyticsPage() {
  const to = dateKey(new Date()); const fromDate = new Date(`${to}T12:00:00+05:00`); fromDate.setDate(fromDate.getDate() - 29);
  return <RestaurantAnalyticsClient initialReport={await getRestaurantAnalytics({ from: dateKey(fromDate), to })} />;
}

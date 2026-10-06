import type { Metadata } from "next";
import { BillingClient } from "./_components/billing-client";

export const metadata: Metadata = { title: "Billing · Finance" };

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ tab?: string; restaurant?: string }> }) {
  const params = await searchParams;
  const initialTab = params.tab === "trials" ? "trials" : "overview";
  const initialRestaurantSearch = params.restaurant?.trim().slice(0, 100) ?? "";
  return <BillingClient initialTab={initialTab} initialRestaurantSearch={initialRestaurantSearch} />;
}

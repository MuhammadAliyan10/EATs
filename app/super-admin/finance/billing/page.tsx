import type { Metadata } from "next";
import { BillingClient } from "./_components/billing-client";

export const metadata: Metadata = { title: "Billing · Finance" };

export default function BillingPage() {
  return <BillingClient />;
}

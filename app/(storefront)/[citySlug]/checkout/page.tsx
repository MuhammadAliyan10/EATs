import { CheckoutClient } from "@/components/features/storefront/checkout-client";
import type { Metadata } from "next";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function CheckoutPage({
  params,
  searchParams,
}: {
  params: Promise<{ citySlug: string }>;
  searchParams: Promise<{ table?: string | string[] }>;
}) {
  const [{ citySlug }, query] = await Promise.all([params, searchParams]);
  const qrToken = typeof query.table === "string" ? query.table : undefined;
  return <CheckoutClient citySlug={citySlug} qrToken={qrToken} />;
}

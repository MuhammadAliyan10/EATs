import type { Metadata } from "next";
import { PlatformOrdersClient } from "./_components/platform-orders-client";

export const metadata: Metadata = {
  title: "Platform Orders",
  description: "Search and investigate orders across Eats restaurants.",
};

export default function PlatformOrdersPage() {
  return <PlatformOrdersClient />;
}

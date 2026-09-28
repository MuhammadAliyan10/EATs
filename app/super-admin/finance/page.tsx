import type { Metadata } from "next";
import { FinanceClient } from "./_components/finance-client";

export const metadata: Metadata = {
  title: "Finance",
};

export default function PlatformRevenuePage() {
  return <FinanceClient />;
}

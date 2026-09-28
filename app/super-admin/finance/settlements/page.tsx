import type { Metadata } from "next";
import { SettlementsClient } from "./_components/settlements-client";

export const metadata: Metadata = {
  title: "Settlements",
};

export default function TenantSettlementsPage() {
  return <SettlementsClient />;
}

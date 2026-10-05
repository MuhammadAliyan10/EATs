"use client";

import { useState } from "react";
import { DealCard } from "@/components/storefront/deals/DealCard";
import { DealConfigurationDrawer } from "@/components/storefront/deals/DealConfigurationDrawer";
import type { CityDealSummary } from "@/lib/storefront/city-deals-types";

export function HomeDealsRail({ deals, inset = "bleed" }: { deals: CityDealSummary[]; inset?: "bleed" | "section" | "parent" }) {
  const [selectedDeal, setSelectedDeal] = useState<CityDealSummary | null>(null);
  if (!deals.length) return null;
  return <>
    <div className={`${inset === "bleed" ? "-mx-4 px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0" : inset === "section" ? "px-4 sm:px-6 lg:px-0" : "px-0"} flex snap-x snap-proximity gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden`} aria-label="Available deals; scroll horizontally" tabIndex={0}>
      {deals.map((deal) => <div className="w-[60%] shrink-0 snap-start sm:w-[38%] md:w-[29%] lg:w-[22%]" key={deal.id}>
        <DealCard deal={deal} onOpen={setSelectedDeal} compact />
      </div>)}
    </div>
    <DealConfigurationDrawer
      key={selectedDeal?.id ?? "home-deal-drawer-closed"}
      citySlug={selectedDeal?.citySlug ?? deals[0]?.citySlug ?? ""}
      dealId={selectedDeal?.id ?? null}
      restaurantSlug={selectedDeal?.restaurantSlug ?? null}
      restaurantName={selectedDeal?.restaurantName ?? null}
      onOpenChange={(open) => { if (!open) setSelectedDeal(null); }}
    />
  </>;
}

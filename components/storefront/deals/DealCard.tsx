"use client";

import Image from "next/image";
import { Tags } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { CityDealSummary } from "@/lib/storefront/city-deals-types";

export function DealCard({ deal, onOpen, compact = false }: { deal: CityDealSummary; onOpen: (deal: CityDealSummary) => void; compact?: boolean }) {
  return <button type="button" onClick={() => onOpen(deal)} className="group flex min-w-0 w-full flex-col overflow-hidden rounded-xl border border-border/70 bg-card text-left transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
    <span className={`relative block w-full overflow-hidden bg-muted ${compact ? "aspect-[16/8]" : "aspect-[16/10]"}`}>
      {deal.imageUrl ? <Image src={deal.imageUrl} alt="" fill sizes="(max-width: 640px) 70vw, (max-width: 1024px) 42vw, 300px" className="object-cover transition-transform duration-300 group-hover:scale-[1.03]" /> : <span className="flex h-full items-center justify-center text-primary/60"><Tags className="size-9" aria-hidden="true" /></span>}
      <Badge className="absolute left-2 top-2 rounded-full bg-primary text-white">{deal.dealType === "event" ? deal.eventLabel || "Limited offer" : "Combo deal"}</Badge>
      {!deal.isOpen ? <Badge variant="destructive" className="absolute right-2 top-2 rounded-full">Closed</Badge> : null}
    </span>
    <span className={`flex flex-1 flex-col ${compact ? "gap-1.5 p-2.5" : "gap-2 p-3 sm:p-4"}`}>
      <span className="min-w-0"><span className={`block truncate font-bold leading-tight ${compact ? "text-sm" : ""}`}>{deal.name}</span><span className="block truncate text-xs text-muted-foreground underline underline-offset-2">{deal.restaurantName}</span></span>
      <span className={`truncate text-xs leading-4 text-muted-foreground ${compact ? "min-h-4" : ""}`}>{deal.composition}</span>
      <span className={`mt-auto flex items-center justify-between gap-2 border-t border-border/60 ${compact ? "min-h-11 pt-1.5" : "items-end pt-2"}`}>
        <span className={`font-extrabold tabular-nums ${compact ? "text-sm" : ""}`}>Rs. {deal.dealPrice.toLocaleString()}</span>
        <span className="flex flex-col items-end text-right">{deal.savings !== null ? <span className="text-[11px] font-semibold text-emerald-700">Save Rs. {deal.savings.toLocaleString()}</span> : null}{deal.savings !== null ? <span className="text-[10px] text-muted-foreground line-through">Rs. {deal.originalPrice.toLocaleString()}</span> : null}</span>
      </span>
    </span>
  </button>;
}

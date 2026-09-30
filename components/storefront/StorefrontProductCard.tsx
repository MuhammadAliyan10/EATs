"use client";

import Image from "next/image";
import { Plus, Star, Utensils } from "lucide-react";
import { ItemCustomizationDrawer } from "@/components/storefront/menu/ItemCustomizationDrawer";
import type { CustomizationProduct } from "@/components/storefront/menu/ItemCustomizationDrawer";
import type { StorefrontMenuNavigationItem } from "@/lib/storefront/menu-navigation-types";
import { formatCurrency } from "@/lib/utils";

export type StorefrontProductCardProps = {
  item: StorefrontMenuNavigationItem;
  restaurant: Pick<CustomizationProduct, "restaurantId" | "restaurantName" | "restaurantSlug" | "citySlug">;
  categoryName: string;
  showRestaurantName?: boolean;
  canOrder?: boolean;
  variant?: "menu" | "rail";
};

/** Shared customer-facing product card for restaurant menus and future discovery grids. */
export function StorefrontProductCard({
  item,
  restaurant,
  categoryName,
  showRestaurantName = true,
  canOrder = true,
  variant = "menu",
}: StorefrontProductCardProps) {
  const product: CustomizationProduct = {
    id: item.id,
    name: item.name,
    description: item.description ?? "",
    price: item.displayPrice ?? item.basePrice,
    imageUrl: item.imageUrl ?? "",
    ...restaurant,
    categoryName,
    variants: item.variants,
    addOns: item.addOns,
  };
  return (
    <ItemCustomizationDrawer
      product={product}
      allowOrdering={canOrder && item.isAvailable}
      trigger={(
        <button type="button" aria-label={`View ${item.name} from ${restaurant.restaurantName}`} className="group block min-w-0 w-full self-start overflow-hidden rounded-xl border border-border/70 bg-card text-left outline-none transition-colors hover:border-border focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
          <span className={`relative block w-full overflow-hidden bg-muted ${variant === "rail" ? "aspect-video" : "aspect-[4/3]"}`}>
            {item.imageUrl ? <Image src={item.imageUrl} alt={item.name} fill sizes="(max-width: 639px) 46vw, (max-width: 1023px) 30vw, 23vw" className="object-cover transition-transform duration-300 group-hover:scale-[1.02]" /> : <span className="flex size-full items-center justify-center text-muted-foreground" aria-hidden="true"><Utensils className="size-8" /></span>}
          </span>
          {variant === "rail" ? (
            <span className="flex flex-col p-3">
              <span className="line-clamp-2 text-sm font-semibold leading-[18px] text-foreground">{item.name}</span>
              {showRestaurantName ? <span className="mt-0.5 truncate text-xs leading-4 text-muted-foreground underline decoration-muted-foreground/50 underline-offset-2">{restaurant.restaurantName}</span> : null}
              <span className="mt-3 flex min-h-9 items-center justify-between gap-2">
                {item.displayPrice === null
                  ? <span className="truncate text-sm font-semibold text-muted-foreground">Unavailable</span>
                  : <span className="truncate text-sm font-bold text-foreground">{item.displayPriceFrom ? "From " : ""}{formatCurrency(item.displayPrice)}</span>}
                {canOrder && item.isAvailable && item.displayPrice !== null
                  ? <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground" aria-hidden="true"><Plus className="size-5" strokeWidth={2.5} /></span>
                  : <span className="shrink-0 rounded-md bg-muted px-2 py-1 text-[11px] font-medium text-muted-foreground">{item.isAvailable ? "Unavailable" : "Closed"}</span>}
                <span className="sr-only">{canOrder && item.isAvailable ? "Add or customize" : "Ordering unavailable right now"}</span>
              </span>
            </span>
          ) : (
            <span className="flex flex-col gap-1.5 p-3">
              <span className="line-clamp-2 text-sm font-semibold leading-5 text-foreground">{item.name}</span>
              {showRestaurantName ? <span className="mt-1 truncate text-xs text-muted-foreground">{restaurant.restaurantName}</span> : null}
              {item.description?.trim() ? <span className="line-clamp-2 text-xs leading-[18px] text-muted-foreground">{item.description.trim()}</span> : null}
              <span className="flex items-center justify-between gap-2">
                {item.displayPrice === null
                  ? <span className="inline-flex min-h-7 items-center rounded-md bg-muted px-2 text-xs font-medium text-muted-foreground">Unavailable</span>
                  : <span className="inline-flex min-h-7 max-w-full items-center truncate rounded-md bg-muted px-2 text-xs font-semibold text-foreground">{item.displayPriceFrom ? "From " : ""}{formatCurrency(item.displayPrice)}</span>}
                {item.rating !== null && item.reviewCount > 0 ? <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground" aria-label={`${item.rating.toFixed(1)} out of 5 from ${item.reviewCount} reviews`}><Star className="size-3.5 fill-amber-400 text-amber-500" aria-hidden="true" />{item.rating.toFixed(1)}</span> : null}
              </span>
            </span>
          )}
        </button>
      )}
    />
  );
}

"use client";

import Image from "next/image";
import { Star, Utensils } from "lucide-react";
import { ItemCustomizationDrawer } from "@/components/storefront/menu/ItemCustomizationDrawer";
import type { CustomizationProduct } from "@/components/storefront/menu/ItemCustomizationDrawer";
import type { StorefrontMenuNavigationItem } from "@/lib/storefront/menu-navigation-types";
import { formatCurrency } from "@/lib/utils";
import { useAnalyticsImpression } from "@/components/storefront/analytics/useAnalyticsImpression";
import { trackAnalyticsEvent } from "@/lib/analytics/client";
import { recordAnonymousEntityView } from "@/lib/customer/anonymous-profile";
import { CustomerFavoriteButton } from "@/components/features/customer-auth/customer-favorite-button";

export type StorefrontProductCardProps = {
  item: StorefrontMenuNavigationItem;
  restaurant: Pick<CustomizationProduct, "restaurantId" | "restaurantName" | "restaurantSlug" | "citySlug">;
  categoryName: string;
  showRestaurantName?: boolean;
  canOrder?: boolean;
  dineInOnly?: boolean;
  variant?: "menu" | "rail" | "catalog";
  priority?: boolean;
  directionsHref?: string;
  actionThemeColor?: string;
};

/** Shared customer-facing product card for restaurant menus and future discovery grids. */
export function StorefrontProductCard(props: StorefrontProductCardProps) {
  const {
    item,
    restaurant,
    categoryName,
    showRestaurantName = true,
    canOrder = true,
    dineInOnly = false,
    variant = "menu",
    priority = false,
    directionsHref,
    actionThemeColor,
  } = props;
  const isRail = variant === "rail";
  const product: CustomizationProduct = {
    id: item.id,
    name: item.name,
    description: item.description ?? "",
    price: item.displayPrice ?? item.basePrice,
    imageUrl: item.imageUrl ?? "",
    ...restaurant,
    categoryName,
  };
  const hasRating = item.rating !== null && item.reviewCount > 0;
  const rating = hasRating ? (item.rating ?? 0) : 0;
  const ratingTone = rating >= 4
    ? "bg-emerald-50 text-emerald-700"
    : rating >= 3
      ? "bg-amber-50 text-amber-700"
      : rating > 0
        ? "bg-orange-50 text-orange-700"
        : "bg-muted text-muted-foreground";
  const ratingText = rating > 0 ? rating.toFixed(1) : "0";
  const restaurantLocationHref = `/${encodeURIComponent(restaurant.citySlug)}/${encodeURIComponent(restaurant.restaurantSlug)}#restaurant-information-heading`;
  const impressionRef = useAnalyticsImpression<HTMLButtonElement>({ type: "item_impression", citySlug: restaurant.citySlug, restaurantId: restaurant.restaurantId, itemId: item.id });
  return (
    <div className="relative min-w-0">
      <CustomerFavoriteButton kind="item" id={item.id} label={item.name} />
    <ItemCustomizationDrawer
      product={product}
      dineInOnly={dineInOnly}
      unavailableAction={canOrder && directionsHref
        ? { href: directionsHref, label: "Get directions", themeColor: actionThemeColor }
        : !canOrder
          ? { href: directionsHref ?? restaurantLocationHref, label: "Location", themeColor: actionThemeColor }
          : undefined}
      allowOrdering={canOrder && item.isAvailable}
      onOpenChange={(open) => { if (open) { trackAnalyticsEvent({ type: "item_view", citySlug: restaurant.citySlug, restaurantId: restaurant.restaurantId, itemId: item.id }); recordAnonymousEntityView("item", item.id); recordAnonymousEntityView("restaurant", restaurant.restaurantId); } }}
      trigger={(
        <button ref={impressionRef} type="button" aria-label={`View ${item.name} from ${restaurant.restaurantName}`} className="group block min-w-0 w-full self-start overflow-hidden rounded-xs border border-border/70 bg-card text-left outline-none transition-colors hover:border-border focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
          <span className={`relative block w-full overflow-hidden bg-muted ${isRail ? "aspect-[16/9]" : "aspect-[16/10]"}`}>
            {item.imageUrl ? <Image src={item.imageUrl} alt={item.name} fill preload={priority} sizes={isRail ? "(max-width: 639px) 68vw, (max-width: 1023px) 34vw, 23vw" : "(max-width: 639px) 46vw, (max-width: 1023px) 30vw, 23vw"} className="object-cover transition-transform duration-300 group-hover:scale-[1.02]" /> : <span className="flex size-full items-center justify-center text-muted-foreground" aria-hidden="true"><Utensils className="size-8" /></span>}
          </span>
          <span className={`flex min-w-0 flex-col ${isRail ? "p-2.5" : "p-2.5 sm:p-3"}`}>
            <span className="truncate text-sm font-semibold leading-[18px] text-foreground" title={item.name}>{item.name}</span>
            {showRestaurantName ? <span className="mt-0.5 truncate text-xs leading-4 text-muted-foreground underline decoration-muted-foreground/50 underline-offset-2">{restaurant.restaurantName}</span> : null}
            <span className="mt-2 flex min-h-7 items-center justify-between gap-2">
              <span className={`inline-flex min-h-6 items-center gap-1 rounded-full px-2 text-xs font-semibold ${ratingTone}`} aria-label={hasRating ? `${ratingText} out of 5, ${item.reviewCount} reviews` : "No reviews yet, rating 0"}>
                <Star className={`size-3.5 ${hasRating ? "fill-current" : ""}`} aria-hidden="true" />{ratingText}
              </span>
              {item.displayPrice === null
                ? <span className="truncate text-right text-sm font-bold text-muted-foreground">Unavailable</span>
                : <span className="truncate text-right text-sm font-bold text-foreground">{formatCurrency(item.displayPrice)}</span>}
            </span>
          </span>
        </button>
      )}
    />
    </div>
  );
}

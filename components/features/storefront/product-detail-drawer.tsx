"use client";

import { ItemCustomizationDrawer } from "@/components/storefront/menu/ItemCustomizationDrawer";
import type { StorefrontProduct } from "./product-types";

export interface ProductDetailDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  item: StorefrontProduct | null;
}

/** Keep legacy storefront entry points on the same validated customization flow. */
export function ProductDetailDrawer({ isOpen, onClose, item }: ProductDetailDrawerProps) {
  if (!item) return null;

  return <ItemCustomizationDrawer
    key={`${item.id}-${isOpen ? "open" : "closed"}`}
    product={{
      id: item.id,
      name: item.name,
      description: item.description ?? "",
      price: Number(item.basePrice ?? item.price) || 0,
      imageUrl: item.imageUrl ?? "",
      restaurantName: item.restaurantName,
      restaurantId: item.restaurantId,
      restaurantSlug: item.restaurantSlug,
      citySlug: item.citySlug,
    }}
    open={isOpen}
    onOpenChange={(open) => { if (!open) onClose(); }}
  />;
}

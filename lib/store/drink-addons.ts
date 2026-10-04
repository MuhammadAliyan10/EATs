/** Bounds apply in the drawer, persisted cart and checkout validator. */
export const MAX_DRINK_PRODUCTS_PER_ITEM = 5;
export const MAX_DRINK_VARIANT_LINES_PER_ITEM = 12;
export const MAX_DRINK_ADDON_QUANTITY = 10;
export const MAX_TOTAL_DRINK_ADDON_QUANTITY = 20;

export interface DrinkAddonSelection {
  menuItemId: string;
  variantId: string | null;
  name: string;
  variantName: string | null;
  unitPrice: number;
  quantity: number;
  imageUrl: string | null;
}

export interface DrinkAddonInput {
  menuItemId: string;
  variantId?: string;
  quantity: number;
}

export function drinkAddonKey(menuItemId: string, variantId: string | null): string {
  return `${menuItemId}:${variantId ?? "base"}`;
}

export function canShowDrinkUpsell(item: { isDrink?: boolean; isSweet?: boolean } | null | undefined): boolean {
  return Boolean(item && !item.isDrink && !item.isSweet);
}

export function drinkAddonSubtotal(lines: readonly Pick<DrinkAddonSelection, "unitPrice" | "quantity">[] = []): number {
  return lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
}

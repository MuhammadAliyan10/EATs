import type { CityMenuSmartFilters, CityMenuSmartOptions } from "@/lib/storefront/city-menu-types";

export const CITY_DEALS_PAGE_SIZE = 10;
export const CITY_DEALS_MAX_PAGE_SIZE = 20;

export type CityDealsFilters = {
  citySlug: string;
  restaurantSlug?: string;
  /** Bounded editorial selection used by the city home; regular deal discovery omits it. */
  ids?: string[];
  search: string;
  types: Array<"combo" | "event">;
  smartFilters: CityMenuSmartFilters;
  cursor: string | null;
  limit: number;
};

export interface CityDealSummary {
  id: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  dealType: "combo" | "event";
  eventLabel: string | null;
  originalPrice: number;
  dealPrice: number;
  savings: number | null;
  validUntil: string | null;
  composition: string;
  restaurantId: string;
  restaurantName: string;
  restaurantSlug: string;
  citySlug: string;
  isOpen: boolean;
  canOrder: boolean;
}

export interface CityDealsPageResult {
  items: CityDealSummary[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface CityDealVariant {
  id: string;
  name: string;
  price: number;
}

export interface CityDealChoice {
  id: string;
  name: string;
  imageUrl: string | null;
  basePrice: number;
  variants: CityDealVariant[];
}

export interface CityDealSlot {
  id: string;
  slotName: string;
  quantity: number;
  menuItemId: string | null;
  categoryId: string | null;
  requiredVariantName: string | null;
  isTextOnly: boolean;
  fallbackDisplayName: string | null;
  fallbackUnitPrice: number | null;
  choices: CityDealChoice[];
  hasMoreChoices: boolean;
}

export interface CityDealDetail extends CityDealSummary {
  slots: CityDealSlot[];
}

export type CityDealsSmartOptions = CityMenuSmartOptions;

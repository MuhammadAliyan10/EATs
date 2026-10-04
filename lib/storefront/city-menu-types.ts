export const CITY_MENU_PAGE_SIZE = 12;
export const CITY_MENU_MAX_PAGE_SIZE = 24;

export type CityMenuSort = "recommended" | "top-rated";

export interface CityMenuSmartFilters {
  product: {
    spicy: boolean;
    sweet: boolean;
    vegetarian: boolean;
    drinks: boolean;
    featured: boolean;
    popular: boolean;
    isNew: boolean;
  };
  fulfillment: { delivery: boolean; pickup: boolean; dineIn: boolean };
  availability: { openNow: boolean };
  location: { nearMe: boolean; latitude?: number; longitude?: number };
}

export interface CityMenuFilters {
  citySlug: string;
  restaurantSlug?: string;
  search: string;
  tags: string[];
  smartFilters: CityMenuSmartFilters;
  sort: CityMenuSort;
  cursor: string | null;
  limit: number;
}

export interface CityMenuProductSummary {
  id: string;
  name: string;
  imageUrl: string | null;
  basePrice: number;
  displayPrice: number | null;
  displayPriceFrom: boolean;
  hasCustomization: boolean;
  description: string | null;
  categoryName: string;
  tags: string[];
  rating: number | null;
  reviewCount: number;
  restaurantId: string;
  restaurantName: string;
  restaurantSlug: string;
  citySlug: string;
  isOpen: boolean;
  isPaused: boolean;
  canOrder: boolean;
  dineInOnly: boolean;
  isAvailable: boolean;
}

export interface CityMenuPageResult {
  items: CityMenuProductSummary[];
  nextCursor: string | null;
  hasMore: boolean;
  totalShown: number;
}

export interface CityMenuTag {
  value: string;
  label: string;
  count: number;
}

export type CityMenuSmartOptions = CityMenuSmartFilters["product"];

export interface CityMenuCustomization {
  id: string;
  restaurantId: string;
  restaurantName: string;
  restaurantSlug: string;
  citySlug: string;
  name: string;
  description: string;
  imageUrl: string;
  price: number;
  categoryName: string;
  rating: number | null;
  reviewCount: number;
  tags: { isSweet: boolean; isDrink: boolean };
  variants: { id: string; name: string; price: number }[];
  addOns: { id: string; name: string; price: number }[];
  drinks: CityMenuRecommendation[];
  recommendations: CityMenuRecommendation[];
  reviews: CityMenuReview[];
  hasMoreReviews: boolean;
}

export interface CityMenuRecommendation {
  id: string;
  name: string;
  imageUrl: string | null;
  price: number;
  displayPriceFrom: boolean;
  rating: number | null;
  reviewCount: number;
  isDrink: boolean;
  hasVariants?: boolean;
  categoryName: string;
  variants?: { id: string; name: string; price: number; isAvailable?: boolean; sortOrder?: number }[];
}

export interface CityMenuReview {
  id: string;
  customerName: string;
  rating: number;
  comment: string | null;
  createdAt: string | null;
}

export interface StorefrontMenuNavigationItem {
  id: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  basePrice: number;
  displayPrice: number | null;
  displayPriceFrom: boolean;
  isAvailable: boolean;
  rating: number | null;
  reviewCount: number;
  variants?: { id: string; name: string; price: number }[];
  addOns?: { id: string; name: string; price: number }[];
}

export interface StorefrontMenuNavigationCategory {
  id: string;
  name: string;
  items: StorefrontMenuNavigationItem[];
}

export interface StorefrontMenuItemRestaurant {
  restaurantId: string;
  restaurantName: string;
  restaurantSlug: string;
  citySlug: string;
  canOrder: boolean;
  isDigitalMenu: boolean;
  isPaused: boolean;
  isOpen: boolean;
}

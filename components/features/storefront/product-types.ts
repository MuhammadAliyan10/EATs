export interface ProductVariant {
  id: string;
  name: string;
  price: number;
}

export interface ProductAddOn {
  id: string;
  name: string;
  price: number;
}

export interface StorefrontProduct {
  id: string;
  name: string;
  restaurantId: string;
  restaurantName: string;
  restaurantSlug: string;
  citySlug: string;
  description?: string | null;
  basePrice?: number | null;
  price?: number | null;
  imageUrl?: string | null;
  categoryId?: string;
  variants?: ProductVariant[];
  addOns?: ProductAddOn[];
  tags?: {
    isSpicy?: boolean;
    isVeg?: boolean;
    isFeatured?: boolean;
    isPopular?: boolean;
  };
  isFeatured?: boolean;
  isAvailable?: boolean;
}

export interface CrossSellDrink {
  id: string;
  name: string;
  imageUrl: string | null;
  basePrice: number;
  variants: (ProductVariant & { isAvailable: boolean | null })[];
}

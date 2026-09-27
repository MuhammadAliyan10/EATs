import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface CartAddOn {
  name: string;
  price: number;
}

export interface DealSelection {
  slotIndex: number;
  slotId?: string;
  type: "fixed_text" | "fixed_menu" | "variable";
  name: string;
  menuItemId?: string;
  variantId?: string;
  variantName?: string;
  quantity: number;
}

export interface CartItem {
  cartItemId: string;
  menuItemId: string | null;
  restaurantId: string;
  restaurantName: string;
  restaurantSlug: string;
  citySlug: string;
  name: string;
  variantName?: string;
  addOns?: CartAddOn[];
  quantity: number;
  unitPrice: number;
  subtotal: number;
  imageUrl?: string | null;
  specialInstructions?: string;
  dealSelections?: DealSelection[];
}

import { STORE_CONSTANTS } from "@/lib/constants";

export type CartItemInput = Omit<CartItem, "cartItemId" | "subtotal" | "restaurantId" | "restaurantName" | "restaurantSlug" | "citySlug"> & {
  restaurantId?: string;
  restaurantName?: string;
  restaurantSlug?: string;
  citySlug?: string;
};

interface CartTotals {
  itemCount: number;
  totalPrice: number;
}

interface CartState {
  items: CartItem[];
  addItem: (item: CartItemInput) => void;
  removeItem: (cartItemId: string) => void;
  updateQuantity: (cartItemId: string, quantity: number) => void;
  clearCart: () => void;
  getTotals: () => CartTotals;
  getCartTotal: () => number;
  getTotalItems: () => number;
  getGroupedCart: () => Record<string, CartItem[]>;
  isCartOpen: boolean;
  setCartOpen: (isOpen: boolean) => void;
}

function buildCartItemId(item: CartItemInput): string {
  const addOnsKey = item.addOns?.length
    ? item.addOns.map((a) => a.name).sort().join("|")
    : "";
  const instrKey = item.specialInstructions
    ? `|instr:${item.specialInstructions}`
    : "";
  const dealSelKey = item.dealSelections?.length
    ? `|deal:${JSON.stringify(item.dealSelections)}`
    : "";
  return `${item.restaurantId}-${item.menuItemId ?? "null"}-${item.variantName ?? "base"}-${addOnsKey}${instrKey}${dealSelKey}`;
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      items: [],
      isCartOpen: false,
      setCartOpen: (isOpen) => set({ isCartOpen: isOpen }),

      addItem: (input) =>
        set((state) => {
          const processedInput = {
            ...input,
            restaurantId: input.restaurantId || STORE_CONSTANTS.RESTAURANT_ID || "store-1",
            restaurantName: input.restaurantName || STORE_CONSTANTS.STORE_NAME || "Classy Crave",
            restaurantSlug: input.restaurantSlug || "store",
            citySlug: input.citySlug || "city",
          };
          const cartItemId = buildCartItemId(processedInput);
          const existingIndex = state.items.findIndex(
            (i) => i.cartItemId === cartItemId
          );

          if (existingIndex > -1) {
            const updated = [...state.items];
            const existing = updated[existingIndex];
            const newQty = existing.quantity + processedInput.quantity;
            updated[existingIndex] = {
              ...existing,
              quantity: newQty,
              subtotal: existing.unitPrice * newQty,
            };
            return { items: updated };
          }

          const newItem: CartItem = {
            ...processedInput,
            cartItemId,
            subtotal: processedInput.unitPrice * processedInput.quantity,
          };
          return { items: [...state.items, newItem] };
        }),

      removeItem: (cartItemId) =>
        set((state) => ({
          items: state.items.filter((i) => i.cartItemId !== cartItemId),
        })),

      updateQuantity: (cartItemId, quantity) =>
        set((state) => {
          if (quantity <= 0) {
            return { items: state.items.filter((i) => i.cartItemId !== cartItemId) };
          }
          return {
            items: state.items.map((i) =>
              i.cartItemId === cartItemId
                ? { ...i, quantity, subtotal: i.unitPrice * quantity }
                : i
            ),
          };
        }),

      clearCart: () => set({ items: [] }),

      getTotals: () => {
        const items = get().items;
        return {
          itemCount: items.reduce((total, i) => total + i.quantity, 0),
          totalPrice: items.reduce((total, i) => total + i.subtotal, 0),
        };
      },

      getCartTotal: () =>
        get().items.reduce((total, i) => total + i.subtotal, 0),

      getTotalItems: () =>
        get().items.reduce((total, i) => total + i.quantity, 0),

      getGroupedCart: () => {
        const items = get().items;
        return items.reduce((acc, item) => {
          if (!acc[item.restaurantId]) {
            acc[item.restaurantId] = [];
          }
          acc[item.restaurantId].push(item);
          return acc;
        }, {} as Record<string, CartItem[]>);
      },
    }),
    {
      name: "cart-storage",
    }
  )
);

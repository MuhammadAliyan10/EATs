import { create } from "zustand";
import { persist } from "zustand/middleware";
import { z } from "zod";

export interface CartAddOn {
  id: string;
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

export interface CartRestaurant {
  restaurantId: string;
  restaurantName: string;
  restaurantSlug: string;
  citySlug: string;
}

export interface CartItem extends CartRestaurant {
  cartItemId: string;
  menuItemId: string;
  dealId?: string;
  name: string;
  variantName?: string;
  variantId?: string;
  addOns?: CartAddOn[];
  quantity: number;
  unitPrice: number;
  subtotal: number;
  imageUrl?: string | null;
  specialInstructions?: string;
  dealSelections?: DealSelection[];
}

export type CartItemInput = Omit<CartItem, "cartItemId" | "subtotal">;

export type CartAddResult =
  | { status: "added"; cartItemId: string }
  | { status: "same_restaurant"; cartItemId: string }
  | { status: "replaced"; cartItemId: string }
  | { status: "different_restaurant_confirmation_required"; currentRestaurant: CartRestaurant; requestedRestaurant: CartRestaurant }
  | { status: "invalid_item"; reason: string };

interface CartTotals {
  itemCount: number;
  totalPrice: number;
}

interface CartState {
  restaurant: CartRestaurant | null;
  items: CartItem[];
  addItem: (item: CartItemInput) => CartAddResult;
  replaceCartForRestaurant: (item: CartItemInput) => CartAddResult;
  removeItem: (cartItemId: string) => void;
  updateQuantity: (cartItemId: string, quantity: number) => void;
  clearCart: () => void;
  dismissMigrationNotice: () => void;
  migrationNotice: boolean;
  getTotals: () => CartTotals;
  getCartTotal: () => number;
  getTotalItems: () => number;
  getGroupedCart: () => Record<string, CartItem[]>;
  isCartOpen: boolean;
  setCartOpen: (isOpen: boolean) => void;
}

const cartAddOnSchema = z.object({ id: z.string().uuid(), name: z.string().min(1), price: z.number().finite().nonnegative() });
const dealSelectionSchema = z.object({
  slotIndex: z.number().int().nonnegative(),
  slotId: z.string().optional(),
  type: z.enum(["fixed_text", "fixed_menu", "variable"]),
  name: z.string(),
  menuItemId: z.string().optional(),
  variantId: z.string().optional(),
  variantName: z.string().optional(),
  quantity: z.number().int().positive(),
});
const cartItemInputSchema = z.object({
  cartItemId: z.never().optional(),
  subtotal: z.never().optional(),
  menuItemId: z.string().min(1),
  dealId: z.string().uuid().optional(),
  restaurantId: z.string().trim().min(1),
  restaurantName: z.string().trim().min(1),
  restaurantSlug: z.string().trim().min(1),
  citySlug: z.string().trim().min(1),
  name: z.string().trim().min(1),
  variantName: z.string().optional(),
  variantId: z.string().uuid().optional(),
  addOns: z.array(cartAddOnSchema).optional(),
  quantity: z.number().int().positive(),
  unitPrice: z.number().finite().nonnegative(),
  imageUrl: z.string().nullable().optional(),
  specialInstructions: z.string().optional(),
  dealSelections: z.array(dealSelectionSchema).optional(),
});

const cartRestaurantSchema = z.object({
  restaurantId: z.string().trim().min(1),
  restaurantName: z.string().trim().min(1),
  restaurantSlug: z.string().trim().min(1),
  citySlug: z.string().trim().min(1),
});
const cartItemSchema = cartItemInputSchema.extend({
  cartItemId: z.string().min(1),
  subtotal: z.number().finite().nonnegative(),
});
const persistedCartSchema = z.object({
  restaurant: cartRestaurantSchema.nullable(),
  items: z.array(cartItemSchema),
});

function buildCartItemId(item: CartItemInput): string {
  return [
    item.restaurantId,
    item.menuItemId,
    item.dealId ?? "menu-item",
    item.variantId ?? "base",
    JSON.stringify((item.addOns ?? []).map(({ id }) => id).sort()),
    item.specialInstructions ?? "",
    JSON.stringify(item.dealSelections ?? []),
  ].join("-");
}

function getCartRestaurant(item: CartRestaurant): CartRestaurant {
  return {
    restaurantId: item.restaurantId.trim(),
    restaurantName: item.restaurantName.trim(),
    restaurantSlug: item.restaurantSlug.trim(),
    citySlug: item.citySlug.trim(),
  };
}

function createCartItem(input: CartItemInput): CartItem {
  const cartItemId = buildCartItemId(input);
  return {
    ...input,
    cartItemId,
    subtotal: input.unitPrice * input.quantity,
  };
}

function invalidItem(): CartAddResult {
  return { status: "invalid_item", reason: "The item is missing valid product or restaurant information." };
}

function validateInput(input: CartItemInput) {
  const parsed = cartItemInputSchema.safeParse(input);
  if (!parsed.success || !Number.isFinite(parsed.data.unitPrice * parsed.data.quantity)) return null;
  return parsed.data;
}

function hasItems(value: unknown): boolean {
  return typeof value === "object" && value !== null && "items" in value &&
    Array.isArray(value.items) && value.items.length > 0;
}

function hasMigrationNotice(value: unknown): boolean {
  return typeof value === "object" && value !== null && "migrationNotice" in value && value.migrationNotice === true;
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      restaurant: null,
      items: [],
      isCartOpen: false,
      migrationNotice: false,
      setCartOpen: (isOpen) => set({ isCartOpen: isOpen }),

      addItem: (rawInput) => {
        const input = validateInput(rawInput);
        if (!input) return invalidItem();

        const state = get();
        const currentRestaurant = state.restaurant;
        if (state.items.length > 0 && !currentRestaurant) return invalidItem();
        if (state.items.some((item) => item.restaurantId !== currentRestaurant?.restaurantId)) return invalidItem();
        const requestedRestaurant = getCartRestaurant(input);
        if (state.items.length > 0 && currentRestaurant && currentRestaurant.restaurantId !== requestedRestaurant.restaurantId) {
          return {
            status: "different_restaurant_confirmation_required",
            currentRestaurant,
            requestedRestaurant,
          };
        }

        const cartItem = createCartItem(input);
        const sameRestaurant = state.items.length > 0;
        const existing = state.items.find((item) => item.cartItemId === cartItem.cartItemId);
        const nextQuantity = (existing?.quantity ?? 0) + cartItem.quantity;
        if (!Number.isSafeInteger(nextQuantity) || !Number.isFinite(cartItem.unitPrice * nextQuantity)) return invalidItem();
        const items = existing
          ? state.items.map((item) => item.cartItemId === cartItem.cartItemId
            ? { ...item, quantity: nextQuantity, subtotal: item.unitPrice * nextQuantity }
            : item)
          : [...state.items, cartItem];

        set({ restaurant: requestedRestaurant, items });
        return { status: sameRestaurant ? "same_restaurant" : "added", cartItemId: cartItem.cartItemId };
      },

      replaceCartForRestaurant: (rawInput) => {
        const input = validateInput(rawInput);
        if (!input) return invalidItem();
        const wasNonEmpty = get().items.length > 0;
        const cartItem = createCartItem(input);
        set({ restaurant: getCartRestaurant(input), items: [cartItem] });
        return { status: wasNonEmpty ? "replaced" : "added", cartItemId: cartItem.cartItemId };
      },

      removeItem: (cartItemId) => set((state) => {
        const items = state.items.filter((item) => item.cartItemId !== cartItemId);
        return items.length > 0 ? { items } : { items: [], restaurant: null };
      }),

      updateQuantity: (cartItemId, quantity) => set((state) => {
        if (!Number.isSafeInteger(quantity)) return state;
        if (quantity > 0 && state.items.some((item) => item.cartItemId === cartItemId && !Number.isFinite(item.unitPrice * quantity))) return state;
        const items = quantity <= 0
          ? state.items.filter((item) => item.cartItemId !== cartItemId)
          : state.items.map((item) => item.cartItemId === cartItemId
            ? { ...item, quantity, subtotal: item.unitPrice * quantity }
            : item);
        return items.length > 0 ? { items } : { items: [], restaurant: null };
      }),

      clearCart: () => set({ items: [], restaurant: null }),
      dismissMigrationNotice: () => set({ migrationNotice: false }),

      getTotals: () => {
        const items = get().items;
        return {
          itemCount: items.reduce((total, item) => total + item.quantity, 0),
          totalPrice: items.reduce((total, item) => total + item.subtotal, 0),
        };
      },

      getCartTotal: () => get().items.reduce((total, item) => total + item.subtotal, 0),
      getTotalItems: () => get().items.reduce((total, item) => total + item.quantity, 0),
      getGroupedCart: () => {
        const items = get().items;
        if (!items.length || !get().restaurant) return {};
        return { [get().restaurant!.restaurantId]: items };
      },
    }),
    {
      name: "cart-storage",
      version: 2,
      migrate: (persistedState) => ({
        restaurant: null,
        items: [],
        migrationNotice: hasItems(persistedState),
      }),
      partialize: (state) => ({ restaurant: state.restaurant, items: state.items }),
      merge: (persistedState, currentState) => {
        const parsed = persistedCartSchema.safeParse(persistedState);
        if (!parsed.success) return { ...currentState, restaurant: null, items: [], migrationNotice: hasItems(persistedState) || hasMigrationNotice(persistedState) };

        const { restaurant, items } = parsed.data;
        const tenantId = restaurant?.restaurantId;
        const isConsistent = items.length === 0
          ? restaurant === null
          : !!tenantId && items.every((item) => item.restaurantId === tenantId);
        if (!isConsistent) return { ...currentState, restaurant: null, items: [], migrationNotice: true };
        return { ...currentState, restaurant, items, migrationNotice: hasMigrationNotice(persistedState) };
      },
    },
  ),
);

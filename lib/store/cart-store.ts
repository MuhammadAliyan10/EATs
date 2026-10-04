import { create } from "zustand";
import { persist } from "zustand/middleware";
import { z } from "zod";
import { drinkAddonKey, drinkAddonSubtotal, MAX_DRINK_ADDON_QUANTITY, MAX_DRINK_PRODUCTS_PER_ITEM, MAX_DRINK_VARIANT_LINES_PER_ITEM, MAX_TOTAL_DRINK_ADDON_QUANTITY, type DrinkAddonSelection } from "@/lib/store/drink-addons";

export interface CartAddOn {
  id: string;
  name: string;
  price: number;
}

export type CartDrinkAddon = DrinkAddonSelection;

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
  drinkAddons?: CartDrinkAddon[];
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
  updateItem: (cartItemId: string, item: CartItemInput) => CartAddResult;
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
const cartDrinkAddonSchema = z.object({
  menuItemId: z.string().uuid(), variantId: z.string().uuid().nullable(), name: z.string().trim().min(1).max(150),
  variantName: z.string().max(50).nullable(), unitPrice: z.number().int().nonnegative().max(1_000_000),
  quantity: z.number().int().min(1).max(MAX_DRINK_ADDON_QUANTITY), imageUrl: z.string().nullable(),
}).strict();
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
const cartItemFields = {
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
  drinkAddons: z.array(cartDrinkAddonSchema).max(MAX_DRINK_VARIANT_LINES_PER_ITEM).optional(),
  quantity: z.number().int().positive(),
  unitPrice: z.number().finite().nonnegative(),
  imageUrl: z.string().nullable().optional(),
  specialInstructions: z.string().optional(),
  dealSelections: z.array(dealSelectionSchema).optional(),
};
function validateDrinkAddons(item: { drinkAddons?: CartDrinkAddon[] }, ctx: z.RefinementCtx) {
  const lines = item.drinkAddons ?? [];
  const keys = new Set(lines.map((line) => drinkAddonKey(line.menuItemId, line.variantId)));
  if (keys.size !== lines.length) ctx.addIssue({ code: "custom", path: ["drinkAddons"], message: "Drink variant selections must be unique." });
  if (new Set(lines.map((line) => line.menuItemId)).size > MAX_DRINK_PRODUCTS_PER_ITEM) ctx.addIssue({ code: "custom", path: ["drinkAddons"], message: "Choose up to five drinks per menu item." });
  if (lines.reduce((sum, line) => sum + line.quantity, 0) > MAX_TOTAL_DRINK_ADDON_QUANTITY) ctx.addIssue({ code: "custom", path: ["drinkAddons"], message: "Choose up to twenty drinks per menu item." });
}
const cartItemInputSchema = z.object({
  ...cartItemFields,
  cartItemId: z.never().optional(),
  subtotal: z.never().optional(),
}).superRefine(validateDrinkAddons);

const cartRestaurantSchema = z.object({
  restaurantId: z.string().trim().min(1),
  restaurantName: z.string().trim().min(1),
  restaurantSlug: z.string().trim().min(1),
  citySlug: z.string().trim().min(1),
});
const cartItemSchema = z.object({
  ...cartItemFields,
  cartItemId: z.string().min(1),
  subtotal: z.number().finite().nonnegative(),
}).superRefine(validateDrinkAddons);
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
    JSON.stringify((item.drinkAddons ?? []).map(({ menuItemId, variantId, quantity }) => ({ menuItemId, variantId, quantity })).sort((a, b) => `${a.menuItemId}:${a.variantId ?? ""}`.localeCompare(`${b.menuItemId}:${b.variantId ?? ""}`))),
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
    subtotal: input.unitPrice * input.quantity + drinkAddonSubtotal(input.drinkAddons),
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
          ? { ...item, quantity: nextQuantity, subtotal: item.unitPrice * nextQuantity + drinkAddonSubtotal(item.drinkAddons) }
            : item)
          : [...state.items, cartItem];

        set({ restaurant: requestedRestaurant, items });
        return { status: sameRestaurant ? "same_restaurant" : "added", cartItemId: cartItem.cartItemId };
      },

      updateItem: (cartItemId, rawInput) => {
        const input = validateInput(rawInput);
        if (!input) return invalidItem();
        const state = get();
        const existing = state.items.find((item) => item.cartItemId === cartItemId);
        if (!existing || existing.restaurantId !== input.restaurantId || state.restaurant?.restaurantId !== input.restaurantId) return invalidItem();
        const replacement = createCartItem(input);
        const collides = state.items.some((item) => item.cartItemId !== cartItemId && item.cartItemId === replacement.cartItemId);
        const updated = collides ? { ...replacement, cartItemId: `${replacement.cartItemId}-edit-${Date.now()}` } : replacement;
        set({ items: state.items.map((item) => item.cartItemId === cartItemId ? updated : item) });
        return { status: "same_restaurant", cartItemId: updated.cartItemId };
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
            ? { ...item, quantity, subtotal: item.unitPrice * quantity + drinkAddonSubtotal(item.drinkAddons) }
            : item);
        return items.length > 0 ? { items } : { items: [], restaurant: null };
      }),

      clearCart: () => set({ items: [], restaurant: null }),
      dismissMigrationNotice: () => set({ migrationNotice: false }),

      getTotals: () => {
        const items = get().items;
        return {
          itemCount: items.reduce((total, item) => total + item.quantity + (item.drinkAddons ?? []).reduce((count, line) => count + line.quantity, 0), 0),
          totalPrice: items.reduce((total, item) => total + item.subtotal, 0),
        };
      },

      getCartTotal: () => get().items.reduce((total, item) => total + item.subtotal, 0),
      getTotalItems: () => get().items.reduce((total, item) => total + item.quantity + (item.drinkAddons ?? []).reduce((count, line) => count + line.quantity, 0), 0),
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

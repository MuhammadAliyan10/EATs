import assert from "node:assert/strict";
import test from "node:test";
// @ts-expect-error Node's strip-types runner requires explicit TS extensions.
import { canShowDrinkUpsell, drinkAddonKey, drinkAddonSubtotal, MAX_DRINK_ADDON_QUANTITY } from "../lib/store/drink-addons.ts";
// @ts-expect-error Node's strip-types runner requires explicit TS extensions.
import { publicCheckoutRequestSchema } from "../lib/validations/checkout.ts";
// @ts-expect-error Node's strip-types runner requires explicit TS extensions.
import { useCartStore } from "../lib/store/cart-store.ts";

const restaurantId = "11111111-1111-4111-8111-111111111111";
const parentItemId = "22222222-2222-4222-8222-222222222222";
const pepsiId = "33333333-3333-4333-8333-333333333333";
const pepsiRegularId = "44444444-4444-4444-8444-444444444444";
const pepsiLargeId = "55555555-5555-4555-8555-555555555555";
const cokeId = "66666666-6666-4666-8666-666666666666";
const cokeRegularId = "77777777-7777-4777-8777-777777777777";

function request(drinkAddons: unknown[]) {
  return {
    route: { citySlug: "sillanwalieats", restaurantSlug: "example" },
    customer: { orderType: "pickup", customerName: "Ali Khan", customerPhone: "03026767428", paymentMethod: "COD" },
    items: [{ kind: "menu_item", menuItemId: parentItemId, quantity: 1, addOnIds: [], drinkAddons }],
    expectedUnitPrices: [500],
    idempotencyKey: restaurantId,
  };
}

test("drink upsell eligibility excludes sweet/drink items and hides without a product", () => {
  assert.equal(canShowDrinkUpsell({}), true);
  assert.equal(canShowDrinkUpsell({ isSweet: true }), false);
  assert.equal(canShowDrinkUpsell({ isDrink: true }), false);
  assert.equal(canShowDrinkUpsell(null), false);
});

test("variant identity and independent drink totals preserve multiple sizes and brands", () => {
  assert.notEqual(drinkAddonKey(pepsiId, pepsiRegularId), drinkAddonKey(pepsiId, pepsiLargeId));
  assert.notEqual(drinkAddonKey(pepsiId, pepsiRegularId), drinkAddonKey(cokeId, cokeRegularId));
  assert.equal(drinkAddonSubtotal([
    { unitPrice: 80, quantity: 1 },
    { unitPrice: 230, quantity: 2 },
    { unitPrice: 120, quantity: 1 },
  ]), 660);
});

test("checkout accepts separate variants of one drink and multiple drinks by identifiers", () => {
  const parsed = publicCheckoutRequestSchema.safeParse(request([
    { menuItemId: pepsiId, variantId: pepsiRegularId, quantity: 1 },
    { menuItemId: pepsiId, variantId: pepsiLargeId, quantity: 2 },
    { menuItemId: cokeId, variantId: cokeRegularId, quantity: 1 },
  ]));
  assert.equal(parsed.success, true);
});

test("checkout rejects duplicate, zero, negative, excessive, and over-limit drink selections", () => {
  assert.equal(publicCheckoutRequestSchema.safeParse(request([
    { menuItemId: pepsiId, variantId: pepsiRegularId, quantity: 1 },
    { menuItemId: pepsiId, variantId: pepsiRegularId, quantity: 2 },
  ])).success, false);
  for (const quantity of [0, -1, MAX_DRINK_ADDON_QUANTITY + 1]) {
    assert.equal(publicCheckoutRequestSchema.safeParse(request([{ menuItemId: pepsiId, variantId: pepsiRegularId, quantity }])).success, false);
  }
  assert.equal(publicCheckoutRequestSchema.safeParse(request([
    { menuItemId: pepsiId, variantId: pepsiRegularId, quantity: 10 },
    { menuItemId: pepsiId, variantId: pepsiLargeId, quantity: 10 },
    { menuItemId: cokeId, variantId: cokeRegularId, quantity: 1 },
  ])).success, false);
});

test("checkout rejects client-supplied drink prices and display metadata", () => {
  const result = publicCheckoutRequestSchema.safeParse(request([
    { menuItemId: pepsiId, variantId: pepsiRegularId, quantity: 1, price: 1, name: "Tampered Pepsi" },
  ]));
  assert.equal(result.success, false);
});

test("cart totals and edit updates preserve independent variant quantities exactly", () => {
  useCartStore.getState().clearCart();
  const drinkAddons = [
    { menuItemId: pepsiId, variantId: pepsiRegularId, name: "Pepsi", variantName: "NR", unitPrice: 80, quantity: 1, imageUrl: null },
    { menuItemId: pepsiId, variantId: pepsiLargeId, name: "Pepsi", variantName: "1.5L", unitPrice: 230, quantity: 2, imageUrl: null },
    { menuItemId: cokeId, variantId: cokeRegularId, name: "Coca-Cola", variantName: "500ml", unitPrice: 120, quantity: 1, imageUrl: null },
  ];
  const item = {
    menuItemId: parentItemId, restaurantId, restaurantName: "Example", restaurantSlug: "example", citySlug: "sillanwalieats",
    name: "Burger", unitPrice: 500, quantity: 1, drinkAddons,
  };
  const result = useCartStore.getState().addItem(item);
  assert.equal(result.status, "added");
  assert.equal(useCartStore.getState().getCartTotal(), 1_160);
  assert.equal(useCartStore.getState().getTotalItems(), 5);
  if (result.status !== "added") return;

  const updated = useCartStore.getState().updateItem(result.cartItemId, { ...item, drinkAddons: [drinkAddons[0]!, { ...drinkAddons[1]!, quantity: 1 }] });
  assert.equal(updated.status, "same_restaurant");
  const saved = useCartStore.getState().items[0];
  assert.deepEqual(saved?.drinkAddons?.map(({ menuItemId, variantId, quantity }) => ({ menuItemId, variantId, quantity })), [
    { menuItemId: pepsiId, variantId: pepsiRegularId, quantity: 1 },
    { menuItemId: pepsiId, variantId: pepsiLargeId, quantity: 1 },
  ]);
  assert.equal(saved?.subtotal, 810);
  useCartStore.getState().clearCart();
});

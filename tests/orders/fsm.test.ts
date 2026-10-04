import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { boardStatus, canKitchenTransition, canTransitionForFulfillment, initialOrderStatus } from "../../lib/orders/fsm";

describe("restaurant order lifecycle", () => {
  it("starts staff-entered orders accepted and customer orders pending", () => {
    assert.equal(initialOrderStatus("admin"), "approved");
    assert.equal(initialOrderStatus("website"), "pending");
    assert.equal(initialOrderStatus("whatsapp"), "pending");
    assert.equal(initialOrderStatus("qr"), "pending");
  });

  it("permits the forward fulfillment paths and blocks skipped or backward transitions", () => {
    assert.equal(canTransitionForFulfillment("pending", "approved", "delivery"), true);
    assert.equal(canTransitionForFulfillment("pending", "preparing", "delivery"), false);
    assert.equal(canTransitionForFulfillment("preparing", "approved", "pickup"), false);
    assert.equal(canTransitionForFulfillment("ready_for_pickup", "out_for_delivery", "delivery"), true);
    assert.equal(canTransitionForFulfillment("ready_for_pickup", "out_for_delivery", "dine_in"), false);
    assert.equal(canTransitionForFulfillment("ready_for_pickup", "delivered", "delivery"), false);
    assert.equal(canTransitionForFulfillment("ready_for_pickup", "delivered", "pickup"), true);
    assert.equal(canTransitionForFulfillment("out_for_delivery", "ready_for_pickup", "delivery"), false);
  });

  it("keeps delayed orders visible in the preparing lane as an issue", () => {
    assert.equal(boardStatus("delayed"), "preparing");
    assert.equal(canTransitionForFulfillment("delayed", "preparing", "delivery"), true);
  });

  it("limits kitchen state changes to preparation and ready", () => {
    assert.equal(canKitchenTransition("approved", "preparing"), true);
    assert.equal(canKitchenTransition("preparing", "ready_for_pickup"), true);
    assert.equal(canKitchenTransition("pending", "approved"), false);
    assert.equal(canKitchenTransition("ready_for_pickup", "delivered"), false);
    assert.equal(canKitchenTransition("preparing", "delayed"), false);
  });
});

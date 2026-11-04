import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { generateOrderNumber } from "../../lib/orders/order-number";

describe("customer order numbers", () => {
  it("fits the existing order ID column and keeps the customer-facing prefix", () => {
    const orderNumber = generateOrderNumber();

    assert.equal(orderNumber.length, 12);
    assert.match(orderNumber, /^CC-[A-Za-z0-9_-]{9}$/);
  });
});

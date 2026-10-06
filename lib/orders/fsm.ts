export type OrderStatus =
  | "pending"
  | "approved"
  | "preparing"
  | "ready_for_pickup"
  | "delayed"
  | "out_for_delivery"
  | "delivered"
  | "rejected"
  | "cancelled";

export type OrderFulfillment = "delivery" | "pickup" | "dine_in";
export type OrderSource = "website" | "whatsapp" | "qr" | "admin" | "system";

/** Orders that keep a dine-in table occupied until the session is explicitly closed. */
export const ACTIVE_DINE_IN_ORDER_STATUSES = [
  "pending",
  "approved",
  "preparing",
  "ready_for_pickup",
  "delayed",
] as const satisfies readonly OrderStatus[];

/** Ordinary line deletion is only safe before an order enters the Kitchen queue. */
export function canRemoveOrderItem(status: OrderStatus, itemStatus: string): boolean {
  return status === "pending" && itemStatus === "pending";
}

const forwardTransitions: Record<OrderStatus, readonly OrderStatus[]> = {
  pending: ["approved", "rejected", "cancelled"],
  approved: ["preparing", "cancelled"],
  preparing: ["ready_for_pickup", "delayed", "cancelled"],
  ready_for_pickup: ["out_for_delivery", "delivered", "cancelled"],
  // Kept as an exceptional, recoverable status for existing records. The
  // board presents it as a preparation issue, not a normal workflow column.
  delayed: ["preparing", "ready_for_pickup", "cancelled"],
  out_for_delivery: ["delivered"],
  delivered: [],
  rejected: [],
  cancelled: [],
};

export function canTransition(currentStatus: OrderStatus, newStatus: OrderStatus): boolean {
  return currentStatus === newStatus || forwardTransitions[currentStatus].includes(newStatus);
}

/** Fulfillment-specific guard; a generic status edge must not dispatch the wrong order type. */
export function canTransitionForFulfillment(
  currentStatus: OrderStatus,
  newStatus: OrderStatus,
  fulfillment: OrderFulfillment,
): boolean {
  if (!canTransition(currentStatus, newStatus)) return false;
  if (newStatus === "out_for_delivery") return fulfillment === "delivery";
  if (currentStatus === "ready_for_pickup" && newStatus === "delivered") return fulfillment !== "delivery";
  return true;
}

/** Manual/POS orders are accepted by staff at creation; online orders await approval. */
export function initialOrderStatus(source: OrderSource): "approved" | "pending" {
  return source === "admin" ? "approved" : "pending";
}

/** Route exceptional delay records into the preparing lane while retaining the delay badge. */
export function boardStatus(status: OrderStatus): OrderStatus {
  return status === "delayed" ? "preparing" : status;
}

export function canKitchenTransition(currentStatus: OrderStatus, newStatus: OrderStatus): boolean {
  return (currentStatus === "approved" && newStatus === "preparing") ||
    (currentStatus === "preparing" && newStatus === "ready_for_pickup");
}

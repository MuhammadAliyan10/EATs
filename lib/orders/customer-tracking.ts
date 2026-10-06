import type { PublicTrackingOrderType, PublicTrackingStatus } from "@/server/actions/tracking";

export type CustomerTrackingStep = { key: string; label: string };

const TIMELINES: Record<PublicTrackingOrderType, CustomerTrackingStep[]> = {
  delivery: [
    { key: "pending", label: "Received" },
    { key: "approved", label: "Confirmed" },
    { key: "preparing", label: "Preparing" },
    { key: "out_for_delivery", label: "On the way" },
    { key: "delivered", label: "Delivered" },
  ],
  pickup: [
    { key: "pending", label: "Received" },
    { key: "approved", label: "Confirmed" },
    { key: "preparing", label: "Preparing" },
    { key: "ready_for_pickup", label: "Ready for pickup" },
    { key: "delivered", label: "Collected" },
  ],
  dine_in: [
    { key: "pending", label: "Received" },
    { key: "approved", label: "Confirmed" },
    { key: "preparing", label: "Preparing" },
    { key: "delivered", label: "Served" },
  ],
};

export function getCustomerStatusLabel(status: PublicTrackingStatus, orderType: PublicTrackingOrderType): string {
  if (status === "pending") return "Order received";
  if (status === "approved") return "Confirmed";
  if (status === "preparing") return "Being prepared";
  if (status === "delayed") return "Running late";
  if (status === "out_for_delivery") return orderType === "delivery" ? "On the way" : orderType === "pickup" ? "Ready for pickup" : "Being prepared";
  if (status === "ready_for_pickup") return orderType === "pickup" ? "Ready for pickup" : orderType === "dine_in" ? "Ready to serve" : "Getting order ready";
  if (status === "delivered") return orderType === "delivery" ? "Delivered" : orderType === "pickup" ? "Collected" : "Served";
  if (status === "rejected") return "Order declined";
  return "Order cancelled";
}

export function getCustomerTimeline(
  orderType: PublicTrackingOrderType,
  status: PublicTrackingStatus,
  history: { toStatus: string; createdAt: string }[] = [],
) {
  const steps = TIMELINES[orderType];
  const lastRecordedStatus = status === "delayed" || status === "cancelled" || status === "rejected"
    ? [...history].reverse().find((entry) => entry.toStatus !== "delayed" && entry.toStatus !== "cancelled" && entry.toStatus !== "rejected")?.toStatus ?? "pending"
    : status;
  const effectiveStatus = lastRecordedStatus;
  let currentIndex = steps.findIndex((step) => step.key === effectiveStatus);
  if (currentIndex < 0 && lastRecordedStatus === "ready_for_pickup" && orderType === "delivery") currentIndex = 2;
  if (currentIndex < 0 && lastRecordedStatus === "out_for_delivery" && orderType === "pickup") currentIndex = 3;
  if (currentIndex < 0 && orderType === "dine_in" && lastRecordedStatus === "ready_for_pickup") currentIndex = 2;
  return {
    steps: steps.map((step, index) => ({
      ...step,
      // A delivered order has completed every milestone, including the final
      // step. Keep the active-state styling for non-terminal progress only.
      complete: status === "delivered" || index < currentIndex,
      current: status !== "delivered" && index === currentIndex,
      completedAt: [...history].reverse().find((entry) => entry.toStatus === step.key)?.createdAt,
    })),
    terminal: status === "delivered" || status === "rejected" || status === "cancelled",
    exceptional: status === "delayed" || status === "rejected" || status === "cancelled",
  };
}

export function isTerminalTrackingStatus(status: PublicTrackingStatus): boolean {
  return status === "delivered" || status === "rejected" || status === "cancelled";
}

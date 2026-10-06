"use server";

import { getSession } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/rbac";
import { loadRestaurantBillingDTO } from "@/server/billing/restaurant-read-model";

export async function getCurrentRestaurantBilling() {
  const session = await getSession();
  if (!session || (session.role !== "admin" && session.role !== "manager") || !session.restaurantId) {
    throw new Error("You do not have access to restaurant billing.");
  }
  if (session.role === "manager" && !hasPermission(session, "finance", "read")) {
    throw new Error("You do not have permission to view billing information.");
  }
  return loadRestaurantBillingDTO(session.restaurantId);
}

export async function getSuperAdminRestaurantBilling(restaurantId: string) {
  const session = await getSession();
  if (!session || session.role !== "super-admin") throw new Error("Unauthorized");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(restaurantId)) {
    throw new Error("Invalid restaurant.");
  }
  return loadRestaurantBillingDTO(restaurantId);
}

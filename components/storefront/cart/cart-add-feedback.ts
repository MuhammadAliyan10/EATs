"use client";

import { toast } from "sonner";
import type { CartAddResult } from "@/lib/store/cart-store";

export function reportCartAddResult(result: CartAddResult, successMessage: string): boolean {
  if (result.status === "added" || result.status === "same_restaurant" || result.status === "replaced") {
    toast.success(successMessage);
    return true;
  }
  if (result.status === "different_restaurant_confirmation_required") {
    toast.error(`Your cart from ${result.currentRestaurant.restaurantName} was left unchanged. Clear or replace it before adding from ${result.requestedRestaurant.restaurantName}.`);
    return false;
  }
  toast.error(result.reason);
  return false;
}

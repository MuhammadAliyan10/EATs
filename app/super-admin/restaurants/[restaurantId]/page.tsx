import { notFound } from "next/navigation";
import { getManagedRestaurant, getRestaurantCities } from "@/server/actions/super-admin/restaurants";
import { RestaurantManageClient } from "../_components/restaurant-manage-client";
import { getSuperAdminRestaurantBilling } from "@/server/actions/restaurant-billing";
import { getSuperAdminRestaurantPartnerTermsAcceptance } from "@/server/actions/legal-acceptance";

export default async function RestaurantManagePage({ params, searchParams }: { params: Promise<{ restaurantId: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { restaurantId } = await params;
  const [{ tab }, data, cities, billing, termsAcceptance] = await Promise.all([searchParams, getManagedRestaurant(restaurantId), getRestaurantCities(), getSuperAdminRestaurantBilling(restaurantId), getSuperAdminRestaurantPartnerTermsAcceptance(restaurantId)]);
  if (!data) notFound();
  const allowedTabs = ["overview", "profile", "capabilities", "billing", "fulfillment", "payments", "admins", "readiness"];
  const initialTab = tab === "commercial" ? "billing" : tab && allowedTabs.includes(tab) ? tab : "overview";
  return <RestaurantManageClient data={data} cities={cities} initialTab={initialTab} billing={billing} termsAcceptance={termsAcceptance} />;
}

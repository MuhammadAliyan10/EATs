import { notFound } from "next/navigation";
import { getManagedRestaurant, getRestaurantCities } from "@/server/actions/super-admin/restaurants";
import { RestaurantManageClient } from "../_components/restaurant-manage-client";

export default async function RestaurantManagePage({ params, searchParams }: { params: Promise<{ restaurantId: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { restaurantId } = await params;
  const [{ tab }, data, cities] = await Promise.all([searchParams, getManagedRestaurant(restaurantId), getRestaurantCities()]);
  if (!data) notFound();
  const allowedTabs = ["overview", "profile", "capabilities", "commercial", "fulfillment", "payments", "admins", "readiness"];
  return <RestaurantManageClient data={data} cities={cities} initialTab={tab && allowedTabs.includes(tab) ? tab : "overview"} />;
}

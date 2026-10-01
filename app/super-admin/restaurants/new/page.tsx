import { notFound } from "next/navigation";
import { getRestaurantCities } from "@/server/actions/super-admin/restaurants";
import { RestaurantOnboarding } from "../_components/restaurant-onboarding";

export default async function NewRestaurantPage() {
  const cities = await getRestaurantCities();
  if (cities.length === 0) notFound();
  return <RestaurantOnboarding cities={cities} />;
}

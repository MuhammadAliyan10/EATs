import type { Metadata } from "next";
import { RestaurantsClient } from "./_components/restaurants-client";

export const metadata: Metadata = {
  title: "Restaurants",
};

export default function SuperAdminRestaurantsPage() {
  return <RestaurantsClient />;
}

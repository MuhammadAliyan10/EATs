import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getManagedRestaurant } from "@/server/actions/super-admin/restaurants";
import { ReadinessReview } from "./readiness-review";

export const metadata: Metadata = { title: "Restaurant Readiness" };

export default async function RestaurantReadinessPage({ params }: { params: Promise<{ restaurantId: string }> }) {
  const { restaurantId } = await params;
  const data = await getManagedRestaurant(restaurantId);
  if (!data) notFound();
  return <ReadinessReview data={data} />;
}

"use server";

import { db } from "@/database/db";
import { getSession } from "@/lib/auth/session";

export async function getCoverageData() {
  const session = await getSession();

  if (!session || session.role !== "admin" || session.restaurantId !== null) {
    throw new Error("Unauthorized: God Mode Required");
  }

  const restaurantsData = await db.query.restaurants.findMany({
    columns: {
      id: true,
      name: true,
      slug: true,
      latitude: true,
      longitude: true,
      maxDeliveryRadiusKm: true,
      isActive: true,
    }
  });

  return restaurantsData;
}

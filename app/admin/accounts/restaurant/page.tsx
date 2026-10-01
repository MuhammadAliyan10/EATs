import type { Metadata } from "next";
import { verifySessionOrRedirect } from "@/lib/auth/verify-session";
import { db } from "@/database/db";
import { restaurants } from "@/database/schema";
import { eq } from "drizzle-orm";
import { RestaurantProfileForm } from "@/components/features/admin/settings/restaurant-profile-form";
import { socialLinksSchema } from "@/lib/validations/restaurant-profile";

export const dynamic = "force-dynamic";

import { cache } from "react";

export const metadata: Metadata = {
  title: "Restaurant Profile",
};

const getRestaurant = cache(async (id: string) => {
  return await db.query.restaurants.findFirst({
    where: eq(restaurants.id, id),
  });
});

export default async function RestaurantProfilePage() {
  const session = await verifySessionOrRedirect(["admin"]);
  
  if (!session.restaurantId) {
    return <div>No restaurant context</div>;
  }

  const restaurant = await getRestaurant(session.restaurantId);

  if (!restaurant) {
    return <div>Restaurant not found</div>;
  }

  const parsedSocialLinks = socialLinksSchema.safeParse(restaurant.socialLinks);
  const initialData = {
    ...restaurant,
    socialLinks: parsedSocialLinks.success ? parsedSocialLinks.data : null,
    averageRating: restaurant.averageRating || 0,
    reviewCount: restaurant.reviewCount || 0,
  };
  
  return (
    <div className="-mx-4 -mt-4 w-auto sm:-mx-6 sm:-mt-6 md:-mx-8">
      <RestaurantProfileForm initialData={initialData} />
    </div>
  );
}

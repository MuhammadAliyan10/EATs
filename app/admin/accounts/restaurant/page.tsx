import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { verifySessionOrRedirect } from "@/lib/auth/verify-session";
import { hasPermission } from "@/lib/auth/rbac";
import { db } from "@/database/db";
import { restaurants } from "@/database/schema";
import { eq } from "drizzle-orm";
import { RestaurantProfileForm } from "@/components/features/admin/settings/restaurant-profile-form";
import { socialLinksSchema } from "@/lib/validations/restaurant-profile";
import { PageHeader } from "@/components/shared/page-header";
import { getBusinessHours } from "@/server/actions/settings";
import { RestaurantBillingPanel } from "@/components/features/admin/settings/restaurant-billing-panel";
import { loadRestaurantBillingDTO } from "@/server/billing/restaurant-read-model";
import { RestaurantTermsAcceptanceCard } from "@/components/features/admin/settings/restaurant-terms-acceptance-card";
import { getRestaurantPartnerTermsAcceptance } from "@/server/actions/legal-acceptance";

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
  const session = await verifySessionOrRedirect(["admin", "manager"]);
  
  if (!session.restaurantId) {
    return <div>No restaurant context</div>;
  }

  if (session.role === "manager") {
    if (!hasPermission(session, "finance", "read")) redirect("/admin/dashboard");
    const [billing, termsAcceptance] = await Promise.all([loadRestaurantBillingDTO(session.restaurantId), getRestaurantPartnerTermsAcceptance(session.restaurantId)]);
    return <div className="space-y-6"><RestaurantTermsAcceptanceCard data={termsAcceptance} /><RestaurantBillingPanel data={billing} /></div>;
  }

  const [restaurant, initialHours, initialBilling] = await Promise.all([
    getRestaurant(session.restaurantId),
    getBusinessHours(),
    loadRestaurantBillingDTO(session.restaurantId),
  ]);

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
  
  const termsAcceptance = await getRestaurantPartnerTermsAcceptance(session.restaurantId);
  return (
    <div className="space-y-6">
      <PageHeader
        heading="Restaurant Profile"
        description="Manage your restaurant details, branding, delivery settings, and more."
      />
      <RestaurantTermsAcceptanceCard data={termsAcceptance} />
      <RestaurantProfileForm initialData={initialData} initialHours={initialHours} initialBilling={initialBilling} />
    </div>
  );
}

import Link from "next/link";
import { ArrowRight, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { getRestaurantCities } from "@/server/actions/super-admin/restaurants";
import { RestaurantOnboarding } from "../_components/restaurant-onboarding";

export default async function NewRestaurantPage() {
  const cities = await getRestaurantCities();
  if (cities.length === 0) {
    return (
      <div className="space-y-5">
        <PageHeader heading="Add Restaurant" description="Create a city before onboarding its restaurants." />
        <Card className="max-w-xl">
          <CardHeader>
            <div className="mb-2 flex size-10 items-center justify-center rounded-md bg-primary/10 text-primary"><MapPin className="size-5" /></div>
            <CardTitle className="text-lg font-semibold">No cities yet</CardTitle>
            <CardDescription>Restaurants must belong to a city. Add your first city, then return here to create a restaurant.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <Link href="/super-admin/restaurants/cities">Go to Cities <ArrowRight className="ml-2 size-4" /></Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }
  return <RestaurantOnboarding cities={cities} />;
}

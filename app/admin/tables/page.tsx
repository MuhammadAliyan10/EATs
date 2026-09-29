import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { getRestaurantTables } from "@/server/actions/tables";
import { RestaurantTablesManager } from "@/components/features/admin/tables/restaurant-tables-manager";

export const metadata: Metadata = { title: "Tables" };
export const dynamic = "force-dynamic";

export default async function RestaurantTablesPage() {
  const result = await getRestaurantTables();
  if (!result.success && result.error?.includes("Only the restaurant admin")) redirect("/admin/dashboard");

  return (
    <div className="space-y-6">
      <PageHeader heading="Table Management" description="Set up places such as General, Patio, or Family, then add tables to each place." />
      <RestaurantTablesManager initialTables={result.success ? result.data : []} initialCategories={result.success ? result.categories : []} initialError={result.success ? null : result.error} />
    </div>
  );
}

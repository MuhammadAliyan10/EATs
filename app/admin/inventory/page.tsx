import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { getInventoryItems } from "@/server/actions/inventory";
import { InventoryTable } from "@/components/features/admin/inventory/inventory-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertCircle } from "lucide-react";

export const metadata: Metadata = {
  title: "Inventory",
};

export const dynamic = "force-dynamic";

export default async function InventoryPage({ searchParams }: PageProps<"/admin/inventory">) {
  const params = await searchParams;
  const page = Math.max(1, Number(params.page) || 1);
  const requestedStatus = typeof params.status === "string" ? params.status : "all";
  const status = ["all", "in_stock", "low_stock", "out_of_stock"].includes(requestedStatus) ? requestedStatus : "all";
  const search = typeof params.search === "string" ? params.search.slice(0, 100) : "";
  const archived = params.view === "archived";
  const res = await getInventoryItems({ page, pageSize: 25, search, status: archived ? "all" : status, archived });
  const inventoryData = res.success ? res.data : [];

  return (
    <div className="space-y-6">
      <PageHeader 
        heading="Inventory Management" 
        description="Track raw ingredients, stock levels, and packaging."
      />
      
      <div className="mt-8">
        {!res.success && <Alert variant="destructive" className="mb-4">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Inventory database setup required</AlertTitle>
          <AlertDescription>{res.error}</AlertDescription>
        </Alert>}
        <InventoryTable data={inventoryData || []} totalCount={res.success ? res.total ?? 0 : 0} page={res.success ? res.page ?? page : page} pageSize={25} archived={archived} />
      </div>
    </div>
  );
}

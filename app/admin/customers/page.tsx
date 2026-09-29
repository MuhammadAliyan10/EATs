import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { getCustomers } from "@/server/actions/customers";
import { CustomersTable } from "@/components/features/admin/customers/customers-table";
import { Users } from "lucide-react";

export const metadata: Metadata = { title: "Delivery Customers" };
export const dynamic = "force-dynamic";

export default async function CustomersPage({ searchParams }: PageProps<"/admin/customers">) {
  const params = await searchParams;
  const page = Math.max(1, Number(params.page) || 1);
  const search = typeof params.search === "string" ? params.search.slice(0, 100) : "";
  const res = await getCustomers({ page, pageSize: 25, search });
  const customers = res.success ? res.data : [];

  return <div className="space-y-6">
    <PageHeader heading="Delivery Customers" description="Review delivery history and block phone numbers from placing future orders.">
      <div className="flex items-center gap-2 bg-primary/10 px-3 py-1.5 text-sm font-medium text-primary"><Users className="h-4 w-4" /><span>{res.success ? res.total : 0} customers</span></div>
    </PageHeader>
    {!res.success ? <p className="text-sm text-destructive">{res.error}</p> : <CustomersTable key={`${res.page}:${search}`} data={customers} page={res.page} pageCount={res.pageCount} total={res.total} search={search} />}
  </div>;
}

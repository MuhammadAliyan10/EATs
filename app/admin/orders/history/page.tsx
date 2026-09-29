import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { OrderHistoryTable } from "@/components/features/admin/orders/order-history-table";
import { getOrderHistory } from "@/server/actions/order-history";
import { requireManagerPermission } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Order History",
};

export const dynamic = "force-dynamic";

export default async function OrderHistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  await requireManagerPermission("orders", "read");
  
  // Await the searchParams in Next.js 15+ 
  const params = await searchParams;
  
  const requestedPage = typeof params.page === "string" ? Number(params.page) : 1;
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const requestedPageSize = typeof params.pageSize === "string" ? Number(params.pageSize) : 25;
  const pageSize = requestedPageSize === 10 || requestedPageSize === 50 ? requestedPageSize : 25;
  const search = typeof params.search === "string" ? params.search : "";
  const status = typeof params.status === "string" ? params.status : "all";
  const paymentStatus = typeof params.payment === "string" ? params.payment : "all";
  const orderType = typeof params.type === "string" ? params.type : "all";
  const dateFrom = typeof params.from === "string" ? params.from : undefined;
  const dateTo = typeof params.to === "string" ? params.to : undefined;

  const { success, data, totalPages, totalCount, currentPage } = await getOrderHistory({
    page,
    pageSize,
    search,
    status,
    paymentStatus,
    orderType,
    dateFrom,
    dateTo,
  });

  if (!success) {
    return (
      <div className="p-8 text-center text-destructive">
        <h2 className="font-bold">Error loading order history.</h2>
        <p>Please try again later.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader 
        heading="Order History" 
        description="View, search, and filter all past and present orders." 
      />
      
      <OrderHistoryTable 
        key={JSON.stringify([page, pageSize, search, status, paymentStatus, orderType, dateFrom, dateTo])}
        orders={data || []} 
        totalPages={totalPages || 1} 
        currentPage={currentPage || 1} 
        totalCount={totalCount || 0}
        pageSize={pageSize}
      />
    </div>
  );
}

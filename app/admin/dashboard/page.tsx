import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { 
  getDashboardKPIs, 
  getWeeklyRevenueTrend, 
  getTopSellingItems, 
  getRecentOrders,
  getLowStockAlerts,
  getOrderSourceDistribution
} from "@/server/queries/admin-analytics";
import { MetricCards } from "@/components/features/admin/dashboard/metric-cards";
import { RevenueChart } from "@/components/features/admin/dashboard/revenue-chart";
import { OrderSourceChart } from "@/components/features/admin/dashboard/order-source-chart";
import { LowStockWidget } from "@/components/features/admin/dashboard/low-stock-widget";
import { TopSellingWidget } from "@/components/features/admin/dashboard/top-selling-widget";
import { RecentOrdersTable } from "@/components/features/admin/dashboard/recent-orders-table";
import { StoreStatusToggle } from "@/components/features/admin/dashboard/store-status-toggle";
import { getStoreStatus } from "@/server/actions/settings";
import { hasPermission } from "@/lib/auth/rbac";
import { verifySessionOrRedirect } from "@/lib/auth/verify-session";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Dashboard",
};

// Using dynamic rendering for the dashboard
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const session = await verifySessionOrRedirect(["admin", "manager"]);
  const canReadOrders = hasPermission(session, "orders", "read");
  const canManageOrders = hasPermission(session, "orders", "update");
  const canReadMenu = hasPermission(session, "menu", "read");
  const canReadInventory = hasPermission(session, "inventory", "read");

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <PageHeader
          heading="Dashboard Overview" 
          description="Today’s order value, kitchen activity, and store health."
        />
        <Suspense fallback={<Skeleton className="h-[88px] w-full md:w-[420px]" />}>
          <StoreStatusWrapper editable={session.role === "admin"} restaurantId={session.restaurantId} />
        </Suspense>
      </div>
      
      {canReadOrders ? <Suspense fallback={<KpiSkeleton />}><KPIsWrapper /></Suspense> : <DashboardAccessNotice title="Order overview unavailable" description="Your account does not have permission to view order analytics." />}

      {/* Row 2: Charts */}
      {canReadOrders && <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2"><Suspense fallback={<Skeleton className="h-[520px] w-full" />}><RevenueChartWrapper /></Suspense></div>
        <div className="lg:col-span-1"><Suspense fallback={<Skeleton className="h-[520px] w-full" />}><OrderSourceWrapper /></Suspense></div>
      </div>}

      {/* Row 3: Operational Widgets */}
      {(canReadMenu || canReadInventory) && <div className={`grid grid-cols-1 gap-6 ${canReadMenu && canReadInventory ? "lg:grid-cols-2" : ""}`}>
        {canReadMenu && <div><Suspense fallback={<Skeleton className="h-[320px] w-full" />}><TopSellingWrapper /></Suspense></div>}
        <div><Suspense fallback={<Skeleton className="h-[320px] w-full" />}><LowStockWrapper canReadMenu={canReadMenu} canReadInventory={canReadInventory} /></Suspense></div>
      </div>}

      {/* Row 4: Recent Orders */}
      {canReadOrders && <div className="grid grid-cols-1 gap-6"><Suspense fallback={<Skeleton className="h-[420px] w-full" />}><RecentOrdersWrapper canUpdate={canManageOrders} /></Suspense></div>}
    </div>
  );
}

// Server Component Wrappers for parallel data fetching
async function KPIsWrapper() {
  const kpis = await getDashboardKPIs();
  return <MetricCards data={kpis} />;
}

async function RevenueChartWrapper() {
  const weeklyTrend = await getWeeklyRevenueTrend();
  return <RevenueChart data={weeklyTrend} />;
}

async function TopSellingWrapper() {
  const topItems = await getTopSellingItems(5);
  return <TopSellingWidget data={topItems} />;
}

async function RecentOrdersWrapper({ canUpdate }: { canUpdate: boolean }) {
  const recentOrders = await getRecentOrders(5);
  return <RecentOrdersTable data={recentOrders} canUpdate={canUpdate} />;
}

async function StoreStatusWrapper({ editable, restaurantId }: { editable: boolean; restaurantId: string | undefined }) {
  const isStoreOpen = await getStoreStatus(restaurantId);
  return <div className="w-full md:w-[420px]"><StoreStatusToggle key={`${isStoreOpen}-${editable}`} initialStatus={isStoreOpen} editable={editable} /></div>;
}

function KpiSkeleton() {
  return <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-[142px] w-full" />)}</div>;
}

async function OrderSourceWrapper() {
  const sources = await getOrderSourceDistribution();
  return <OrderSourceChart data={sources} />;
}

async function LowStockWrapper({ canReadMenu, canReadInventory }: { canReadMenu: boolean; canReadInventory: boolean }) {
  const lowStock = await getLowStockAlerts(5);
  const emptyMessage = canReadMenu && canReadInventory
    ? "No low-stock supplies or unavailable menu items need attention."
    : canReadInventory
      ? "No supplies are below their low-stock limits."
      : "No menu items are marked unavailable.";
  return <LowStockWidget data={lowStock} emptyMessage={emptyMessage} />;
}

function DashboardAccessNotice({ title, description }: { title: string; description: string }) {
  return <Card><CardHeader className="pb-2"><CardTitle className="text-base">{title}</CardTitle><CardDescription>{description}</CardDescription></CardHeader><CardContent className="text-sm text-muted-foreground">Ask your restaurant admin to update your access if you need this information.</CardContent></Card>;
}

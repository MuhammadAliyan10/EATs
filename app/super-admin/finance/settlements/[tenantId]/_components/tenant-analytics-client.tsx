"use client";

import { useQuery } from "@tanstack/react-query";
import { getTenantAnalytics } from "@/server/actions/super-admin/tenant-analytics";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency } from "@/lib/utils";
import { format } from "date-fns";
import { EatsRingChart, EatsTrendChart } from "@/components/charts/eats-visualizations";
import { eatsChartColors } from "@/components/charts/eats-chart-colors";
import { Store, TrendingUp, PackageCheck, Percent, ArrowLeft } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export function TenantAnalyticsClient({ tenantId }: { tenantId: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ["super-admin", "tenant-analytics", tenantId],
    queryFn: () => getTenantAnalytics(tenantId),
    staleTime: 5 * 60 * 1000,
  });

  if (isLoading) {
    return <TenantAnalyticsSkeleton />;
  }

  if (!data) return <div>Tenant not found.</div>;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Button variant="outline" size="icon" asChild>
          <Link href="/super-admin/finance/settlements">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <PageHeader 
          heading={`${data.restaurant.name} Analytics`} 
          description={`Comprehensive 90-day overview of orders, sources, and GMV for ${data.restaurant.slug}.`}
        />
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">90d Gross Volume (GMV)</CardTitle>
            <TrendingUp className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatCurrency(data.metrics.totalRevenue90d)}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Orders Placed</CardTitle>
            <Store className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{data.metrics.totalOrders90d}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Orders Delivered</CardTitle>
            <PackageCheck className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{data.metrics.totalDelivered90d}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Fulfillment Rate</CardTitle>
            <Percent className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{data.metrics.completionRate.toFixed(1)}%</div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-7">
        <Card className="lg:col-span-4">
          <CardHeader>
            <CardTitle>Daily Order Timeline (Last 30 Days)</CardTitle>
            <CardDescription>Visualizing order volume velocity.</CardDescription>
          </CardHeader>
          <CardContent className="px-2"><EatsTrendChart data={data.chartData} xKey="date" area series={[{ key: "orders", label: "Orders", color: eatsChartColors.orders }]} emptyMessage="No orders in the last 30 days." /></CardContent>
        </Card>

        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Traffic Source Breakdown</CardTitle>
            <CardDescription>WhatsApp vs Website acquisition.</CardDescription>
          </CardHeader>
          <CardContent><EatsRingChart data={data.sourceChartData.map((row, index) => ({ label: row.name, value: row.value, color: index === 0 ? eatsChartColors.traffic : eatsChartColors.comparison }))} emptyMessage="No attributed orders in the last 90 days." /></CardContent>
        </Card>
      </div>
      
      <Card>
        <CardHeader>
          <CardTitle>Recent Orders</CardTitle>
          <CardDescription>Latest 10 orders processed by this tenant.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-zinc-500 uppercase bg-zinc-50 border-b">
                <tr>
                  <th className="px-4 py-3 font-medium">Order ID</th>
                  <th className="px-4 py-3 font-medium">Customer</th>
                  <th className="px-4 py-3 font-medium">Amount</th>
                  <th className="px-4 py-3 font-medium">Source</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.recentOrders.map((o) => (
                  <tr key={o.id} className="hover:bg-zinc-50/50">
                    <td className="px-4 py-3 font-medium text-zinc-900">#{o.id}</td>
                    <td className="px-4 py-3 text-zinc-600">{o.customerName}</td>
                    <td className="px-4 py-3 text-zinc-600 font-medium">{formatCurrency(o.totalAmount)}</td>
                    <td className="px-4 py-3 text-zinc-600 capitalize">{o.source}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${o.status === 'delivered' ? 'bg-emerald-100 text-emerald-800' : 'bg-zinc-100 text-zinc-800'}`}>
                        {o.status.replace("_", " ")}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-zinc-500">
                      {o.createdAt ? format(new Date(o.createdAt), "PPp") : "-"}
                    </td>
                  </tr>
                ))}
                {data.recentOrders.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-zinc-500">
                      No orders found for this tenant in the last 90 days.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function TenantAnalyticsSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4 pb-4">
        <Skeleton className="h-10 w-10" />
        <div className="space-y-2">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-4 w-96" />
        </div>
      </div>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map(i => (
          <Card key={i}>
            <CardHeader className="pb-2"><Skeleton className="h-4 w-32" /></CardHeader>
            <CardContent><Skeleton className="h-8 w-24 mb-2" /></CardContent>
          </Card>
        ))}
      </div>
      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-7">
        <Skeleton className="h-[400px] lg:col-span-4 rounded-xl" />
        <Skeleton className="h-[400px] lg:col-span-3 rounded-xl" />
      </div>
    </div>
  );
}

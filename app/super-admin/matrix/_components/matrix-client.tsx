"use client";

import { useQuery } from "@tanstack/react-query";
import { getMatrixAnalytics } from "@/server/actions/super-admin/matrix";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { MonthlyRevenueChart } from "./monthly-revenue-chart";
import { TenantGrowthChart } from "./tenant-growth-chart";
import { OrderTypePieChart } from "./order-type-pie-chart";
import { TopTenantsChart } from "./top-tenants-chart";
import { CumulativeAreaChart } from "./cumulative-area-chart";
import { PlatformHealthRadar } from "./platform-health-radar";
import { OrderEconomicsScatter } from "./order-economics-scatter";
import { RefreshButton } from "../../_components/refresh-button";
import { Skeleton } from "@/components/ui/skeleton";

export function MatrixClient() {
  const { data, isLoading } = useQuery({
    queryKey: ["super-admin", "matrix"],
    queryFn: () => getMatrixAnalytics(),
    staleTime: 5 * 60 * 1000,
  });

  if (isLoading || !data) {
    return <MatrixSkeleton />;
  }

  return (
    <div className="space-y-6">
      <PageHeader 
        heading="Growth Analytics" 
        description="Deep dive into platform matrix, revenue cycles, and tenant performance." 
      >
        <RefreshButton queryKey={["super-admin", "matrix"]} />
      </PageHeader>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle>Platform Health Index</CardTitle>
            <CardDescription>Radar analysis of 5 core SaaS vitals.</CardDescription>
          </CardHeader>
          <CardContent>
            <PlatformHealthRadar data={data.platformHealth} />
          </CardContent>
        </Card>
        
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Cumulative Scale (Area)</CardTitle>
            <CardDescription>Stacked growth of total GMV vs Platform Revenue.</CardDescription>
          </CardHeader>
          <CardContent>
            <CumulativeAreaChart data={data.cumulativeRevenue} />
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Order Economics (Scatter)</CardTitle>
            <CardDescription>Visualizing Delivery Distance vs Fee vs Order Value.</CardDescription>
          </CardHeader>
          <CardContent>
            <OrderEconomicsScatter data={data.orderEconomics} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Financial Matrix (Composed)</CardTitle>
            <CardDescription>Correlation between Gross GMV (Bars) and Platform Revenue (Line).</CardDescription>
          </CardHeader>
          <CardContent>
            <MonthlyRevenueChart data={data.monthlyRevenue} />
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle>Order Modalities (Pie)</CardTitle>
            <CardDescription>All-time breakdown of platform traffic.</CardDescription>
          </CardHeader>
          <CardContent>
            <OrderTypePieChart data={data.orderTypeData} />
          </CardContent>
        </Card>

        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle>Tenant Velocity (Bar)</CardTitle>
            <CardDescription>New restaurants joining per month.</CardDescription>
          </CardHeader>
          <CardContent>
            <TenantGrowthChart data={data.tenantGrowth} />
          </CardContent>
        </Card>

        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle>Top Performing Tenants (H-Bar)</CardTitle>
            <CardDescription>All-time highest GMV generating restaurants.</CardDescription>
          </CardHeader>
          <CardContent>
            <TopTenantsChart data={data.topTenants} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function MatrixSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center pb-4 border-b">
        <div className="space-y-2">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-4 w-96" />
        </div>
        <Skeleton className="h-9 w-32" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader><Skeleton className="h-6 w-48 mb-2" /><Skeleton className="h-4 w-64" /></CardHeader>
          <CardContent><Skeleton className="h-[300px] w-full" /></CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader><Skeleton className="h-6 w-48 mb-2" /><Skeleton className="h-4 w-64" /></CardHeader>
          <CardContent><Skeleton className="h-[300px] w-full" /></CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><Skeleton className="h-6 w-48 mb-2" /><Skeleton className="h-4 w-64" /></CardHeader>
          <CardContent><Skeleton className="h-[300px] w-full" /></CardContent>
        </Card>
        <Card>
          <CardHeader><Skeleton className="h-6 w-48 mb-2" /><Skeleton className="h-4 w-64" /></CardHeader>
          <CardContent><Skeleton className="h-[300px] w-full" /></CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {[1, 2, 3].map((i) => (
          <Card key={i} className="lg:col-span-1">
            <CardHeader><Skeleton className="h-6 w-48 mb-2" /><Skeleton className="h-4 w-64" /></CardHeader>
            <CardContent><Skeleton className="h-[300px] w-full" /></CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

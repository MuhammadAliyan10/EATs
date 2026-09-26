"use client";

import { useQuery } from "@tanstack/react-query";
import { getDashboardMetrics } from "@/server/actions/super-admin";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { Store, Banknote, TrendingUp, Database, CheckCircle2, XCircle, Settings } from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import Link from "next/link";
import { RefreshButton } from "./refresh-button";
import { GmvChart } from "./gmv-chart";
import { Skeleton } from "@/components/ui/skeleton";

export function DashboardClient() {
  const { data, isLoading } = useQuery({
    queryKey: ["super-admin", "dashboard"],
    queryFn: () => getDashboardMetrics(),
    staleTime: 5 * 60 * 1000, // 5 minutes cache
  });

  if (isLoading || !data) {
    return <DashboardSkeleton />;
  }

  const { metrics, tenants, recentLedger, chartData } = data;

  return (
    <div className="space-y-6">
      <PageHeader 
        heading="Platform Overview" 
        description="Real-time aggregation across all SaaS tenants." 
      >
        <RefreshButton queryKey={["super-admin", "dashboard"]} />
      </PageHeader>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Active Tenants</CardTitle>
            <Store className="h-4 w-4 text-zinc-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{metrics.totalTenants}</div>
            <p className="text-xs text-zinc-500 mt-1">Platform capacity</p>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Platform Revenue</CardTitle>
            <Banknote className="h-4 w-4 text-zinc-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-emerald-600">{formatCurrency(metrics.platformRevenue)}</div>
            <p className="text-xs text-zinc-500 mt-1">All time fees collected</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Gross GMV Processed</CardTitle>
            <TrendingUp className="h-4 w-4 text-zinc-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatCurrency(metrics.grossGmv30d)}</div>
            <p className="text-xs text-zinc-500 mt-1">Last 30 days</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Neon DB Compute</CardTitle>
            <Database className="h-4 w-4 text-zinc-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-amber-600">Active</div>
            <p className="text-xs text-zinc-500 mt-1">Check Neon Console</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-3">
          <Card>
            <CardHeader>
              <CardTitle>Platform GMV (Last 7 Days)</CardTitle>
              <CardDescription>Daily gross merchandise value across all tenants.</CardDescription>
            </CardHeader>
            <CardContent>
              <GmvChart data={chartData} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Tenant Health Overview</CardTitle>
              <CardDescription>Live status and ledger balances for all restaurants.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-zinc-500 uppercase bg-zinc-50 border-b">
                    <tr>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 font-medium">Restaurant</th>
                      <th className="px-4 py-3 font-medium text-right">Balance</th>
                      <th className="px-4 py-3 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {tenants.map((tenant) => (
                      <tr key={tenant.id} className="hover:bg-zinc-50/50">
                        <td className="px-4 py-3">
                          {tenant.isActive ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                          ) : (
                            <XCircle className="h-4 w-4 text-rose-500" />
                          )}
                        </td>
                        <td className="px-4 py-3 font-medium text-zinc-900">
                          {tenant.name}
                          <div className="text-xs text-zinc-500 font-normal">{tenant.slug}</div>
                        </td>
                        <td className={`px-4 py-3 text-right font-medium ${tenant.currentBalance < 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                          {formatCurrency(tenant.currentBalance)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button variant="ghost" size="sm" asChild>
                            <Link href={`/super-admin/restaurants?id=${tenant.id}`}>
                              <Settings className="h-4 w-4" />
                            </Link>
                          </Button>
                        </td>
                      </tr>
                    ))}
                    {tenants.length === 0 && (
                      <tr>
                        <td colSpan={4} className="px-4 py-8 text-center text-zinc-500">
                          No tenants provisioned yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Recent Ledger Activity</CardTitle>
            <CardDescription>Latest billing events across the platform.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {recentLedger.map((event) => (
                <div key={event.id} className="flex items-start justify-between border-b pb-4 last:border-0 last:pb-0">
                  <div className="space-y-1">
                    <p className="text-sm font-medium leading-none text-zinc-900">
                      {event.restaurant?.name || "Unknown Tenant"}
                    </p>
                    <p className="text-xs text-zinc-500">
                      {event.description}
                    </p>
                    <p className="text-[10px] text-zinc-400">
                      {new Date(event.createdAt || "").toLocaleString()}
                    </p>
                  </div>
                  <div className={`text-sm font-medium ${event.amount > 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                    {event.amount > 0 ? '+' : ''}{formatCurrency(event.amount)}
                  </div>
                </div>
              ))}
              {recentLedger.length === 0 && (
                <div className="text-sm text-zinc-500 text-center py-4">
                  No recent ledger activity.
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center pb-4 border-b">
        <div className="space-y-2">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-4 w-96" />
        </div>
        <Skeleton className="h-9 w-32" />
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <Card key={i}>
            <CardHeader className="pb-2"><Skeleton className="h-4 w-32" /></CardHeader>
            <CardContent><Skeleton className="h-8 w-24 mb-2" /><Skeleton className="h-3 w-40" /></CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-3">
          <Card>
            <CardHeader><Skeleton className="h-6 w-48 mb-2" /><Skeleton className="h-4 w-64" /></CardHeader>
            <CardContent><Skeleton className="h-[300px] w-full" /></CardContent>
          </Card>
          <Card>
            <CardHeader><Skeleton className="h-6 w-48 mb-2" /><Skeleton className="h-4 w-64" /></CardHeader>
            <CardContent><Skeleton className="h-[200px] w-full" /></CardContent>
          </Card>
        </div>
        <Card className="lg:col-span-2">
          <CardHeader><Skeleton className="h-6 w-48 mb-2" /><Skeleton className="h-4 w-64" /></CardHeader>
          <CardContent><Skeleton className="h-[400px] w-full" /></CardContent>
        </Card>
      </div>
    </div>
  );
}

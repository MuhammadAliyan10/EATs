"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getMatrixAnalytics } from "@/server/actions/super-admin/matrix";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { RefreshButton } from "../../_components/refresh-button";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/utils";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowDownRight, ArrowUpRight, Banknote, CheckCircle2, ShoppingBag, Store } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const PERIOD_OPTIONS = [30, 60, 90, 180] as const;
const CHART_COLORS = ["#6366f1", "#06b6d4", "#10b981", "#f59e0b", "#f97316", "#ec4899", "#8b5cf6", "#14b8a6"];
const STATUS_COLORS: Record<string, string> = {
  pending: "#f59e0b", approved: "#06b6d4", preparing: "#6366f1", ready_for_pickup: "#8b5cf6",
  delayed: "#f97316", out_for_delivery: "#0ea5e9", delivered: "#10b981", cancelled: "#ef4444", rejected: "#71717a",
};

function TrendCard({ title, value, delta, helper, icon: Icon, tone, iconTone, hasActivity }: {
  title: string; value: string; delta: number | null; helper: string; icon: LucideIcon; tone: string; iconTone: string; hasActivity: boolean;
}) {
  const isUp = delta !== null && delta > 0;
  const DeltaIcon = isUp ? ArrowUpRight : ArrowDownRight;
  const isFlat = delta === null || Math.abs(delta) < 0.05;
  return (
    <Card className="overflow-hidden border-0 shadow-sm ring-1 ring-border/70">
      <div className={cn("h-1", tone)} />
      <CardContent className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm text-muted-foreground">{title}</p>
            <p className="mt-2 text-2xl font-bold tracking-tight">{value}</p>
          </div>
          <span className={cn("rounded-xl p-2.5", iconTone)}><Icon className="size-5" /></span>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-1 font-semibold", isFlat ? "bg-muted text-muted-foreground" : isUp ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700")}>
            {!isFlat && <DeltaIcon className="size-3.5" />}{delta === null ? (hasActivity ? "New this period" : "No activity") : isFlat ? "About the same" : `${Math.abs(delta).toFixed(1)}%`}
          </span>
          <span className="text-muted-foreground">{helper}</span>
        </div>
      </CardContent>
    </Card>
  );
}

function EmptyChart({ children }: { children: string }) {
  return <div className="flex h-64 items-center justify-center rounded-xl border border-dashed bg-muted/20 px-6 text-center text-sm text-muted-foreground">{children}</div>;
}

export function MatrixClient() {
  const [period, setPeriod] = useState<number>(90);
  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["super-admin", "matrix", period],
    queryFn: () => getMatrixAnalytics(period),
    staleTime: 5 * 60 * 1000,
  });

  if (isError) return <Card><CardContent className="flex flex-col items-center gap-3 p-10 text-center"><p className="font-semibold">We couldn&apos;t load platform insights.</p><Button onClick={() => void refetch()}>Try again</Button></CardContent></Card>;
  if (isLoading || !data) return <MatrixSkeleton />;

  const { kpis, dailyData, tenantGrowth, orderTypeData, statusBreakdown, topTenants, totalTenants, activeTenants } = data;
  const chartHasOrders = dailyData.some((point) => point.orders > 0);
  const orderTypeTotal = orderTypeData.reduce((total, item) => total + item.value, 0);
  const statusTotal = statusBreakdown.reduce((total, item) => total + item.count, 0);
  const maxTenantGmv = Math.max(...topTenants.map((tenant) => tenant.gmv), 1);
  const maxStatusCount = Math.max(...statusBreakdown.map((entry) => entry.count), 1);

  return (
    <div className="space-y-7 pb-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <PageHeader heading="Platform at a glance" description="See how sales, orders, and restaurant sign-ups are changing." />
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border bg-card p-1" aria-label="Choose reporting period">
            {PERIOD_OPTIONS.map((days) => <Button key={days} type="button" variant={period === days ? "default" : "ghost"} size="sm" onClick={() => setPeriod(days)} aria-pressed={period === days}>{days} days</Button>)}
          </div>
          <RefreshButton queryKey={["super-admin", "matrix", period]} />
        </div>
      </div>

      <section aria-label="Platform results" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <TrendCard title="Restaurant order sales" value={formatCurrency(kpis.currentGmv)} delta={kpis.gmvDelta} helper={`vs ${kpis.prevGmv > 0 ? formatCurrency(kpis.prevGmv) : "no sales"} in the previous ${period} days`} icon={Banknote} tone="bg-indigo-500" iconTone="bg-indigo-100 text-indigo-700" hasActivity={kpis.currentGmv > 0} />
        <TrendCard title="Orders placed" value={kpis.currentOrders.toLocaleString()} delta={kpis.ordersDelta} helper={`vs ${kpis.prevOrders > 0 ? kpis.prevOrders.toLocaleString() : "no orders"} previously`} icon={ShoppingBag} tone="bg-cyan-500" iconTone="bg-cyan-100 text-cyan-700" hasActivity={kpis.currentOrders > 0} />
        <TrendCard title="Average order" value={formatCurrency(kpis.currentAov)} delta={kpis.aovDelta} helper={`vs ${kpis.prevAov > 0 ? formatCurrency(kpis.prevAov) : "no orders"} previously`} icon={Banknote} tone="bg-amber-500" iconTone="bg-amber-100 text-amber-700" hasActivity={kpis.currentAov > 0} />
        <TrendCard title="Orders delivered" value={`${kpis.currentRate.toFixed(0)}%`} delta={kpis.rateDelta} helper={`${kpis.currentResolved} finished orders · vs ${kpis.prevResolved > 0 ? `${kpis.prevRate.toFixed(0)}%` : "no finished orders"} previously`} icon={CheckCircle2} tone="bg-emerald-500" iconTone="bg-emerald-100 text-emerald-700" hasActivity={kpis.currentResolved > 0} />
      </section>
      <p className="-mt-4 text-xs text-muted-foreground">{activeTenants} of {totalTenants} restaurants are active.</p>

      <Card className="overflow-hidden border-0 shadow-sm ring-1 ring-border/70">
        <CardHeader>
          <CardTitle>Sales each day</CardTitle>
        <CardDescription>Order totals from completed and in-progress orders over the last {period} days. Cancelled and rejected orders are left out.</CardDescription>
        </CardHeader>
        <CardContent>
          {!chartHasOrders ? <EmptyChart>No orders in this period yet. New sales will appear here.</EmptyChart> : (
            <ResponsiveContainer width="100%" height={300}>
              <AreaChart data={dailyData} margin={{ top: 12, right: 10, left: 8, bottom: 0 }}>
                <defs><linearGradient id="platformSalesFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#6366f1" stopOpacity={0.32} /><stop offset="95%" stopColor="#6366f1" stopOpacity={0.02} /></linearGradient></defs>
                <CartesianGrid vertical={false} strokeDasharray="3 5" stroke="var(--border)" />
                <XAxis dataKey="date" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} minTickGap={28} />
                <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} tickFormatter={(value: number) => value >= 1000 ? `Rs. ${Math.round(value / 1000)}k` : `Rs. ${value}`} width={62} />
                <Tooltip formatter={(value) => [formatCurrency(Number(value)), "Sales"]} contentStyle={{ borderRadius: 12, borderColor: "var(--border)" }} />
                <Area type="monotone" dataKey="gmv" name="Sales" stroke="#6366f1" strokeWidth={3} fill="url(#platformSalesFill)" activeDot={{ r: 5, fill: "#4f46e5", stroke: "white", strokeWidth: 2 }} />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card className="border-0 shadow-sm ring-1 ring-border/70">
          <CardHeader><CardTitle>New restaurants</CardTitle><CardDescription>Restaurants joining each month, over the last 12 months.</CardDescription></CardHeader>
          <CardContent>
            {tenantGrowth.every((month) => month.onboarded === 0) ? <EmptyChart>No new restaurants have joined in this period.</EmptyChart> : (
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={tenantGrowth} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                  <CartesianGrid vertical={false} strokeDasharray="3 5" stroke="var(--border)" />
                  <XAxis dataKey="month" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} />
                  <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} />
                  <Tooltip formatter={(value) => [Number(value), "New restaurants"]} contentStyle={{ borderRadius: 12, borderColor: "var(--border)" }} />
                  <Bar dataKey="onboarded" name="New restaurants" fill="#06b6d4" radius={[7, 7, 0, 0]} maxBarSize={34} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card className="border-0 shadow-sm ring-1 ring-border/70">
          <CardHeader><CardTitle>Restaurant sales leaders</CardTitle><CardDescription>Top restaurants by sales in the last {period} days. Order counts are shown beside each bar.</CardDescription></CardHeader>
          <CardContent>
            {topTenants.length === 0 ? <EmptyChart>No restaurant sales in this period yet.</EmptyChart> : <div className="space-y-5 py-1">
              {topTenants.map((tenant, index) => <div key={tenant.id} className="space-y-2">
                <div className="flex items-center justify-between gap-3 text-sm"><span className="min-w-0 truncate font-medium"><span className="mr-2 text-muted-foreground">{index + 1}.</span>{tenant.name}</span><span className="shrink-0 text-right font-semibold">{formatCurrency(tenant.gmv)}<span className="ml-2 text-xs font-normal text-muted-foreground">{tenant.orderCount} orders</span></span></div>
                <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full transition-[width]" style={{ width: `${Math.max(4, (tenant.gmv / maxTenantGmv) * 100)}%`, backgroundColor: CHART_COLORS[index % CHART_COLORS.length] }} /></div>
              </div>)}
            </div>}
          </CardContent>
        </Card>

        <Card className="border-0 shadow-sm ring-1 ring-border/70">
          <CardHeader><CardTitle>How customers order</CardTitle><CardDescription>Order type mix in the last {period} days · {orderTypeTotal.toLocaleString()} orders</CardDescription></CardHeader>
          <CardContent>
            {orderTypeTotal === 0 ? <EmptyChart>No orders to compare yet.</EmptyChart> : <div className="space-y-5 py-1">
              {orderTypeData.map((item, index) => <div key={item.name} className="space-y-2">
                <div className="flex justify-between gap-3 text-sm"><span className="font-medium">{item.name}</span><span className="text-muted-foreground">{item.value.toLocaleString()} · {Math.round((item.value / orderTypeTotal) * 100)}%</span></div>
                <div className="h-3 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full" style={{ width: `${(item.value / orderTypeTotal) * 100}%`, backgroundColor: CHART_COLORS[index % CHART_COLORS.length] }} /></div>
              </div>)}
            </div>}
          </CardContent>
        </Card>

        <Card className="border-0 shadow-sm ring-1 ring-border/70">
          <CardHeader><CardTitle>Order progress</CardTitle><CardDescription>What happened to orders placed in the last {period} days · {statusTotal.toLocaleString()} orders</CardDescription></CardHeader>
          <CardContent>
            {statusTotal === 0 ? <EmptyChart>No orders to show yet.</EmptyChart> : <div className="space-y-4 py-1">
              {statusBreakdown.map((entry) => {
                const key = entry.status.replaceAll(" ", "_");
                const readableStatus = entry.status.replace(/\b\w/g, (letter) => letter.toUpperCase());
                return <div key={entry.status} className="flex items-center gap-3 text-sm">
                  <span className="w-32 shrink-0 truncate text-muted-foreground">{readableStatus}</span>
                  <div className="h-3 flex-1 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full" style={{ width: `${(entry.count / maxStatusCount) * 100}%`, backgroundColor: STATUS_COLORS[key] ?? "#6366f1" }} /></div>
                  <span className="w-10 text-right font-semibold tabular-nums">{entry.count}</span>
                </div>;
              })}
            </div>}
          </CardContent>
        </Card>
      </div>
      <p className="flex items-center gap-2 text-xs text-muted-foreground"><Store className="size-3.5" />Data refreshes every 5 minutes{isFetching ? " · Updating now" : ""}</p>
    </div>
  );
}

function MatrixSkeleton() {
  return <div className="space-y-7"><div className="flex justify-between"><div className="space-y-2"><Skeleton className="h-8 w-56" /><Skeleton className="h-4 w-80" /></div><Skeleton className="h-10 w-64" /></div><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[1, 2, 3, 4].map((item) => <Card key={item}><CardContent className="p-5"><Skeleton className="h-28 w-full" /></CardContent></Card>)}</div>{[300, 260, 260].map((height) => <Card key={height}><CardContent className="p-5"><Skeleton className="w-full" style={{ height }} /></CardContent></Card>)}</div>;
}

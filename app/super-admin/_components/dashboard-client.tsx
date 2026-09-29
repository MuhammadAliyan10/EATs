"use client";

import { useQuery } from "@tanstack/react-query";
import { getDashboardMetrics, getTenantReadiness } from "@/server/actions/super-admin";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shared/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { RefreshButton } from "./refresh-button";
import { GmvChart } from "./gmv-chart";
import { formatCurrency } from "@/lib/utils";
import { formatDistanceToNow } from "date-fns";
import Link from "next/link";
import {
  Store, Banknote, TrendingUp, Users, ShoppingBag,
  CheckCircle2, XCircle, AlertCircle, Clock, ArrowUpRight,
  ArrowRight, Zap, Package, Activity,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────

type DashboardData = Awaited<ReturnType<typeof getDashboardMetrics>>;

// ─── Helpers ──────────────────────────────────────────────────────────────────

const STATUS_CONFIG: Record<string, { label: string; color: string; icon: LucideIcon }> = {
  pending:    { label: "Pending",    color: "bg-amber-100 text-amber-700 border-amber-200",   icon: Clock },
  preparing:  { label: "Preparing",  color: "bg-blue-100 text-blue-700 border-blue-200",     icon: Package },
  ready:      { label: "Ready",      color: "bg-violet-100 text-violet-700 border-violet-200", icon: Zap },
  delivered:  { label: "Delivered",  color: "bg-emerald-100 text-emerald-700 border-emerald-200", icon: CheckCircle2 },
  cancelled:  { label: "Cancelled",  color: "bg-red-100 text-red-700 border-red-200",        icon: XCircle },
  rejected:   { label: "Rejected",   color: "bg-rose-100 text-rose-700 border-rose-200",     icon: AlertCircle },
};

const TIER_COLORS: Record<string, string> = {
  starter:    "bg-zinc-100 text-zinc-600",
  pro:        "bg-indigo-100 text-indigo-700",
  enterprise: "bg-amber-100 text-amber-700",
};

// ─── KPI Card ────────────────────────────────────────────────────────────────

function KpiCard({
  title, value, sub, icon: Icon, iconColor, trend,
}: {
  title: string;
  value: string;
  sub: string;
  icon: LucideIcon;
  iconColor: string;
  trend?: { value: string; positive: boolean };
}) {
  return (
    <Card className="relative overflow-hidden">
      <CardContent className="p-5">
        <div className="flex items-start justify-between">
          <div className="space-y-1">
            <p className="text-xs font-medium text-zinc-500 uppercase tracking-wide">{title}</p>
            <p className="text-2xl font-bold text-zinc-900">{value}</p>
            <p className="text-xs text-zinc-400">{sub}</p>
          </div>
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${iconColor}`}>
            <Icon className="w-5 h-5" />
          </div>
        </div>
        {trend && (
          <div className={`mt-3 flex items-center gap-1 text-xs font-medium ${trend.positive ? "text-emerald-600" : "text-red-600"}`}>
            <ArrowUpRight className={`w-3.5 h-3.5 ${!trend.positive ? "rotate-180" : ""}`} />
            {trend.value} vs yesterday
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ─── Main Component ──────────────────────────────────────────────────────────

export function DashboardClient() {
  const { data, isLoading } = useQuery({
    queryKey: ["super-admin", "dashboard"],
    queryFn: () => getDashboardMetrics(),
    staleTime: 2 * 60 * 1000,
    refetchInterval: 5 * 60 * 1000,
  });
  const readinessQuery = useQuery({
    queryKey: ["super-admin", "tenant-readiness"],
    queryFn: () => getTenantReadiness(),
    staleTime: 5 * 60 * 1000,
  });

  if (isLoading || !data) return <DashboardSkeleton />;

  const { metrics, tenants, recentLedger, recentOrders, chartData } = data;

  const totalStatus = Object.values(metrics.statusCounts).reduce((a, b) => a + b, 0) || 1;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <PageHeader
          heading="Overview"
          description="Real-time aggregation across all tenants on the EATs platform."
        />
        <div className="flex items-center gap-2">
          <RefreshButton queryKey={["super-admin", "dashboard"]} />
          <Button variant="outline" size="sm" asChild>
            <Link href="/super-admin/restaurants">
              <Store className="w-4 h-4 mr-2" /> Manage Tenants
            </Link>
          </Button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          title="Active Tenants"
          value={String(metrics.activeTenants)}
          sub={`${metrics.inactiveTenants} inactive · ${metrics.totalTenants} total`}
          icon={Store}
          iconColor="bg-indigo-100 text-indigo-600"
        />
        <KpiCard
          title="GMV (30 Days)"
          value={formatCurrency(metrics.grossGmv30d)}
          sub="Gross merchandise value"
          icon={TrendingUp}
          iconColor="bg-emerald-100 text-emerald-600"
          trend={{ value: formatCurrency(metrics.gmvYesterday), positive: metrics.gmvYesterday > 0 }}
        />
        <KpiCard
          title="Platform Revenue"
          value={formatCurrency(metrics.platformRevenue)}
          sub="All-time commissions + fees"
          icon={Banknote}
          iconColor="bg-amber-100 text-amber-600"
        />
        <KpiCard
          title="Total Orders"
          value={String(metrics.totalOrders)}
          sub="All-time platform orders"
          icon={ShoppingBag}
          iconColor="bg-violet-100 text-violet-600"
          trend={{ value: `+${metrics.ordersYesterday}`, positive: metrics.ordersYesterday > 0 }}
        />
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Tenant launch readiness</CardTitle>
            <CardDescription>Active restaurants missing setup needed to take orders reliably.</CardDescription>
          </div>
          <Button variant="outline" size="sm" asChild><Link href="/super-admin/restaurants">Review tenants</Link></Button>
        </CardHeader>
        <CardContent>
          {readinessQuery.isLoading ? <div className="space-y-2"><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div> : readinessQuery.data?.tenants.length ? (
            <div className="space-y-2">
              {readinessQuery.data.tenants.map((tenant) => <div key={tenant.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3">
                <span className="font-medium">{tenant.name}</span>
                <div className="flex flex-wrap gap-1.5">
                  {!tenant.isActive && <Badge variant="secondary">Suspended</Badge>}
                  {tenant.issues.map((issue) => <Badge key={issue} variant="outline" className="border-amber-400 text-amber-800">{issue}</Badge>)}
                </div>
              </div>)}
              {readinessQuery.data.attentionCount > readinessQuery.data.tenants.length && <p className="pt-2 text-sm text-muted-foreground">Showing {readinessQuery.data.tenants.length} tenant records requiring attention.</p>}
            </div>
          ) : <p className="text-sm text-muted-foreground">No setup issues found for active tenants.</p>}
        </CardContent>
      </Card>

      {/* Second Row: Users + Order Status */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <KpiCard
          title="Platform Users"
          value={String(metrics.totalUsers)}
          sub="Across all tenant portals"
          icon={Users}
          iconColor="bg-rose-100 text-rose-600"
        />

        {/* Order Status Breakdown */}
        <Card className="lg:col-span-2">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium text-zinc-500 uppercase tracking-wide">Order Status (Last 30d)</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-3 gap-3">
              {Object.entries(STATUS_CONFIG).map(([key, cfg]) => {
                const count = metrics.statusCounts[key] ?? 0;
                const pct = Math.round((count / totalStatus) * 100);
                const Icon = cfg.icon;
                return (
                  <div key={key} className={`rounded-lg border px-3 py-2.5 ${cfg.color}`}>
                    <div className="flex items-center gap-1.5 mb-1">
                      <Icon className="w-3.5 h-3.5" />
                      <span className="text-xs font-medium">{cfg.label}</span>
                    </div>
                    <p className="text-lg font-bold">{count}</p>
                    <p className="text-[10px] opacity-70">{pct}%</p>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Main Content: Chart + Tables */}
      <div className="grid gap-6 lg:grid-cols-5">
        {/* Left: Chart + Tenants */}
        <div className="space-y-6 lg:col-span-3">
          {/* GMV Chart */}
          <Card>
            <CardHeader>
              <CardTitle>GMV (Last 7 Days)</CardTitle>
              <CardDescription>Daily gross merchandise value across all tenants.</CardDescription>
            </CardHeader>
            <CardContent>
              <GmvChart data={chartData} />
            </CardContent>
          </Card>

          {/* Recent Orders */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Recent Orders</CardTitle>
                <CardDescription>Latest orders placed platform-wide.</CardDescription>
              </div>
              <Button variant="ghost" size="sm" asChild>
                <Link href="/super-admin/analytics"><ArrowRight className="w-4 h-4" /></Link>
              </Button>
            </CardHeader>
            <CardContent className="p-0">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-zinc-50/80 text-xs text-zinc-500 uppercase">
                    <th className="px-4 py-2.5 text-left font-medium">Order</th>
                    <th className="px-4 py-2.5 text-left font-medium">Restaurant</th>
                    <th className="px-4 py-2.5 text-left font-medium">Status</th>
                    <th className="px-4 py-2.5 text-right font-medium">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {recentOrders.length === 0 ? (
                    <tr><td colSpan={4} className="px-4 py-8 text-center text-zinc-400">No orders yet.</td></tr>
                  ) : (
                    recentOrders.map(order => {
                      const cfg = STATUS_CONFIG[order.status] ?? STATUS_CONFIG["pending"];
                      const StatusIcon = cfg.icon;
                      return (
                        <tr key={order.id} className="hover:bg-zinc-50/50">
                          <td className="px-4 py-3">
                            <p className="font-mono text-xs font-medium text-zinc-700">#{order.id.slice(0, 8)}</p>
                            <p className="text-[10px] text-zinc-400 mt-0.5">
                              {order.createdAt ? formatDistanceToNow(new Date(order.createdAt), { addSuffix: true }) : "—"}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-zinc-600 text-xs">{order.restaurant?.name ?? "—"}</td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border ${cfg.color}`}>
                              <StatusIcon className="w-3 h-3" />
                              {cfg.label}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right font-medium text-zinc-900">
                            {formatCurrency(Number(order.totalAmount ?? 0))}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </div>

        {/* Right: Tenant Health + Ledger */}
        <div className="space-y-6 lg:col-span-2">
          {/* Tenant Health */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-3">
              <div>
                <CardTitle>Tenant Health</CardTitle>
                <CardDescription>Live balances per restaurant.</CardDescription>
              </div>
              <Button variant="ghost" size="sm" asChild>
                <Link href="/super-admin/restaurants"><ArrowRight className="w-4 h-4" /></Link>
              </Button>
            </CardHeader>
            <CardContent className="p-0">
              <div className="divide-y">
                {tenants.length === 0 ? (
                  <div className="px-4 py-8 text-center text-zinc-400">No tenants yet.</div>
                ) : (
                  tenants.slice(0, 6).map(tenant => (
                    <div key={tenant.id} className="flex items-center gap-3 px-4 py-3 hover:bg-zinc-50/50 transition-colors">
                      <div className={`w-2 h-2 rounded-full shrink-0 ${tenant.isActive ? "bg-emerald-500" : "bg-red-400"}`} />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-zinc-900 truncate">{tenant.name}</p>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span className={`text-[10px] px-1.5 py-0 rounded-full font-medium capitalize ${TIER_COLORS[tenant.subscriptionTier ?? "starter"]}`}>
                            {tenant.subscriptionTier ?? "starter"}
                          </span>
                        </div>
                      </div>
                      <div className={`text-sm font-semibold tabular-nums ${(tenant.currentBalance ?? 0) < 0 ? "text-red-600" : "text-emerald-600"}`}>
                        {formatCurrency(tenant.currentBalance ?? 0)}
                      </div>
                    </div>
                  ))
                )}
              </div>
              {tenants.length > 6 && (
                <div className="px-4 py-3 border-t">
                  <Button variant="ghost" size="sm" className="w-full text-xs" asChild>
                    <Link href="/super-admin/restaurants">View all {tenants.length} tenants</Link>
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Recent Ledger */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-3">
              <div>
                <CardTitle>Ledger</CardTitle>
                <CardDescription>Latest billing events.</CardDescription>
              </div>
              <Button variant="ghost" size="sm" asChild>
                <Link href="/super-admin/finance/history"><ArrowRight className="w-4 h-4" /></Link>
              </Button>
            </CardHeader>
            <CardContent className="p-0">
              <div className="divide-y">
                {recentLedger.length === 0 ? (
                  <div className="px-4 py-8 text-center text-zinc-400">No ledger activity.</div>
                ) : (
                  recentLedger.map(event => (
                    <div key={event.id} className="flex items-start justify-between px-4 py-3 hover:bg-zinc-50/50">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-zinc-800 truncate">{event.restaurant?.name ?? "—"}</p>
                        <p className="text-[10px] text-zinc-400 mt-0.5 truncate max-w-[140px]">{event.description}</p>
                        <p className="text-[10px] text-zinc-300">
                          {event.createdAt ? formatDistanceToNow(new Date(event.createdAt), { addSuffix: true }) : ""}
                        </p>
                      </div>
                      <span className={`text-xs font-semibold tabular-nums ml-2 shrink-0 ${event.amount > 0 ? "text-emerald-600" : "text-red-600"}`}>
                        {event.amount > 0 ? "+" : ""}{formatCurrency(event.amount)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Quick Actions */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium text-zinc-500 uppercase tracking-wide">Quick Actions</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: "Onboard Tenant",  href: "/super-admin/restaurants", icon: Store,     color: "hover:bg-indigo-50 hover:border-indigo-200 hover:text-indigo-700" },
              { label: "Manage Users",    href: "/super-admin/users",       icon: Users,     color: "hover:bg-violet-50 hover:border-violet-200 hover:text-violet-700" },
              { label: "Settlements",     href: "/super-admin/finance/settlements", icon: Banknote, color: "hover:bg-emerald-50 hover:border-emerald-200 hover:text-emerald-700" },
              { label: "Activity Feed",   href: "/super-admin/activity",    icon: Activity,  color: "hover:bg-amber-50 hover:border-amber-200 hover:text-amber-700" },
            ].map(({ label, href, icon: Icon, color }) => (
              <Link key={href} href={href}
                className={`flex items-center gap-3 rounded-xl border border-zinc-200 px-4 py-3 text-sm font-medium text-zinc-600 transition-all ${color}`}>
                <Icon className="w-4 h-4 shrink-0" />
                {label}
              </Link>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// ─── Skeleton ─────────────────────────────────────────────────────────────────

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div className="space-y-2"><Skeleton className="h-8 w-48" /><Skeleton className="h-4 w-72" /></div>
        <Skeleton className="h-9 w-32" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1,2,3,4].map(i => (
          <Card key={i}><CardContent className="p-5 space-y-3">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-7 w-32" />
            <Skeleton className="h-3 w-40" />
          </CardContent></Card>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Card><CardContent className="p-5 space-y-3"><Skeleton className="h-3 w-24" /><Skeleton className="h-7 w-20" /></CardContent></Card>
        <Card className="lg:col-span-2"><CardContent className="p-5"><Skeleton className="h-24 w-full" /></CardContent></Card>
      </div>
      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-3">
          <Card><CardContent className="p-5"><Skeleton className="h-64 w-full" /></CardContent></Card>
          <Card><CardContent className="p-5"><Skeleton className="h-48 w-full" /></CardContent></Card>
        </div>
        <div className="space-y-6 lg:col-span-2">
          <Card><CardContent className="p-5"><Skeleton className="h-64 w-full" /></CardContent></Card>
          <Card><CardContent className="p-5"><Skeleton className="h-48 w-full" /></CardContent></Card>
        </div>
      </div>
    </div>
  );
}

"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getPlatformRevenueStats } from "@/server/actions/super-admin/finance";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { formatCurrency } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { RefreshButton } from "../../_components/refresh-button";
import { cn } from "@/lib/utils";
import Link from "next/link";
import { format, parseISO, formatDistanceToNow } from "date-fns";
import { DollarSign, TrendingUp, Wallet, Banknote, ArrowUpRight, ArrowDownRight, ArrowRight, ShieldCheck } from "lucide-react";
import { 
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend
} from "recharts";

const PERIOD_OPTIONS = [
  { label: "7D",  days: 7 },
  { label: "30D", days: 30 },
  { label: "90D", days: 90 },
];

function KpiDeltaCard({
  title, current, formatted, delta, sub, icon: Icon, color, invertDelta,
}: {
  title: string; current: number; formatted: string; delta?: number; sub: string; icon: any; color: string; invertDelta?: boolean;
}) {
  const positive = invertDelta ? (delta ?? 0) < 0 : (delta ?? 0) > 0;
  const DeltaIcon = positive ? ArrowUpRight : ArrowDownRight;

  return (
    <Card className="overflow-hidden">
      <CardContent className="p-5">
        <div className="flex items-start justify-between">
          <div className="space-y-1 flex-1">
            <p className="text-xs font-medium text-zinc-500 uppercase tracking-wide">{title}</p>
            <p className="text-2xl font-bold text-zinc-900">{formatted}</p>
            <p className="text-[11px] text-zinc-400">{sub}</p>
          </div>
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${color}`}>
            <Icon className="w-5 h-5" />
          </div>
        </div>
        {delta !== undefined && delta !== 0 && (
          <div className={`mt-3 inline-flex items-center gap-1 text-xs font-semibold px-2 py-1 rounded-full ${positive ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>
            <DeltaIcon className="w-3 h-3" />
            {Math.abs(delta).toFixed(1)}% vs prev period
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function CustomTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-white border border-zinc-200 rounded-xl shadow-lg p-3 text-sm">
      <p className="font-medium text-zinc-700 mb-2">{format(parseISO(label), "MMM dd, yyyy")}</p>
      {payload.map((p: any, i: number) => (
        <div key={i} className="flex items-center justify-between gap-4 mt-1">
          <span className="flex items-center gap-1.5 text-zinc-500">
            <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ background: p.color }} />
            {p.name}
          </span>
          <span className="font-semibold text-zinc-900">{formatCurrency(p.value)}</span>
        </div>
      ))}
    </div>
  );
}

export function FinanceClient() {
  const [period, setPeriod] = useState(30);

  const { data, isLoading } = useQuery({
    queryKey: ["super-admin", "finance", "revenue", period],
    queryFn: () => getPlatformRevenueStats(period),
    staleTime: 2 * 60 * 1000,
    refetchInterval: 5 * 60 * 1000,
  });

  if (isLoading || !data) return <FinanceSkeleton />;

  const { kpis, chartData, tenantPerformance, recentLedger } = data;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <PageHeader 
          heading="Financial Command Center" 
          description="Track platform earnings, tenant payouts, and ledger settlements."
        />
        <div className="flex items-center gap-2">
          <div className="flex items-center border rounded-lg overflow-hidden">
            {PERIOD_OPTIONS.map(opt => (
              <button
                key={opt.days}
                onClick={() => setPeriod(opt.days)}
                className={cn(
                  "px-3 py-1.5 text-xs font-medium transition-colors",
                  period === opt.days ? "bg-zinc-900 text-white" : "text-zinc-500 hover:bg-zinc-50"
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <RefreshButton queryKey={["super-admin", "finance", "revenue", period]} />
        </div>
      </div>

      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiDeltaCard
          title="Gross Merchandise Value"
          current={kpis.currentGmv}
          formatted={formatCurrency(kpis.currentGmv)}
          delta={kpis.gmvDelta}
          sub={`vs ${formatCurrency(kpis.prevGmv)} prev period`}
          icon={TrendingUp}
          color="bg-indigo-100 text-indigo-600"
        />
        <KpiDeltaCard
          title="Platform Revenue (Cut)"
          current={kpis.currentPlatformRevenue}
          formatted={formatCurrency(kpis.currentPlatformRevenue)}
          delta={kpis.platformRevDelta}
          sub={`Commissions & Fees extracted`}
          icon={Banknote}
          color="bg-emerald-100 text-emerald-600"
        />
        <KpiDeltaCard
          title="Restaurant Net Earnings"
          current={kpis.currentRestaurantEarnings}
          formatted={formatCurrency(kpis.currentRestaurantEarnings)}
          delta={kpis.restaurantEarningsDelta}
          sub={`Total cleared for tenants`}
          icon={Wallet}
          color="bg-amber-100 text-amber-600"
        />
        <KpiDeltaCard
          title="Pending Settlements"
          current={kpis.totalPendingSettlements}
          formatted={formatCurrency(kpis.totalPendingSettlements)}
          sub="Total unpaid balance across tenants"
          icon={DollarSign}
          color="bg-rose-100 text-rose-600"
        />
      </div>

      {/* Main Chart */}
      <Card>
        <CardHeader>
          <CardTitle>Revenue Split Over Time</CardTitle>
          <CardDescription>Daily comparison of Platform Cut vs Restaurant Earnings</CardDescription>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={350}>
            <AreaChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="fillPlatform" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                </linearGradient>
                <linearGradient id="fillResto" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e4e4e7" />
              <XAxis 
                dataKey="date" 
                tickFormatter={(val) => format(parseISO(val), "MMM dd")}
                axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: "#71717a" }} dy={10}
              />
              <YAxis 
                tickFormatter={(val) => `${(val / 1000).toFixed(0)}k`} 
                axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: "#71717a" }} dx={-10}
              />
              <Tooltip content={<CustomTooltip />} />
              <Legend wrapperStyle={{ fontSize: 12, paddingTop: 10 }} />
              <Area type="monotone" dataKey="restaurant" name="Restaurant Earnings" stroke="#f59e0b" strokeWidth={2} fill="url(#fillResto)" stackId="1" />
              <Area type="monotone" dataKey="platform" name="Platform Revenue" stroke="#10b981" strokeWidth={3} fill="url(#fillPlatform)" stackId="1" />
            </AreaChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      {/* Data Tables */}
      <div className="grid gap-6 lg:grid-cols-3">
        
        {/* Tenant Performance */}
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <div>
              <CardTitle>Per-Tenant Financials</CardTitle>
              <CardDescription>Earnings split and outstanding balances for {period} days</CardDescription>
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link href="/super-admin/finance/settlements">Run Settlements <ArrowRight className="ml-2 w-4 h-4" /></Link>
            </Button>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-zinc-500 uppercase bg-zinc-50 border-b">
                  <tr>
                    <th className="px-4 py-3 font-medium">Tenant</th>
                    <th className="px-4 py-3 font-medium text-right">GMV</th>
                    <th className="px-4 py-3 font-medium text-right">Platform Cut</th>
                    <th className="px-4 py-3 font-medium text-right">Net Earnings</th>
                    <th className="px-4 py-3 font-medium text-right">Ledger Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {tenantPerformance.slice(0, 8).map(tenant => (
                    <tr key={tenant.name} className="hover:bg-zinc-50/50">
                      <td className="px-4 py-3 font-medium text-zinc-900">{tenant.name}</td>
                      <td className="px-4 py-3 text-right">{formatCurrency(tenant.gmv)}</td>
                      <td className="px-4 py-3 text-right font-medium text-emerald-600">{formatCurrency(tenant.platformCut)}</td>
                      <td className="px-4 py-3 text-right">{formatCurrency(tenant.net)}</td>
                      <td className={`px-4 py-3 text-right font-bold tabular-nums ${tenant.balance > 0 ? "text-rose-600" : tenant.balance < 0 ? "text-emerald-600" : "text-zinc-400"}`}>
                        {tenant.balance > 0 ? "Owed " : tenant.balance < 0 ? "Owes " : ""}
                        {formatCurrency(Math.abs(tenant.balance))}
                      </td>
                    </tr>
                  ))}
                  {tenantPerformance.length === 0 && (
                    <tr><td colSpan={5} className="px-4 py-8 text-center text-zinc-500">No financial data available for this period.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            {tenantPerformance.length > 8 && (
              <div className="px-4 py-3 border-t">
                <Button variant="ghost" size="sm" className="w-full text-xs" asChild>
                  <Link href="/super-admin/finance/settlements">View all balances</Link>
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Ledger Feed */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle>Recent Ledger Feed</CardTitle>
            <CardDescription>Latest financial transactions</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y">
              {recentLedger.map(event => (
                <div key={event.id} className="flex items-start justify-between px-4 py-3 hover:bg-zinc-50/50">
                  <div className="min-w-0 pr-4">
                    <p className="text-xs font-semibold text-zinc-800 truncate">
                      {event.restaurant?.name ?? "Platform"}
                    </p>
                    <p className="text-[10px] text-zinc-500 mt-0.5 break-words">
                      {event.description}
                    </p>
                    <p className="text-[10px] text-zinc-400 mt-1 flex items-center gap-1">
                      {event.createdAt ? formatDistanceToNow(new Date(event.createdAt), { addSuffix: true }) : ""}
                      {event.entryType && (
                        <span className="bg-zinc-100 text-zinc-600 px-1.5 py-0.5 rounded text-[8px] uppercase">
                          {event.entryType.replace("_", " ")}
                        </span>
                      )}
                    </p>
                  </div>
                  <div className={`text-xs font-bold tabular-nums shrink-0 mt-0.5 ${event.amount > 0 ? "text-emerald-600" : "text-red-600"}`}>
                    {event.amount > 0 ? "+" : ""}{formatCurrency(event.amount)}
                  </div>
                </div>
              ))}
              {recentLedger.length === 0 && (
                <div className="px-4 py-8 text-center text-zinc-400 text-sm">No ledger events.</div>
              )}
            </div>
          </CardContent>
        </Card>

      </div>
    </div>
  );
}

function FinanceSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center pb-4">
        <div className="space-y-2"><Skeleton className="h-8 w-64" /><Skeleton className="h-4 w-96" /></div>
        <Skeleton className="h-9 w-40" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map(i => <Card key={i}><CardContent className="p-5"><Skeleton className="h-24 w-full" /></CardContent></Card>)}
      </div>
      <Card><CardContent className="p-5"><Skeleton className="h-[350px] w-full" /></CardContent></Card>
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2"><CardContent className="p-5"><Skeleton className="h-[400px] w-full" /></CardContent></Card>
        <Card><CardContent className="p-5"><Skeleton className="h-[400px] w-full" /></CardContent></Card>
      </div>
    </div>
  );
}

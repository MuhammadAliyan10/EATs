"use client";

import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { getMatrixAnalytics } from "@/server/actions/super-admin/matrix";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { RefreshButton } from "../../_components/refresh-button";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/utils";
import {
  AreaChart, Area, BarChart, Bar, LineChart, Line,
  ComposedChart, PieChart, Pie, Cell, RadarChart, Radar,
  PolarGrid, PolarAngleAxis, PolarRadiusAxis,
  ScatterChart, Scatter, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer,
} from "recharts";
import {
  TrendingUp, TrendingDown, ShoppingBag, Banknote, Percent, Star,
  ArrowUpRight, ArrowDownRight, Store, Users,
} from "lucide-react";
import { cn } from "@/lib/utils";

// ─── Color Palettes ───────────────────────────────────────────────────────────

const CHART_COLORS = {
  indigo:  "#6366f1",
  emerald: "#10b981",
  amber:   "#f59e0b",
  rose:    "#f43f5e",
  violet:  "#8b5cf6",
  cyan:    "#06b6d4",
  orange:  "#f97316",
  teal:    "#14b8a6",
};

const PIE_COLORS   = [CHART_COLORS.indigo, CHART_COLORS.emerald, CHART_COLORS.amber, CHART_COLORS.rose, CHART_COLORS.violet];
const STATUS_COLORS: Record<string, string> = {
  delivered:  CHART_COLORS.emerald,
  pending:    CHART_COLORS.amber,
  preparing:  CHART_COLORS.indigo,
  ready:      CHART_COLORS.violet,
  cancelled:  CHART_COLORS.rose,
  rejected:   "#ef4444",
};

const PERIOD_OPTIONS = [
  { label: "30D",  days: 30 },
  { label: "60D",  days: 60 },
  { label: "90D",  days: 90 },
  { label: "180D", days: 180 },
];

// ─── KPI Delta Card ───────────────────────────────────────────────────────────

function KpiDeltaCard({
  title, current, formatted, delta, sub, icon: Icon, color, invertDelta,
}: {
  title: string;
  current: number;
  formatted: string;
  delta: number;
  sub: string;
  icon: any;
  color: string;
  invertDelta?: boolean;
}) {
  const positive = invertDelta ? delta < 0 : delta > 0;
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
        {delta !== 0 && (
          <div className={`mt-3 inline-flex items-center gap-1 text-xs font-semibold px-2 py-1 rounded-full ${positive ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>
            <DeltaIcon className="w-3 h-3" />
            {Math.abs(delta).toFixed(1)}% vs prev period
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ─── Custom Tooltip ───────────────────────────────────────────────────────────

function CustomTooltip({ active, payload, label, formatter }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-white border border-zinc-200 rounded-xl shadow-lg p-3 text-sm">
      <p className="font-medium text-zinc-700 mb-2">{label}</p>
      {payload.map((p: any, i: number) => (
        <div key={i} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-zinc-500">
            <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ background: p.color }} />
            {p.name}
          </span>
          <span className="font-semibold text-zinc-900">
            {formatter ? formatter(p.value, p.name) : p.value.toLocaleString()}
          </span>
        </div>
      ))}
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export function MatrixClient() {
  const [period, setPeriod] = useState(90);

  const { data, isLoading } = useQuery({
    queryKey: ["super-admin", "matrix", period],
    queryFn: () => getMatrixAnalytics(period),
    staleTime: 5 * 60 * 1000,
  });

  if (isLoading || !data) return <MatrixSkeleton />;

  const { kpis, monthlyRevenue, dailyData, tenantGrowth, orderTypeData, statusBreakdown, topTenants, cumulativeRevenue, orderEconomics, platformHealth } = data;

  const gmvFormatter = (v: number) => formatCurrency(v);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <PageHeader
          heading="Analytics"
          description="Platform growth, revenue trends, and tenant performance across all dimensions."
        />
        <div className="flex items-center gap-2">
          <div className="flex items-center border rounded-lg overflow-hidden">
            {PERIOD_OPTIONS.map(opt => (
              <button
                key={opt.days}
                onClick={() => setPeriod(opt.days)}
                className={cn(
                  "px-3 py-1.5 text-xs font-medium transition-colors",
                  period === opt.days
                    ? "bg-zinc-900 text-white"
                    : "text-zinc-500 hover:bg-zinc-50"
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <RefreshButton queryKey={["super-admin", "matrix", period]} />
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiDeltaCard
          title="GMV"
          current={kpis.currentGmv}
          formatted={formatCurrency(kpis.currentGmv)}
          delta={kpis.gmvDelta}
          sub={`vs ${formatCurrency(kpis.prevGmv)} prev period`}
          icon={TrendingUp}
          color="bg-indigo-100 text-indigo-600"
        />
        <KpiDeltaCard
          title="Orders"
          current={kpis.currentOrders}
          formatted={kpis.currentOrders.toLocaleString()}
          delta={kpis.ordersDelta}
          sub={`vs ${kpis.prevOrders.toLocaleString()} prev period`}
          icon={ShoppingBag}
          color="bg-violet-100 text-violet-600"
        />
        <KpiDeltaCard
          title="Avg Order Value"
          current={kpis.currentAov}
          formatted={formatCurrency(kpis.currentAov)}
          delta={kpis.aovDelta}
          sub={`vs ${formatCurrency(kpis.prevAov)} prev period`}
          icon={Banknote}
          color="bg-amber-100 text-amber-600"
        />
        <KpiDeltaCard
          title="Fulfillment Rate"
          current={kpis.currentRate}
          formatted={`${kpis.currentRate.toFixed(1)}%`}
          delta={kpis.rateDelta}
          sub={`vs ${kpis.prevRate.toFixed(1)}% prev period`}
          icon={Percent}
          color="bg-emerald-100 text-emerald-600"
        />
      </div>

      {/* Daily GMV + Orders */}
      <Card>
        <CardHeader>
          <CardTitle>Daily GMV & Order Volume</CardTitle>
          <CardDescription>Last 30 days — bars = GMV, line = order count</CardDescription>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={280}>
            <ComposedChart data={dailyData} barCategoryGap="25%">
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f0f0" />
              <XAxis dataKey="date" tick={{ fontSize: 10, fill: "#a1a1aa" }} tickLine={false} axisLine={false} interval={4} />
              <YAxis yAxisId="gmv" tick={{ fontSize: 10, fill: "#a1a1aa" }} tickLine={false} axisLine={false} tickFormatter={v => `${(v/1000).toFixed(0)}k`} width={36} />
              <YAxis yAxisId="orders" orientation="right" tick={{ fontSize: 10, fill: "#a1a1aa" }} tickLine={false} axisLine={false} width={28} />
              <Tooltip content={<CustomTooltip formatter={(v: number, n: string) => n === "gmv" ? formatCurrency(v) : v} />} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar yAxisId="gmv" dataKey="gmv" name="GMV" fill={CHART_COLORS.indigo} radius={[3,3,0,0]} maxBarSize={16} />
              <Line yAxisId="orders" type="monotone" dataKey="orders" name="Orders" stroke={CHART_COLORS.emerald} strokeWidth={2} dot={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      {/* Monthly GMV + Revenue + AOV */}
      <Card>
        <CardHeader>
          <CardTitle>Monthly Performance (12 Months)</CardTitle>
          <CardDescription>GMV vs Platform Revenue vs Average Order Value</CardDescription>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={300}>
            <ComposedChart data={monthlyRevenue} barCategoryGap="30%">
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f0f0" />
              <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#a1a1aa" }} tickLine={false} axisLine={false} />
              <YAxis yAxisId="gmv" tick={{ fontSize: 11, fill: "#a1a1aa" }} tickLine={false} axisLine={false} tickFormatter={v => `${(v/1000).toFixed(0)}k`} width={40} />
              <YAxis yAxisId="aov" orientation="right" tick={{ fontSize: 11, fill: "#a1a1aa" }} tickLine={false} axisLine={false} tickFormatter={v => `${(v/1000).toFixed(1)}k`} width={44} />
              <Tooltip content={<CustomTooltip formatter={(v: number) => formatCurrency(v)} />} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar yAxisId="gmv" dataKey="gmv" name="GMV" fill={CHART_COLORS.indigo} radius={[4,4,0,0]} maxBarSize={32} />
              <Bar yAxisId="gmv" dataKey="revenue" name="Platform Revenue" fill={CHART_COLORS.emerald} radius={[4,4,0,0]} maxBarSize={32} />
              <Line yAxisId="aov" type="monotone" dataKey="aov" name="Avg Order Value" stroke={CHART_COLORS.amber} strokeWidth={2.5} dot={{ r: 3, fill: CHART_COLORS.amber }} />
            </ComposedChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      {/* Cumulative + Tenant Growth */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Cumulative Scale</CardTitle>
            <CardDescription>Total GMV vs Platform Revenue growth over 12 months</CardDescription>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={260}>
              <AreaChart data={cumulativeRevenue}>
                <defs>
                  <linearGradient id="gGmv" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%"   stopColor={CHART_COLORS.indigo}  stopOpacity={0.3} />
                    <stop offset="95%"  stopColor={CHART_COLORS.indigo}  stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="gRev" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%"   stopColor={CHART_COLORS.emerald} stopOpacity={0.3} />
                    <stop offset="95%"  stopColor={CHART_COLORS.emerald} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f0f0" />
                <XAxis dataKey="month" tick={{ fontSize: 10, fill: "#a1a1aa" }} tickLine={false} axisLine={false} />
                <YAxis tick={{ fontSize: 10, fill: "#a1a1aa" }} tickLine={false} axisLine={false} tickFormatter={v => `${(v/1000).toFixed(0)}k`} width={40} />
                <Tooltip content={<CustomTooltip formatter={(v: number) => formatCurrency(v)} />} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Area type="monotone" dataKey="cumulativeGmv" name="Cumulative GMV" stroke={CHART_COLORS.indigo} fill="url(#gGmv)" strokeWidth={2} />
                <Area type="monotone" dataKey="cumulativeRevenue" name="Cumulative Revenue" stroke={CHART_COLORS.emerald} fill="url(#gRev)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Tenant Growth</CardTitle>
            <CardDescription>New onboardings (bars) vs cumulative total (line)</CardDescription>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={260}>
              <ComposedChart data={tenantGrowth}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f0f0" />
                <XAxis dataKey="month" tick={{ fontSize: 10, fill: "#a1a1aa" }} tickLine={false} axisLine={false} />
                <YAxis yAxisId="new" tick={{ fontSize: 10, fill: "#a1a1aa" }} tickLine={false} axisLine={false} width={28} />
                <YAxis yAxisId="cum" orientation="right" tick={{ fontSize: 10, fill: "#a1a1aa" }} tickLine={false} axisLine={false} width={28} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar yAxisId="new" dataKey="onboarded" name="New" fill={CHART_COLORS.violet} radius={[4,4,0,0]} maxBarSize={28} />
                <Line yAxisId="cum" type="monotone" dataKey="cumulative" name="Total" stroke={CHART_COLORS.amber} strokeWidth={2.5} dot={{ r: 3, fill: CHART_COLORS.amber }} />
              </ComposedChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Order Breakdown + Platform Health */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Order Type Pie */}
        <Card>
          <CardHeader>
            <CardTitle>Order Types</CardTitle>
            <CardDescription>All-time traffic source split</CardDescription>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={240}>
              <PieChart>
                <Pie data={orderTypeData} cx="50%" cy="50%" innerRadius={55} outerRadius={90} dataKey="value" paddingAngle={3} label={({ name, percent }) => `${name} ${((percent ?? 0) * 100).toFixed(0)}%`} labelLine={false}>
                  {orderTypeData.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                </Pie>
                <Tooltip formatter={(v: any) => [v.toLocaleString(), "Orders"]} />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Status Breakdown Bar */}
        <Card>
          <CardHeader>
            <CardTitle>Order Status</CardTitle>
            <CardDescription>Current period breakdown</CardDescription>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={statusBreakdown} layout="vertical" barCategoryGap="20%">
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f0f0f0" />
                <XAxis type="number" tick={{ fontSize: 10, fill: "#a1a1aa" }} tickLine={false} axisLine={false} />
                <YAxis type="category" dataKey="status" tick={{ fontSize: 11, fill: "#71717a" }} tickLine={false} axisLine={false} width={68} />
                <Tooltip />
                <Bar dataKey="count" name="Orders" radius={[0,4,4,0]} maxBarSize={20}>
                  {statusBreakdown.map((entry, i) => (
                    <Cell key={i} fill={STATUS_COLORS[entry.status] ?? CHART_COLORS.indigo} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Platform Health Radar */}
        <Card>
          <CardHeader>
            <CardTitle>Health Index</CardTitle>
            <CardDescription>5 core platform vitals (0–100)</CardDescription>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={240}>
              <RadarChart data={platformHealth} cx="50%" cy="50%" outerRadius={80}>
                <PolarGrid stroke="#e4e4e7" />
                <PolarAngleAxis dataKey="metric" tick={{ fontSize: 10, fill: "#71717a" }} />
                <PolarRadiusAxis angle={30} domain={[0, 100]} tick={false} axisLine={false} />
                <Radar name="Score" dataKey="value" stroke={CHART_COLORS.indigo} fill={CHART_COLORS.indigo} fillOpacity={0.25} strokeWidth={2} />
                <Tooltip formatter={(v: any) => [`${v}/100`, "Score"]} />
              </RadarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Top Tenant Leaderboard */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Star className="w-5 h-5 text-amber-500" />
            Tenant Leaderboard
          </CardTitle>
          <CardDescription>Top 8 restaurants by gross merchandise value — all time</CardDescription>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={topTenants} layout="vertical" barCategoryGap="25%">
              <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f0f0f0" />
              <XAxis type="number" tick={{ fontSize: 10, fill: "#a1a1aa" }} tickLine={false} axisLine={false} tickFormatter={v => `${(v/1000).toFixed(0)}k`} />
              <YAxis type="category" dataKey="name" tick={{ fontSize: 11, fill: "#3f3f46", fontWeight: 500 }} tickLine={false} axisLine={false} width={120} />
              <Tooltip content={<CustomTooltip formatter={(v: number) => formatCurrency(v)} />} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="gmv" name="GMV" radius={[0,4,4,0]} maxBarSize={22}>
                {topTenants.map((_, i) => (
                  <Cell key={i} fill={`hsl(${240 - i * 20}, 70%, ${55 + i * 3}%)`} />
                ))}
              </Bar>
              <Bar dataKey="orderCount" name="Orders" fill={CHART_COLORS.amber} radius={[0,4,4,0]} maxBarSize={22} />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      {/* Delivery Economics Scatter */}
      <Card>
        <CardHeader>
          <CardTitle>Delivery Economics</CardTitle>
          <CardDescription>Distance (km) vs Delivery Fee — bubble size = order value</CardDescription>
        </CardHeader>
        <CardContent>
          {orderEconomics.length === 0 ? (
            <div className="flex items-center justify-center h-48 text-zinc-400 text-sm">No delivery data yet.</div>
          ) : (
            <ResponsiveContainer width="100%" height={260}>
              <ScatterChart>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis dataKey="distance" name="Distance (km)" type="number" tick={{ fontSize: 10, fill: "#a1a1aa" }} tickLine={false} axisLine={false} unit="km" />
                <YAxis dataKey="fee" name="Delivery Fee" type="number" tick={{ fontSize: 10, fill: "#a1a1aa" }} tickLine={false} axisLine={false} tickFormatter={v => `Rs ${v}`} width={55} />
                <Tooltip cursor={{ strokeDasharray: "3 3" }} content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const d = payload[0]?.payload;
                  return (
                    <div className="bg-white border border-zinc-200 rounded-xl shadow-lg p-3 text-xs">
                      <p className="font-semibold mb-1">Order Detail</p>
                      <p>Distance: {d.distance?.toFixed(1)} km</p>
                      <p>Delivery Fee: {formatCurrency(d.fee)}</p>
                      <p>Order Value: {formatCurrency(d.value)}</p>
                    </div>
                  );
                }} />
                <Scatter data={orderEconomics} fill={CHART_COLORS.violet} fillOpacity={0.6} />
              </ScatterChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// ─── Skeleton ─────────────────────────────────────────────────────────────────

function MatrixSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div className="space-y-2"><Skeleton className="h-8 w-48" /><Skeleton className="h-4 w-72" /></div>
        <Skeleton className="h-9 w-40" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1,2,3,4].map(i => <Card key={i}><CardContent className="p-5"><Skeleton className="h-24 w-full" /></CardContent></Card>)}
      </div>
      {[280, 300, 260, 260].map((h, i) => (
        <Card key={i}><CardContent className="p-5"><Skeleton className={`h-[${h}px] w-full`} /></CardContent></Card>
      ))}
    </div>
  );
}

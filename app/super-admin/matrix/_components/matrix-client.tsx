"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getMatrixAnalytics, getMatrixTabAnalytics } from "@/server/actions/super-admin/matrix";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { RefreshButton } from "../../_components/refresh-button";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/utils";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowDownRight, ArrowUpRight, Banknote, Building2, MapPin, ShoppingBag, Store } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import Link from "next/link";

const RANGE_OPTIONS = [7, 30, 90, 365] as const;
type Range = typeof RANGE_OPTIONS[number];
type Tab = "overview" | "restaurants" | "cities" | "orders" | "revenue";
const TAB_NAMES: { value: Tab; label: string }[] = [
  { value: "overview", label: "Overview" }, { value: "restaurants", label: "Restaurants" },
  { value: "cities", label: "Cities" }, { value: "orders", label: "Orders" }, { value: "revenue", label: "Revenue" },
];
const DETAIL_TAB_NAMES: { value: Exclude<Tab, "overview">; label: string }[] = [
  { value: "restaurants", label: "Restaurants" }, { value: "cities", label: "Cities" },
  { value: "orders", label: "Orders" }, { value: "revenue", label: "Revenue" },
];
const COLORS = ["#f97316", "#10b981", "#3b82f6", "#8b5cf6", "#eab308", "#ec4899", "#14b8a6", "#64748b"];
const STALE_TIME = 3 * 60 * 1000;

function isTab(value: string): value is Tab { return TAB_NAMES.some((tab) => tab.value === value); }
function queryInput(days: Range, city: string) { return { days, ...(city !== "all" ? { city } : {}) }; }
function updateUrl(days: Range, city: string, tab: Tab) {
  const params = new URLSearchParams(window.location.search);
  params.set("range", String(days));
  if (city === "all") params.delete("city"); else params.set("city", city);
  if (tab === "overview") params.delete("tab"); else params.set("tab", tab);
  window.history.replaceState(null, "", `${window.location.pathname}${params.size ? `?${params.toString()}` : ""}`);
}

function Kpi({ title, value, comparison, hint, icon: Icon, tone, className }: { title: string; value: string; comparison?: number | null; hint: string; icon: typeof Store; tone: string; className?: string }) {
  const flat = comparison === null || comparison === undefined || Math.abs(comparison) < 0.05;
  const DeltaIcon = comparison !== null && comparison !== undefined && comparison < 0 ? ArrowDownRight : ArrowUpRight;
  return <Card className={cn("border-border/70 shadow-sm", className)}><CardContent className="p-4 sm:p-5">
    <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="text-sm font-medium text-muted-foreground">{title}</p><p className="mt-2 truncate text-2xl font-semibold tracking-tight tabular-nums">{value}</p></div><span className={cn("rounded-lg p-2.5", tone)}><Icon className="size-5" /></span></div>
    <div className="mt-3 flex min-h-5 items-center gap-1.5 text-xs text-muted-foreground">{comparison === undefined ? null : comparison === null ? <span className="font-medium text-blue-700">New this period</span> : flat ? <span>About the same</span> : <span className={cn("inline-flex items-center gap-0.5 font-semibold", comparison > 0 ? "text-emerald-700" : "text-rose-700")}><DeltaIcon className="size-3.5" />{Math.abs(comparison).toFixed(1)}%</span>}<span>{hint}</span></div>
  </CardContent></Card>;
}

function ChartEmpty({ message }: { message: string }) { return <div className="flex min-h-60 items-center justify-center rounded-lg border border-dashed bg-muted/20 px-6 text-center text-sm text-muted-foreground">{message}</div>; }
function ChartSkeleton({ height = 280 }: { height?: number }) { return <Skeleton className="w-full rounded-lg" style={{ height }} />; }
function ChartTooltip({ active, payload, label }: { active?: boolean; payload?: { name?: string; value?: number; color?: string }[]; label?: string }) {
  if (!active || !payload?.length) return null;
  return <div className="rounded-lg border bg-popover px-3 py-2 text-sm shadow-md"><p className="mb-1 font-medium">{label}</p>{payload.map((item) => <p key={item.name} className="flex items-center justify-between gap-5 text-muted-foreground"><span style={{ color: item.color }}>{item.name}</span><span className="font-semibold text-foreground">{typeof item.value === "number" && item.name?.toLowerCase().includes("revenue") || item.name?.toLowerCase().includes("gmv") ? formatCurrency(Number(item.value)) : Number(item.value ?? 0).toLocaleString()}</span></p>)}</div>;
}

export function MatrixClient({ initialRange, initialCity, initialTab }: { initialRange: Range; initialCity: string; initialTab: Tab }) {
  const [range, setRange] = useState<Range>(initialRange);
  const [city, setCity] = useState(initialCity);
  const [tab, setTab] = useState<Tab>(initialTab);
  const input = useMemo(() => queryInput(range, city), [range, city]);
  const summaryKey = ["super-admin", "platform-analytics", "overview", range, city] as const;
  const summary = useQuery({ queryKey: summaryKey, queryFn: () => getMatrixAnalytics(input), staleTime: STALE_TIME, refetchOnWindowFocus: false });
  const tabQuery = useQuery({ queryKey: ["super-admin", "platform-analytics", tab, range, city], queryFn: () => {
    if (tab === "overview") throw new Error("Overview has no secondary analytics query");
    return getMatrixTabAnalytics(tab, input);
  }, enabled: tab !== "overview", staleTime: STALE_TIME, refetchOnWindowFocus: false });
  const onRange = (next: Range) => { setRange(next); updateUrl(next, city, tab); };
  const onCity = (next: string) => { setCity(next); updateUrl(range, next, tab); };
  const onTab = (next: string) => { if (!isTab(next)) return; setTab(next); updateUrl(range, city, next); };
  const selectedDays = range === 365 ? "12 months" : `${range} days`;

  if (summary.isError) return <Card><CardContent className="flex flex-col items-center gap-3 p-10 text-center"><p className="font-semibold">Platform analytics could not be loaded.</p><p className="text-sm text-muted-foreground">Try again. If this continues, check the analytics query logs.</p><Button onClick={() => void summary.refetch()}>Try again</Button></CardContent></Card>;
  if (summary.isLoading || !summary.data) return <MatrixSkeleton />;
  const data = summary.data;
  const activeTabData = tabQuery.data;
  const cityOptions = ["all", ...data.filters.cities];

  return <div className="space-y-6 pb-8">
    <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
      <PageHeader heading="Platform Analytics" description="Performance, growth, and operational trends across Eats." />
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex max-w-full overflow-x-auto rounded-lg border bg-card p-1" aria-label="Reporting period">
          {RANGE_OPTIONS.map((days) => <Button key={days} type="button" variant={range === days ? "default" : "ghost"} size="sm" className="shrink-0" onClick={() => onRange(days)} aria-pressed={range === days}>{days === 365 ? "12 months" : `${days} days`}</Button>)}
        </div>
        <Select value={city} onValueChange={onCity}>
          <SelectTrigger id="matrix-city" className="h-9 w-[180px] rounded-md bg-background px-3">
            <SelectValue placeholder="Select a city" />
          </SelectTrigger>
          <SelectContent>
            {cityOptions.map((item) => (
              <SelectItem key={item} value={item}>
                {item === "all" ? "All cities" : item.replaceAll("-", " ").replace(/\b\w/g, (letter) => letter.toUpperCase())}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <RefreshButton queryKey={["super-admin", "platform-analytics"]} />
      </div>
    </div>

    <section aria-label="Strategic platform metrics" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
      <Kpi title="Platform revenue" value={formatCurrency(data.kpis.platformRevenue)} comparison={data.kpis.platformRevenueChange} hint="ledger income · vs prior period" icon={Banknote} tone="bg-emerald-100 text-emerald-700" />
      <Kpi title="Eligible orders" value={data.kpis.orders.toLocaleString()} comparison={data.kpis.ordersChange} hint={`vs previous ${selectedDays}`} icon={ShoppingBag} tone="bg-orange-100 text-orange-700" />
      <Kpi title="Average order value" value={formatCurrency(data.kpis.averageOrderValue)} comparison={data.kpis.averageOrderValueChange} hint="eligible GMV ÷ eligible orders" icon={Banknote} tone="bg-violet-100 text-violet-700" />
      <Kpi title="Active restaurants" value={data.kpis.activeRestaurants.toLocaleString()} hint="current active snapshot" icon={Store} tone="bg-blue-100 text-blue-700" />
      <Kpi title="Active cities" value={data.kpis.activeCities.toLocaleString()} hint="cities with active restaurants" icon={MapPin} tone="bg-amber-100 text-amber-700" />
    </section>
    <p className="-mt-4 text-xs text-muted-foreground">Eligible orders exclude cancelled and rejected orders. Platform revenue is tenant-ledger debits, shown as positive income. Active restaurant and city counts are current snapshots.</p>

    <Tabs value={tab} onValueChange={onTab} className="space-y-5">
      <div className="overflow-x-auto"><TabsList className="min-w-max sm:min-w-0">{TAB_NAMES.map((item) => <TabsTrigger key={item.value} value={item.value} className="px-3">{item.label}</TabsTrigger>)}</TabsList></div>
      <TabsContent value="overview" className="space-y-5">
        <Card><CardHeader><CardTitle>Orders and platform revenue</CardTitle><CardDescription>Order counts and ledger revenue by {range <= 30 ? "day" : range === 90 ? "week" : "month"} for the last {selectedDays}. Restaurant GMV is intentionally not labelled as Eats revenue.</CardDescription></CardHeader><CardContent>
          {!data.trend.some((point) => point.orders > 0 || point.platformRevenue > 0 || point.restaurantsAdded > 0) ? <ChartEmpty message="No orders, ledger revenue, or restaurant signups were recorded in this period." /> : <ResponsiveContainer width="100%" height={320}><ComposedChart data={data.trend} margin={{ top: 12, right: 12, left: 4, bottom: 4 }}><CartesianGrid vertical={false} strokeDasharray="3 5" stroke="var(--border)"/><XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} minTickGap={25}/><YAxis yAxisId="orders" allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} width={42}/><YAxis yAxisId="money" orientation="right" tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} tickFormatter={(value: number) => value >= 1000 ? `${Math.round(value / 1000)}k` : String(value)} width={45}/><Tooltip content={<ChartTooltip/>}/><Legend/><Bar yAxisId="orders" dataKey="orders" name="Orders" fill="#f97316" radius={[4,4,0,0]} maxBarSize={28}/><Bar yAxisId="orders" dataKey="restaurantsAdded" name="Restaurants added" fill="#3b82f6" radius={[4,4,0,0]} maxBarSize={18}/><Area yAxisId="money" type="monotone" dataKey="platformRevenue" name="Platform revenue (Rs.)" stroke="#10b981" fill="#10b981" fillOpacity={0.12} strokeWidth={2.5} connectNulls/></ComposedChart></ResponsiveContainer>}
        </CardContent></Card>
        <div className="grid gap-5 lg:grid-cols-2">
          <Card><CardHeader><CardTitle>Period comparison</CardTitle><CardDescription>Like-for-like rolling windows: current {selectedDays} versus the immediately preceding {selectedDays}.</CardDescription></CardHeader><CardContent className="space-y-4">
            <ComparisonRow label="Eligible orders" current={data.kpis.orders} previous={data.kpis.previousOrders} format={(value) => value.toLocaleString()}/>
            <ComparisonRow label="Platform revenue" current={data.kpis.platformRevenue} previous={data.kpis.previousRevenue} format={formatCurrency}/>
            <ComparisonRow label="Average order value" current={data.kpis.averageOrderValue} previous={data.kpis.previousAov} format={formatCurrency}/>
            <p className="text-xs text-muted-foreground">Active restaurant comparison is omitted because activation history is not stored.</p>
          </CardContent></Card>
          <Card><CardHeader><CardTitle>How to read these numbers</CardTitle><CardDescription>Definitions used across this dashboard.</CardDescription></CardHeader><CardContent className="space-y-3 text-sm text-muted-foreground"><p><strong className="text-foreground">Platform revenue</strong> is the positive value of negative entries in the tenant billing ledger, following the Super Admin finance ledger convention.</p><p><strong className="text-foreground">GMV and average order value</strong> use order totals for orders not cancelled or rejected. AOV is rounded to the nearest whole rupee.</p><p><strong className="text-foreground">Growth</strong> compares equal rolling windows. When the previous window is zero and current is nonzero, it shows “New this period.”</p><p><strong className="text-foreground">Restaurant activation</strong> is shown as a current snapshot because the database has no activation history.</p></CardContent></Card>
        </div>
      </TabsContent>

      {DETAIL_TAB_NAMES.map((item) => <TabsContent key={item.value} value={item.value} className="space-y-5">
        {tabQuery.isError ? <Card><CardContent className="flex flex-col items-center gap-3 p-10 text-center"><p className="font-semibold">{item.label} analytics could not be loaded.</p><Button onClick={() => void tabQuery.refetch()}>Try again</Button></CardContent></Card>
          : tabQuery.isLoading || !activeTabData ? <TabSkeleton tab={item.value}/> : <TabPanel tab={item.value} data={activeTabData} days={range} city={city}/>}
      </TabsContent>)}
    </Tabs>
    <p className="flex items-center gap-2 text-xs text-muted-foreground"><Store className="size-3.5"/> Historical analytics are cached in this session for 3 minutes{summary.isFetching || tabQuery.isFetching ? " · Updating now" : ""}</p>
  </div>;
}

function ComparisonRow({ label, current, previous, format }: { label: string; current: number; previous: number; format: (value: number) => string }) {
  const delta = previous > 0 ? ((current - previous) / previous) * 100 : null;
  return <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3 last:border-0 last:pb-0"><span className="text-sm font-medium">{label}</span><div className="flex items-center gap-3 text-sm"><span className="font-semibold tabular-nums">{format(current)}</span><span className="text-muted-foreground">vs {format(previous)}</span><span className={cn("min-w-16 text-right text-xs font-medium", delta === null ? "text-blue-700" : delta > 0 ? "text-emerald-700" : delta < 0 ? "text-rose-700" : "text-muted-foreground")}>{delta === null ? current > 0 ? "New" : "—" : `${delta > 0 ? "+" : ""}${delta.toFixed(1)}%`}</span></div></div>;
}

function TabPanel({ tab, data, days, city }: { tab: Exclude<Tab, "overview">; data: Awaited<ReturnType<typeof getMatrixTabAnalytics>>; days: Range; city: string }) {
  const [restaurantRanking, setRestaurantRanking] = useState<"orders" | "platformRevenue">("orders");
  if (tab === "restaurants" && data.tab === "restaurants") return <>
    <div className="grid gap-5 xl:grid-cols-[1.1fr_0.9fr]">
      <Card><CardHeader><div className="flex flex-wrap items-start justify-between gap-3"><div><CardTitle>Restaurant leaders</CardTitle><CardDescription>Top 10 ordering-enabled restaurants · {days === 365 ? "12 months" : `${days} days`}.</CardDescription></div><div className="flex rounded-md border p-0.5"><Button size="sm" variant={restaurantRanking === "orders" ? "secondary" : "ghost"} onClick={() => setRestaurantRanking("orders")}>Orders</Button><Button size="sm" variant={restaurantRanking === "platformRevenue" ? "secondary" : "ghost"} onClick={() => setRestaurantRanking("platformRevenue")}>Revenue</Button></div></div></CardHeader><CardContent>
        {data.rows.filter((row) => row.orderingEnabled).length === 0 ? <ChartEmpty message="No ordering-enabled restaurants have eligible orders in this period."/> : <ResponsiveContainer width="100%" height={Math.max(280, data.rows.length * 40)}><BarChart data={[...data.rows.filter((row) => row.orderingEnabled)].sort((a, b) => restaurantRanking === "orders" ? b.orderCount - a.orderCount : b.platformRevenue - a.platformRevenue).slice(0, 10)} layout="vertical" margin={{ left: 5, right: 20 }}><CartesianGrid horizontal={false} stroke="var(--border)"/><XAxis type="number" tickFormatter={(value: number) => restaurantRanking === "orders" ? String(value) : value >= 1000 ? `${Math.round(value/1000)}k` : String(value)} allowDecimals={false} tickLine={false} axisLine={false}/><YAxis type="category" dataKey="name" width={105} tickLine={false} axisLine={false} tick={{ fontSize: 11 }}/><Tooltip content={<ChartTooltip/>}/><Bar dataKey={restaurantRanking === "orders" ? "orderCount" : "platformRevenue"} name={restaurantRanking === "orders" ? "Orders" : "Platform revenue (Rs.)"} fill={restaurantRanking === "orders" ? "#3b82f6" : "#10b981"} radius={[0,5,5,0]} maxBarSize={24}/></BarChart></ResponsiveContainer>}
      </CardContent></Card>
      <Card><CardHeader><CardTitle>Restaurant performance</CardTitle><CardDescription>Orders, gross order value, and ledger platform revenue. Sales and platform earnings are separate measures.</CardDescription></CardHeader><CardContent>
        {data.rows.length === 0 ? <ChartEmpty message="No restaurants match this city filter."/> : <div className="space-y-3">{data.rows.slice(0, 8).map((row, index) => <div key={row.id} className="flex items-center gap-3 border-b pb-3 last:border-0"><span className="w-6 text-xs text-muted-foreground">{index + 1}</span><div className="min-w-0 flex-1"><Link href="/super-admin/restaurants" className="truncate text-sm font-medium hover:text-primary">{row.name}</Link><p className="truncate text-xs text-muted-foreground">{row.city.replaceAll("-", " ")} · {row.orderingEnabled ? "Ordering enabled" : "Profile only"}{!row.active ? " · Inactive" : ""}</p></div><div className="text-right"><p className="text-sm font-semibold tabular-nums">{row.orderCount} orders</p><p className="text-xs text-muted-foreground">Platform: {formatCurrency(row.platformRevenue)}</p></div></div>)}</div>}
        {data.profileOnlyCount > 0 && <p className="mt-3 rounded-md bg-muted/60 p-3 text-xs text-muted-foreground">{data.profileOnlyCount} profile-only restaurant{data.profileOnlyCount === 1 ? "" : "s"} in this result are not ranked as underperforming.</p>}
      </CardContent></Card>
    </div>
    <Card><CardHeader><CardTitle>Gross order value by restaurant</CardTitle><CardDescription>Eligible restaurant order totals for the selected period. This is GMV, not Eats revenue.</CardDescription></CardHeader><CardContent>{data.rows.length ? <ResponsiveContainer width="100%" height={280}><BarChart data={data.rows.slice(0, 10)} margin={{ left: 0, right: 12, bottom: 35 }}><CartesianGrid vertical={false} stroke="var(--border)"/><XAxis dataKey="name" tickLine={false} axisLine={false} interval={0} angle={-25} textAnchor="end" height={65} tick={{ fontSize: 10 }}/><YAxis tickFormatter={(value: number) => value >= 1000 ? `${Math.round(value/1000)}k` : String(value)} tickLine={false} axisLine={false}/><Tooltip formatter={(value) => [formatCurrency(Number(value)), "Gross order value"]}/><Bar dataKey="gmv" name="Gross order value" fill="#8b5cf6" radius={[5,5,0,0]} maxBarSize={36}/></BarChart></ResponsiveContainer> : <ChartEmpty message="No restaurant order values to display."/>}</CardContent></Card>
  </>;

  if (tab === "cities" && data.tab === "cities") return <div className="grid gap-5 xl:grid-cols-[1.1fr_0.9fr]"><Card><CardHeader><CardTitle>City performance</CardTitle><CardDescription>Top 10 cities by eligible order volume during this period.</CardDescription></CardHeader><CardContent>{data.rows.length ? <ResponsiveContainer width="100%" height={Math.max(280, data.rows.length * 42)}><BarChart data={data.rows} layout="vertical" margin={{ left: 5, right: 20 }}><CartesianGrid horizontal={false} stroke="var(--border)"/><XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false}/><YAxis type="category" dataKey="city" width={110} tickLine={false} axisLine={false} tick={{ fontSize: 11 }}/><Tooltip content={<ChartTooltip/>}/><Bar dataKey="orders" name="Orders" fill="#f97316" radius={[0,5,5,0]} maxBarSize={25}/></BarChart></ResponsiveContainer> : <ChartEmpty message="No city order activity in this period."/>}</CardContent></Card>
    <Card><CardHeader><CardTitle>City summary</CardTitle><CardDescription>Current active restaurants with actual activity in the chosen period.</CardDescription></CardHeader><CardContent>{data.rows.length ? <div className="space-y-3">{data.rows.map((row) => <div key={row.city} className="flex flex-wrap items-center justify-between gap-3 border-b pb-3 last:border-0"><div><Link href="/super-admin/restaurants/cities" className="font-medium hover:text-primary">{row.city.replaceAll("-", " ").replace(/\b\w/g, (letter) => letter.toUpperCase())}</Link><p className="text-xs text-muted-foreground">{row.activeRestaurants} active restaurants · {row.orders} orders</p></div><div className="text-right"><p className="font-semibold">{formatCurrency(row.platformRevenue)}</p><p className="text-xs text-muted-foreground">AOV {formatCurrency(row.averageOrderValue)}</p></div></div>)}</div> : <ChartEmpty message="No city data for this selection."/>}</CardContent></Card></div>;

  if (tab === "orders" && data.tab === "orders") return <><div className="flex justify-end"><Button asChild variant="outline" size="sm"><Link href="/super-admin/orders">Open platform orders</Link></Button></div><div className="grid gap-5 xl:grid-cols-2"><PiePanel title="Fulfillment mix" description="Eligible orders by delivery, pickup, and dine-in type." rows={data.fulfillment}/><PiePanel title="Order outcomes" description="Terminal outcomes only; in-progress orders are excluded from the success/cancellation comparison." rows={data.outcomes}/><PiePanel title="Order payment method mix" description="Payment method recorded on eligible orders; this is transaction mix, not platform revenue." rows={data.paymentMethods}/><Card><CardHeader><CardTitle>Order time of day</CardTitle><CardDescription>Eligible orders by Pakistan local time.</CardDescription></CardHeader><CardContent>{data.hourly.length ? <ResponsiveContainer width="100%" height={270}><BarChart data={Array.from({ length: 24 }, (_, hour) => ({ label: `${String(hour).padStart(2,"0")}:00`, count: data.hourly.find((row) => row.hour === hour)?.value ?? 0 }))}><CartesianGrid vertical={false} stroke="var(--border)"/><XAxis dataKey="label" interval={3} tickLine={false} axisLine={false} tick={{ fontSize: 10 }}/><YAxis allowDecimals={false} tickLine={false} axisLine={false}/><Tooltip content={<ChartTooltip/>}/><Bar dataKey="count" name="Orders" fill="#8b5cf6" radius={[4,4,0,0]} maxBarSize={22}/></BarChart></ResponsiveContainer> : <ChartEmpty message="No orders to group by time of day."/>}</CardContent></Card></div></>;

  if (tab === "revenue" && data.tab === "revenue") return <div className="space-y-5"><Card><CardHeader><CardTitle>Platform revenue trend</CardTitle><CardDescription>Negative tenant ledger entries shown as positive Eats platform income; settlement credits are excluded.</CardDescription></CardHeader><CardContent>{data.trend.length ? <ResponsiveContainer width="100%" height={300}><AreaChart data={data.trend}><defs><linearGradient id="matrixRevenueFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#10b981" stopOpacity={0.28}/><stop offset="100%" stopColor="#10b981" stopOpacity={0.02}/></linearGradient></defs><CartesianGrid vertical={false} stroke="var(--border)"/><XAxis dataKey="bucket" minTickGap={30} tickLine={false} axisLine={false} tick={{ fontSize: 10 }}/><YAxis tickFormatter={(value: number) => value >= 1000 ? `${Math.round(value/1000)}k` : String(value)} tickLine={false} axisLine={false}/><Tooltip formatter={(value) => [formatCurrency(Number(value)), "Platform revenue"]}/><Area type="monotone" dataKey="revenue" name="Platform revenue" stroke="#10b981" fill="url(#matrixRevenueFill)" strokeWidth={2.5}/></AreaChart></ResponsiveContainer> : <ChartEmpty message="No platform revenue ledger entries in this period."/>}</CardContent></Card>
    <div className="grid gap-5 lg:grid-cols-2"><RankedValues title="Platform revenue by city" description="Top 8 cities by ledger-backed platform income." rows={data.cities.map((row) => ({ name: row.city, value: row.revenue }))}/><RankedValues title="Platform revenue by restaurant" description="Top 10 restaurants by ledger-backed platform income." rows={data.restaurants.map((row) => ({ name: `${row.name} · ${row.city}`, value: row.revenue, id: row.id }))}/></div>
    <Card><CardHeader><CardTitle>Ledger activity by entry type</CardTitle><CardDescription>Tenant billing ledger categories recorded in this period. Settlement credits are shown with their recorded sign; other categories retain the ledger’s meaning.</CardDescription></CardHeader><CardContent>{data.ledgerTypes.length ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">{data.ledgerTypes.map((event) => <div key={event.type} className="rounded-lg border p-4"><p className="text-sm capitalize text-muted-foreground">{event.type.replaceAll("_", " ")}</p><p className="mt-1 text-xl font-semibold tabular-nums">{event.count.toLocaleString()}</p><p className="text-sm tabular-nums">{formatCurrency(event.signedAmount)}</p></div>)}</div> : <ChartEmpty message="No financial ledger activity for this period."/>}<div className="mt-4"><Button asChild variant="outline" size="sm"><Link href="/super-admin/finance/revenue">Open Revenue</Link></Button></div></CardContent></Card></div>;

  return <ChartEmpty message={`No ${tab} analytics available${city !== "all" ? ` for ${city}` : ""}.`} />;
}

function PiePanel({ title, description, rows }: { title: string; description: string; rows: { name: string; value: number }[] }) {
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  return <Card><CardHeader><CardTitle>{title}</CardTitle><CardDescription>{description}</CardDescription></CardHeader><CardContent>{total === 0 ? <ChartEmpty message="No data to show for this period."/> : <><ResponsiveContainer width="100%" height={220}><PieChart><Pie data={rows} dataKey="value" nameKey="name" innerRadius={58} outerRadius={85} paddingAngle={2}>{rows.map((row, index) => <Cell key={row.name} fill={COLORS[index % COLORS.length]}/>)}</Pie><Tooltip formatter={(value) => [Number(value).toLocaleString(), "Orders"]}/></PieChart></ResponsiveContainer><div className="flex flex-wrap justify-center gap-x-4 gap-y-2 text-xs">{rows.map((row, index) => <span key={row.name} className="inline-flex items-center gap-1.5"><i className="size-2.5 rounded-full" style={{ background: COLORS[index % COLORS.length] }}/>{row.name} <b>{Math.round((row.value / total) * 100)}%</b></span>)}</div></>}</CardContent></Card>;
}

function RankedValues({ title, description, rows }: { title: string; description: string; rows: { name: string; value: number; id?: string }[] }) {
  const max = Math.max(...rows.map((row) => row.value), 1);
  return <Card><CardHeader><CardTitle>{title}</CardTitle><CardDescription>{description}</CardDescription></CardHeader><CardContent>{rows.length ? <div className="space-y-4">{rows.slice(0, 10).map((row, index) => <div key={row.id ?? row.name} className="space-y-1.5"><div className="flex items-center justify-between gap-3 text-sm"><span className="min-w-0 truncate">{index + 1}. {row.id ? <Link href="/super-admin/restaurants" className="hover:text-primary">{row.name}</Link> : row.name}</span><span className="shrink-0 font-semibold tabular-nums">{formatCurrency(row.value)}</span></div><div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full" style={{ width: `${Math.max(row.value > 0 ? 3 : 0, (row.value / max) * 100)}%`, backgroundColor: COLORS[index % COLORS.length] }}/></div></div>)}</div> : <ChartEmpty message="No platform revenue in this period."/>}</CardContent></Card>;
}

function TabSkeleton({ tab }: { tab: Exclude<Tab, "overview"> }) {
  return <div className="grid gap-5 lg:grid-cols-2">{(tab === "restaurants" || tab === "cities" || tab === "orders" ? [280, 280] : [300, 250]).map((height, index) => <Card key={`${height}-${index}`}><CardHeader><Skeleton className="h-5 w-48"/><Skeleton className="h-4 w-72 max-w-full"/></CardHeader><CardContent><ChartSkeleton height={height}/></CardContent></Card>)}</div>;
}

function MatrixSkeleton() {
  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <PageHeader heading="Platform Analytics" description="Performance, growth, and operational trends across Eats." />
        <div className="flex flex-wrap items-center gap-2">
          <Skeleton className="h-9 w-[260px] rounded-lg" />
          <Skeleton className="h-9 w-[180px] rounded-md" />
          <Skeleton className="h-9 w-9 rounded-md" />
        </div>
      </div>

      <section aria-label="Strategic platform metrics" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {Array.from({ length: 5 }, (_, i) => (
          <Card key={i} className="border-border/70 shadow-sm">
            <CardContent className="p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-2">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-8 w-24" />
                </div>
                <Skeleton className="size-10 shrink-0 rounded-lg" />
              </div>
              <Skeleton className="mt-3 h-4 w-32" />
            </CardContent>
          </Card>
        ))}
      </section>

      <Skeleton className="-mt-4 h-3 w-full max-w-3xl" />

      <div className="space-y-5">
        <Skeleton className="h-10 w-[420px] max-w-full rounded-md" />
        
        <Card>
          <CardHeader>
            <Skeleton className="h-6 w-64" />
            <Skeleton className="mt-1 h-4 w-[500px] max-w-full" />
          </CardHeader>
          <CardContent>
            <Skeleton className="h-[320px] w-full" />
          </CardContent>
        </Card>
        
        <div className="grid gap-5 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <Skeleton className="h-6 w-40" />
              <Skeleton className="mt-1 h-4 w-80 max-w-full" />
            </CardHeader>
            <CardContent className="space-y-4">
              {Array.from({ length: 3 }, (_, i) => (
                <div key={i} className="flex items-center justify-between border-b pb-3 last:border-0 last:pb-0">
                  <Skeleton className="h-5 w-32" />
                  <Skeleton className="h-5 w-48" />
                </div>
              ))}
              <Skeleton className="h-4 w-72 max-w-full" />
            </CardContent>
          </Card>
          
          <Card>
            <CardHeader>
              <Skeleton className="h-6 w-56" />
              <Skeleton className="mt-1 h-4 w-64 max-w-full" />
            </CardHeader>
            <CardContent className="space-y-3">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

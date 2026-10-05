"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Area, AreaChart, Bar, BarChart, BarDepthBack, BarDepthFront, BarLineIndicator, BarXAxis, ChartTooltip, Grid, PieChart, PieSlice, RadialGradient, XAxis, YAxis } from "@/components/charts";
import { EatsBarChart, EatsRingChart } from "@/components/charts/eats-visualizations";
import { eatsChartColors } from "@/components/charts/eats-chart-colors";
import { Activity, Banknote, Building2, Printer, RefreshCw, Search, ShoppingBag, TrendingUp } from "lucide-react";
import { format } from "date-fns";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DatePicker } from "@/components/shared/date-picker";
import { formatCurrency } from "@/lib/utils";
import { getPlatformRevenueStats, type RevenueFilters } from "@/server/actions/super-admin/finance";

const rangeOptions: { value: NonNullable<RevenueFilters["range"]>; label: string }[] = [
  { value: "today", label: "Today" }, { value: "yesterday", label: "Yesterday" }, { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" }, { value: "this_month", label: "This month" }, { value: "last_month", label: "Last month" },
  { value: "90d", label: "90 days" }, { value: "this_year", label: "This year" }, { value: "custom", label: "Custom" },
];
type TabName = "overview" | "restaurants" | "cities" | "payments";

function Pkr({ value }: { value: number }) { return <>{formatCurrency(value)}</>; }
function Percentage({ value }: { value: number | null }) { return <>{value === null ? "No prior-period baseline" : value === 100 ? "New vs zero baseline" : `${value > 0 ? "+" : ""}${value.toFixed(1)}% vs previous period`}</>; }
function DateFilter({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <DatePicker label={label} value={value} onChange={onChange} className="h-9 text-sm" displayFormat="dd/MM/yyyy" />;
}

export function FinanceClient() {
  const [filters, setFilters] = useState<RevenueFilters>({ range: "30d", plan: "all", paymentMethod: "all", fulfillment: "all" });
  const [restaurantInput, setRestaurantInput] = useState("");
  const [tab, setTab] = useState<TabName>("overview");
  useEffect(() => { const timer = setTimeout(() => setFilters((current) => ({ ...current, restaurant: restaurantInput })), 300); return () => clearTimeout(timer); }, [restaurantInput]);
  const query = useQuery({ queryKey: ["super-admin", "finance", "revenue", filters], queryFn: () => getPlatformRevenueStats(filters), staleTime: 3 * 60_000 });
  const data = query.data;
  const trendChartData = data ? buildTrendChartData(data.chartData, data.period) : [];
  const set = (key: keyof RevenueFilters, value: string) => setFilters((current) => ({ ...current, [key]: value, ...(key === "range" && value !== "custom" ? { from: undefined, to: undefined } : {}) }));
  if (query.isLoading) return <FinanceSkeleton />;
  return <div className="space-y-5 print:space-y-4 print:bg-white print:text-black">
    <div className="flex flex-wrap items-start justify-between gap-3 print:hidden">
      <div><PageHeader heading="Platform Revenue" description="Delivered order GMV and recorded platform fee revenue." /></div>
      <div className="flex gap-2">
        <Button variant="outline" onClick={() => void query.refetch()} disabled={query.isFetching}><RefreshCw className={`mr-2 h-4 w-4 ${query.isFetching ? "animate-spin" : ""}`} />Refresh</Button>
        <Button variant="outline" onClick={() => window.print()}><Printer className="mr-2 h-4 w-4" />Print report</Button>
      </div>
    </div>
    <div className="flex flex-col gap-3 print:hidden sm:flex-row sm:items-center sm:justify-between">
      <div className="w-full sm:w-auto shrink-0">
        <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input aria-label="Restaurant name filter" placeholder="Search by restaurant name..." value={restaurantInput} onChange={(e) => setRestaurantInput(e.target.value)} className="h-9 w-full pl-9 sm:w-[260px]" /></div>
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
        <Select value={filters.range} onValueChange={(value) => set("range", value)}><SelectTrigger aria-label="Date range" className="h-9 data-[size=default]:h-9 w-full sm:w-auto sm:min-w-36 px-3 pr-3 text-sm"><SelectValue /></SelectTrigger><SelectContent>{rangeOptions.map((item) => <SelectItem value={item.value} key={item.value}>{item.label}</SelectItem>)}</SelectContent></Select>
        {filters.range === "custom" && <><DateFilter label="From" value={filters.from ?? ""} onChange={(value) => set("from", value)} /><DateFilter label="To" value={filters.to ?? ""} onChange={(value) => set("to", value)} /></>}
        <Select value={filters.city || "all"} onValueChange={(value) => set("city", value === "all" ? "" : value)}><SelectTrigger aria-label="City" className="h-9 data-[size=default]:h-9 w-full sm:w-auto sm:min-w-36 px-3 pr-3 text-sm"><SelectValue placeholder="All cities" /></SelectTrigger><SelectContent><SelectItem value="all">All cities</SelectItem>{data?.citiesFilter.map((city) => <SelectItem key={city.slug} value={city.slug}>{city.name}</SelectItem>)}</SelectContent></Select>
        <Select value={filters.plan} onValueChange={(value) => set("plan", value)}><SelectTrigger aria-label="Restaurant plan" className="h-9 data-[size=default]:h-9 w-full sm:w-auto sm:min-w-36 px-3 pr-3 text-sm"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All plans</SelectItem><SelectItem value="starter">Starter</SelectItem><SelectItem value="pro">Pro</SelectItem><SelectItem value="enterprise">Enterprise</SelectItem></SelectContent></Select>
        <Select value={filters.paymentMethod} onValueChange={(value) => set("paymentMethod", value)}><SelectTrigger aria-label="Payment method" className="h-9 data-[size=default]:h-9 w-full sm:w-auto sm:min-w-40 px-3 pr-3 text-sm"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All payment methods</SelectItem>{["COD", "Cash", "Card", "JazzCash", "EasyPaisa", "Bank"].map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent></Select>
        <Select value={filters.fulfillment} onValueChange={(value) => set("fulfillment", value)}><SelectTrigger aria-label="Fulfillment type" className="h-9 data-[size=default]:h-9 w-full sm:w-auto sm:min-w-36 px-3 pr-3 text-sm"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All fulfillment</SelectItem><SelectItem value="delivery">Delivery</SelectItem><SelectItem value="pickup">Pickup</SelectItem><SelectItem value="dine_in">Dine-in</SelectItem></SelectContent></Select>
      </div>
    </div>
    
    <div className="hidden print:flex print:flex-col print:mb-6 border-b-2 border-black pb-4">
      <h1 className="text-3xl font-bold uppercase tracking-wider text-black">Financial Performance Report</h1>
      <div className="flex justify-between items-end mt-2 text-sm text-slate-800">
        <div className="space-y-1">
          <p><strong>PERIOD:</strong> {filters.range === "custom" ? `${filters.from} to ${filters.to}` : rangeOptions.find(o => o.value === filters.range)?.label?.toUpperCase()}</p>
          <p className="text-xs"><strong>FILTERS:</strong> City: {filters.city || "All"} | Plan: {filters.plan || "All"} | Payment: {filters.paymentMethod || "All"} | Fulfillment: {filters.fulfillment || "All"}</p>
          {restaurantInput && <p className="text-xs"><strong>RESTAURANT SEARCH:</strong> {restaurantInput}</p>}
        </div>
        <div className="text-right space-y-1">
          <p><strong>GENERATED:</strong> {format(new Date(), "MMM d, yyyy")}</p>
          <p className="font-bold text-black uppercase tracking-widest text-xs">Eats Platform</p>
        </div>
      </div>
    </div>
    
    <div className="hidden print:block mb-8">
      <h2 className="text-lg font-bold uppercase tracking-widest border-b border-black pb-1 mb-2">Executive Summary</h2>
      <p className="text-sm leading-relaxed text-black">
        This document presents the official financial performance and revenue metrics for the Eats Platform for the selected period. The report encompasses Gross Merchandise Value (GMV), recorded platform commission fees, fulfillment mix distribution, and immutable financial payment events across the network. All monetary figures are reported in Pakistani Rupees (PKR) and time-based metrics are localized to the Asia/Karachi timezone.
      </p>
    </div>

    {query.isError ? <Card><CardContent className="p-10 text-center"><p className="font-medium">Unable to load financial data. No amounts are shown as zero.</p><Button className="mt-3" variant="outline" onClick={() => void query.refetch()}>Retry</Button></CardContent></Card> : data && <>
      <p className="text-xs text-muted-foreground print:hidden">{new Intl.DateTimeFormat("en-PK", { timeZone: "Asia/Karachi", dateStyle: "medium" }).format(new Date(data.period.start))} – {new Intl.DateTimeFormat("en-PK", { timeZone: "Asia/Karachi", dateStyle: "medium" }).format(new Date(new Date(data.period.end).getTime() - 1))} · Asia/Karachi</p>
      
      <div className="hidden print:block border-b border-black pb-1 mb-4 mt-2"><h2 className="text-lg font-bold text-black uppercase tracking-widest">Key Performance Indicators</h2></div>
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 print:grid-cols-3 print:gap-y-8 print:gap-x-6 print:mb-8">
        <Kpi title="Gross order value (GMV)" value={<Pkr value={data.kpis.gmv} />} detail={<Percentage value={data.kpis.gmvChangePct} />} icon={<ShoppingBag className="h-4 w-4 text-orange-600" />} />
        <Kpi title="Platform Revenue" value={<Pkr value={data.kpis.platformRevenue} />} detail={<Percentage value={data.kpis.platformRevenueChangePct} />} icon={<Banknote className="h-4 w-4 text-emerald-700" />} />
        <Kpi title="Completed orders" value={data.kpis.completedOrders.toLocaleString()} detail="Delivered orders in selected period" icon={<Activity className="h-4 w-4 text-blue-600" />} />
        <Kpi title="Average order value" value={data.kpis.averageOrderValue === null ? "—" : <Pkr value={data.kpis.averageOrderValue} />} detail="GMV ÷ delivered orders, integer PKR" icon={<TrendingUp className="h-4 w-4 text-violet-600" />} />
        <Kpi title="Refunds recorded" value={<Pkr value={data.kpis.refunds} />} detail={`${data.kpis.adjustmentIn.toLocaleString()} PKR adjustment in · ${data.kpis.adjustmentOut.toLocaleString()} PKR out`} icon={<Banknote className="h-4 w-4 text-rose-600" />} />
        <Kpi title="Revenue-generating restaurants" value={data.kpis.activeRevenueRestaurants.toLocaleString()} detail="Distinct restaurants with delivered orders" icon={<Building2 className="h-4 w-4 text-slate-600" />} />
      </section>
      {data.kpis.legacyPaidOrdersMissingEvents > 0 && <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">{data.kpis.legacyPaidOrdersMissingEvents} legacy paid orders have no immutable payment event. They are excluded from payment mix and are not fabricated into ledger history.</div>}
      {data.kpis.deliveredOrdersMissingFeeEntries > 0 && <div className="rounded-md border border-rose-300 bg-rose-50 p-3 text-sm text-rose-950">{data.kpis.deliveredOrdersMissingFeeEntries} delivered orders in this report have no recorded commission or fixed-fee ledger entry. Platform Revenue and restaurant balances are therefore incomplete; no fee is estimated from current settings.</div>}
      <Tabs value={tab} onValueChange={(value) => setTab(value as TabName)}>
        <TabsList className="print:hidden"><TabsTrigger value="overview">Overview</TabsTrigger><TabsTrigger value="restaurants">Restaurants</TabsTrigger><TabsTrigger value="cities">Cities</TabsTrigger><TabsTrigger value="payments">Payments</TabsTrigger></TabsList>
        
        <TabsContent value="overview" className="space-y-4 print:!block print:mb-8">
          <div className="hidden print:block border-b border-slate-300 pb-1 mb-2"><h2 className="text-lg font-bold text-black uppercase tracking-widest">1. Revenue Overview</h2></div>
          <Card className="print:border-none print:shadow-none"><CardHeader className="print:hidden"><CardTitle>GMV and recorded Platform Revenue</CardTitle><CardDescription>GMV uses delivered order creation time; platform fees use their ledger recorded time.</CardDescription></CardHeader><CardContent className="print:p-0"><p className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground print:text-black print:mb-4"><span className="inline-flex items-center gap-1.5 font-medium" style={{ color: eatsChartColors.traffic }}><i className="size-2.5 rounded-sm" style={{ backgroundColor: eatsChartColors.traffic }} />GMV</span><span className="inline-flex items-center gap-1.5 font-medium" style={{ color: eatsChartColors.revenue }}><i className="size-2.5 rounded-sm" style={{ backgroundColor: eatsChartColors.revenue }} />Recorded Platform Revenue</span></p>{data.chartData.length ? <div className="h-[280px] w-full sm:h-[320px]"><AreaChart data={trendChartData} xDataKey="chartDate" aspectRatio="auto" margin={{ top: 18, right: 20, bottom: 32, left: 54 }} style={{ height: "100%" }}><Grid horizontal/><Area dataKey="desktop" fill="var(--chart-line-primary)" fillOpacity={0.3} stroke={eatsChartColors.traffic} strokeWidth={2} showMarkers markers={{ radius: 4, stroke: "white", strokeWidth: 2 }}/><Area dataKey="mobile" fill="var(--chart-line-secondary)" fillOpacity={0.3} stroke={eatsChartColors.revenue} strokeWidth={2} showMarkers markers={{ radius: 4, stroke: "white", strokeWidth: 2 }}/><YAxis numTicks={4} formatValue={(value) => value >= 1000 ? `${Math.round(value / 1000)}k` : String(Math.round(value))}/><XAxis numTicks={7}/><ChartTooltip showCrosshair={false} rows={(point) => [{ color: eatsChartColors.traffic, label: "GMV", value: formatCurrency(Number(point.gmv ?? 0)) }, { color: eatsChartColors.revenue, label: "Platform Revenue", value: formatCurrency(Number(point.platformRevenue ?? 0)) }]}/></AreaChart></div> : <Empty>No orders or fee entries in this range.</Empty>}</CardContent></Card>
          <div className="grid gap-4 lg:grid-cols-2 print:grid-cols-2 print:gap-8 print:mt-6"><Breakdown title="Fulfillment mix" description="Delivered order GMV and count." data={data.fulfillment.map((row) => ({ name: row.type.replace("_", " "), value: row.gmv, count: row.count }))} /><Card className="print:border-none print:shadow-none"><CardHeader className="print:p-0 print:pb-2"><CardTitle className="print:text-sm print:uppercase print:tracking-wide">Refunds and adjustments</CardTitle><CardDescription className="print:hidden">Immutable financial events, by recorded time.</CardDescription></CardHeader><CardContent className="space-y-3 text-sm print:p-0 print:text-xs"><LineItem label={`Refunds out · ${data.kpis.refundEvents} events`} value={formatCurrency(data.kpis.refunds)} /><LineItem label={`Adjustment money in · ${data.kpis.adjustmentInEvents} events`} value={formatCurrency(data.kpis.adjustmentIn)} /><LineItem label={`Adjustment money out · ${data.kpis.adjustmentOutEvents} events`} value={formatCurrency(data.kpis.adjustmentOut)} /><p className="text-xs text-muted-foreground print:text-[10px]">These register events are shown separately and are not netted against platform fee revenue.</p></CardContent></Card></div>
        </TabsContent>
        
        <TabsContent value="restaurants" className="space-y-4 print:!block print:mb-8 print:break-before-page">
          <div className="hidden print:block border-b border-slate-300 pb-1 mb-2"><h2 className="text-lg font-bold text-black uppercase tracking-widest">2. Restaurants Summary</h2></div>
          <div className="grid gap-4 lg:grid-cols-2 print:grid-cols-2 print:gap-8"><RestaurantGmvChart data={data.restaurants.map((row) => ({ name: row.name, value: row.gmv }))} /><ContributionChart title="Recorded platform fees by restaurant" data={data.restaurants.map((row) => ({ name: row.name, value: row.platformRevenue }))} /></div><Card className="print:border-none print:shadow-none print:mt-4"><CardHeader className="print:p-0 print:pb-2"><CardTitle className="print:text-sm print:uppercase print:tracking-wide">Top restaurants by GMV</CardTitle></CardHeader><CardContent className="print:p-0"><SimpleTable headers={["Restaurant", "City", "Orders", "GMV", "AOV", "Recorded fees"]} rows={data.restaurants.map((row) => [row.name, row.city, row.orders.toLocaleString(), formatCurrency(row.gmv), row.averageOrderValue === null ? "—" : formatCurrency(row.averageOrderValue), formatCurrency(row.platformRevenue)])} /></CardContent></Card>
        </TabsContent>
        
        <TabsContent value="cities" className="space-y-4 print:!block print:mb-8">
          <div className="hidden print:block border-b border-slate-300 pb-1 mb-2"><h2 className="text-lg font-bold text-black uppercase tracking-widest">3. Cities Summary</h2></div>
          <CityGmvChart data={data.cities.map((row) => ({ name: row.name, gmv: row.gmv, platformRevenue: row.platformRevenue }))} /><Card className="print:border-none print:shadow-none print:mt-4"><CardHeader className="print:p-0 print:pb-2"><CardTitle className="print:text-sm print:uppercase print:tracking-wide">City contribution</CardTitle></CardHeader><CardContent className="print:p-0"><SimpleTable headers={["City", "Active restaurants", "Orders", "GMV", "AOV", "Recorded fees"]} rows={data.cities.map((row) => [row.name, row.activeRestaurants.toLocaleString(), row.orders.toLocaleString(), formatCurrency(row.gmv), row.averageOrderValue === null ? "—" : formatCurrency(row.averageOrderValue), formatCurrency(row.platformRevenue)])} /></CardContent></Card>
        </TabsContent>
        
        <TabsContent value="payments" className="print:!block print:mb-8 print:break-before-page">
          <div className="hidden print:block border-b border-slate-300 pb-1 mb-2"><h2 className="text-lg font-bold text-black uppercase tracking-widest">4. Payments Mix</h2></div>
          <div className="grid gap-4 lg:grid-cols-2 print:grid-cols-2 print:gap-8"><Card className="print:border-none print:shadow-none"><CardHeader className="print:p-0 print:pb-2"><CardTitle className="print:text-sm print:uppercase print:tracking-wide">Recorded inbound payment mix</CardTitle></CardHeader><CardContent className="print:p-0"><EatsRingChart data={data.payments.map((row) => ({ label: row.method, value: row.amount }))} emptyMessage="No inbound payment events in this range." /></CardContent></Card><Card className="print:border-none print:shadow-none"><CardHeader className="print:p-0 print:pb-2"><CardTitle className="print:text-sm print:uppercase print:tracking-wide">Payment methods</CardTitle></CardHeader><CardContent className="print:p-0"><SimpleTable headers={["Method", "Events", "Amount", "Share"]} rows={data.payments.map((row) => [row.method, row.count.toLocaleString(), formatCurrency(row.amount), `${row.sharePct.toFixed(1)}%`])} /></CardContent></Card></div>
        </TabsContent>
      </Tabs>
      <p className="text-xs text-muted-foreground print:text-[10px] print:text-black print:mt-4 print:hidden">{data.dataNotes.join(" ")}</p>
      
      <div className="hidden print:flex justify-between items-end mt-24 pt-8 break-inside-avoid">
        <div className="w-56 text-center">
          <div className="border-b border-black h-16 mb-2"></div>
          <p className="text-xs font-bold uppercase tracking-wide text-black">Prepared By</p>
          <p className="text-[10px] mt-1 text-slate-600">Finance Department</p>
        </div>
        <div className="w-56 text-center">
          <div className="border-b border-black h-16 mb-2"></div>
          <p className="text-xs font-bold uppercase tracking-wide text-black">Approved By</p>
          <p className="text-[10px] mt-1 text-slate-600">Director / CEO</p>
        </div>
        <div className="w-48 text-center">
          <div className="border-b border-black h-16 mb-2"></div>
          <p className="text-xs font-bold uppercase tracking-wide text-black">Date</p>
        </div>
      </div>
    </>}
  </div>;
}

function Kpi({ title, value, detail, icon }: { title: string; value: React.ReactNode; detail: React.ReactNode; icon: React.ReactNode }) { return <Card className="print:border-none print:shadow-none print:bg-transparent"><CardContent className="p-4 print:p-0"><div className="flex items-center justify-between"><p className="text-sm font-medium text-muted-foreground print:text-black print:text-xs print:uppercase print:tracking-wider print:font-bold">{title}</p><div className="print:hidden">{icon}</div></div><p className="mt-2 text-2xl font-bold tabular-nums print:text-xl print:text-black print:mt-1">{value}</p><p className="mt-1 text-xs text-muted-foreground print:text-[10px] print:text-slate-600">{detail}</p></CardContent></Card>; }
function LineItem({ label, value }: { label: string; value: string }) { return <div className="flex justify-between gap-4 border-b pb-2 print:border-black/20 print:border-b"><span>{label}</span><strong className="tabular-nums text-black">{value}</strong></div>; }
function Empty({ children }: { children: React.ReactNode }) { return <div className="grid h-48 place-items-center text-center text-sm text-muted-foreground print:text-black print:h-24">{children}</div>; }
function buildTrendChartData(
  points: { date: string; gmv: number; platformRevenue: number; orders: number }[],
  period: { start: string; end: string; bucket: string }
) {
  const byDate = new Map(points.map((point) => [point.date, point]));
  const offset = 5 * 60 * 60 * 1000;
  const cursor = new Date(new Date(period.start).getTime() + offset);
  const end = new Date(new Date(period.end).getTime() + offset);
  if (period.bucket === "month") cursor.setUTCDate(1);
  else if (period.bucket === "week") {
    cursor.setUTCDate(cursor.getUTCDate() - ((cursor.getUTCDay() + 6) % 7));
  } else if (period.bucket === "day") cursor.setUTCHours(0, 0, 0, 0);
  else cursor.setUTCMinutes(0, 0, 0);

  const filled = [];
  while (cursor < end) {
    const date = cursor.toISOString().slice(0, 19).replace("T", " ");
    const point = byDate.get(date) ?? { date, gmv: 0, platformRevenue: 0, orders: 0 };
    filled.push({
      ...point,
      chartDate: new Date(`${date.replace(" ", "T")}+05:00`),
      desktop: point.gmv,
      mobile: point.platformRevenue,
    });
    if (period.bucket === "month") cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    else if (period.bucket === "week") cursor.setUTCDate(cursor.getUTCDate() + 7);
    else if (period.bucket === "day") cursor.setUTCDate(cursor.getUTCDate() + 1);
    else cursor.setUTCHours(cursor.getUTCHours() + 1);
  }
  return filled;
}
function Breakdown({ title, description, data }: { title: string; description: string; data: { name: string; value: number; count: number }[] }) {
  const colors = ["#06b6d4", "#ec4899", "#ef4444"];
  const pieData = data.filter((item) => item.value > 0);
  const total = pieData.reduce((sum, item) => sum + item.value, 0);
  return <Card className="min-w-0 print:border-none print:shadow-none"><CardHeader className="print:p-0 print:pb-2"><CardTitle className="print:text-sm print:uppercase print:tracking-wide">{title}</CardTitle><CardDescription className="print:hidden">{description}</CardDescription></CardHeader><CardContent className="print:p-0">{pieData.length === 0 ? <Empty>No fulfillment data for this period.</Empty> : <div className="grid min-w-0 items-center gap-4 sm:grid-cols-[200px_minmax(0,1fr)]"><div className="mx-auto flex flex-col items-center gap-2"><PieChart data={pieData} size={200}><RadialGradient from="#0ea5e9" id="pg-1" to="#06b6d4"/><RadialGradient from="#a855f7" id="pg-2" to="#ec4899"/><RadialGradient from="#f59e0b" id="pg-3" to="#ef4444"/>{pieData.map((_, index) => <PieSlice fill={`url(#pg-${(index % 3) + 1})`} index={index} key={index}/>)}</PieChart><p className="text-xs text-muted-foreground">Delivered GMV <span className="font-semibold tabular-nums text-foreground">{formatCurrency(total)}</span></p></div><ul className="min-w-0 divide-y rounded-lg border bg-background px-3">{pieData.map((item, index) => <li key={item.name} className="flex min-w-0 items-center justify-between gap-3 py-3"><span className="inline-flex min-w-0 items-center gap-2"><span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: colors[index % colors.length] }}/><span className="truncate text-sm font-medium capitalize">{item.name}</span></span><span className="shrink-0 text-right"><span className="block text-sm font-semibold tabular-nums">{formatCurrency(item.value)}</span><span className="block text-xs text-muted-foreground">{item.count.toLocaleString()} {item.count === 1 ? "order" : "orders"}</span></span></li>)}</ul></div>}</CardContent></Card>;
}
function RestaurantGmvChart({ data }: { data: { name: string; value: number }[] }) {
  const chartData = data.filter((item) => item.value > 0).slice(0, 10).map((item) => ({ month: item.name, desktop: item.value }));
  return <Card className="min-w-0 print:border-none print:shadow-none"><CardHeader className="print:p-0 print:pb-2"><CardTitle className="print:text-sm print:uppercase print:tracking-wide">GMV by restaurant</CardTitle><CardDescription className="print:hidden">Top restaurants for the selected filter and period.</CardDescription></CardHeader><CardContent className="print:p-0">{chartData.length === 0 ? <Empty>No restaurant GMV for this period.</Empty> : <div className="h-[280px] min-w-0 w-full"><BarChart className="h-full w-full" data={chartData} xDataKey="month" aspectRatio="auto" margin={{ top: 16, right: 16, bottom: 44, left: 12 }}><Grid horizontal/><BarDepthBack color="var(--chart-1)" dataKey="desktop"/><Bar dataKey="desktop" fill="var(--chart-1)" perspective/><BarDepthFront dataKey="desktop"/><BarXAxis maxLabels={6}/><ChartTooltip showCrosshair={false} showDots={false} showDatePill={false} rows={(point) => [{ color: "var(--chart-1)", label: String(point.month ?? "Restaurant"), value: formatCurrency(Number(point.desktop ?? 0)) }]}/><BarLineIndicator color="var(--chart-1)" data={chartData} valueKey="desktop" xKey="month"/></BarChart></div>}</CardContent></Card>;
}
function CityGmvChart({ data }: { data: { name: string; gmv: number; platformRevenue: number }[] }) {
  const chartData = data.filter((item) => item.gmv > 0 || item.platformRevenue > 0).slice(0, 10).map((item) => ({ month: item.name, desktop: item.gmv, mobile: item.platformRevenue }));
  return <Card className="min-w-0 print:border-none print:shadow-none"><CardHeader className="print:p-0 print:pb-2"><CardTitle className="print:text-sm print:uppercase print:tracking-wide">GMV by city</CardTitle><CardDescription className="print:hidden">GMV and recorded platform revenue by city.</CardDescription></CardHeader><CardContent className="print:p-0">{chartData.length === 0 ? <Empty>No city GMV for this period.</Empty> : <><div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground"><span className="inline-flex items-center gap-1.5"><i className="size-2.5 rounded-sm bg-[var(--chart-1)]"/>GMV</span><span className="inline-flex items-center gap-1.5"><i className="size-2.5 rounded-sm bg-[var(--chart-3)]"/>Platform revenue</span></div><div className="h-[250px] min-w-0 w-full"><BarChart className="h-full w-full" data={chartData} xDataKey="month" aspectRatio="auto" margin={{ top: 12, right: 12, bottom: 44, left: 12 }}><Grid horizontal/><Bar dataKey="desktop" fill="var(--chart-1)" lineCap="round"/><Bar dataKey="mobile" fill="var(--chart-3)" lineCap="round"/><BarXAxis maxLabels={6}/><ChartTooltip showDatePill={false} rows={(point) => [{ color: "var(--chart-1)", label: "GMV", value: formatCurrency(Number(point.desktop ?? 0)) }, { color: "var(--chart-3)", label: "Platform revenue", value: formatCurrency(Number(point.mobile ?? 0)) }]}/></BarChart></div></>}</CardContent></Card>;
}
function ContributionChart({ title, data }: { title: string; data: { name: string; value: number }[] }) { const visibleData = data.filter((item) => item.value > 0); return <Card className="print:border-none print:shadow-none"><CardHeader className="print:p-0 print:pb-2"><CardTitle className="print:text-sm print:uppercase print:tracking-wide">{title}</CardTitle><CardDescription className="print:hidden">Top 10 for the selected filter and period.</CardDescription></CardHeader><CardContent className="print:p-0"><EatsBarChart data={visibleData.slice(0, 10)} categoryKey="name" valueKey="value" label="PKR" color={eatsChartColors.revenue} formatValue={formatCurrency} emptyMessage="No contribution data for this period." /></CardContent></Card>; }
function SimpleTable({ headers, rows }: { headers: string[]; rows: string[][] }) { return <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-sm print:text-xs"><thead><tr className="border-b print:border-black text-left text-xs print:text-[10px] print:font-bold print:uppercase text-muted-foreground print:text-black">{headers.map((header) => <th className="p-2 print:px-0 print:py-1" key={header}>{header}</th>)}</tr></thead><tbody className="divide-y print:divide-black/20">{rows.map((row, i) => <tr key={`${row[0]}-${i}`}>{row.map((cell, j) => <td key={j} className={`p-2 print:px-0 print:py-1.5 ${j > 1 ? "tabular-nums" : ""}`}>{cell}</td>)}</tr>)}{rows.length === 0 && <tr><td colSpan={headers.length} className="p-8 text-center text-muted-foreground">No data for this period.</td></tr>}</tbody></table></div>; }
function FinanceSkeleton() { return <div className="space-y-5"><Skeleton className="h-12 w-72" /><Skeleton className="h-10 w-full" /><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-28" />)}</div><Skeleton className="h-96 w-full" /></div>; }

"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Activity, Banknote, Building2, CalendarDays, Printer, RefreshCw, Search, ShoppingBag, TrendingUp } from "lucide-react";
import { format, parseISO } from "date-fns";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatCurrency } from "@/lib/utils";
import { getPlatformRevenueStats, type RevenueFilters } from "@/server/actions/super-admin/finance";

const rangeOptions: { value: NonNullable<RevenueFilters["range"]>; label: string }[] = [
  { value: "today", label: "Today" }, { value: "yesterday", label: "Yesterday" }, { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" }, { value: "this_month", label: "This month" }, { value: "last_month", label: "Last month" },
  { value: "90d", label: "90 days" }, { value: "this_year", label: "This year" }, { value: "custom", label: "Custom" },
];
const chartPalette = ["#3b82f6", "#10b981", "#f59e0b", "#8b5cf6", "#ec4899", "#0ea5e9", "#f43f5e", "#14b8a6", "#6366f1", "#84cc16"];
const colors = { gmv: "#f97316", revenue: "#2563eb", refund: "#e11d48", payment: chartPalette };
type TabName = "overview" | "restaurants" | "cities" | "payments";

function Pkr({ value }: { value: number }) { return <>{formatCurrency(value)}</>; }
function Percentage({ value }: { value: number | null }) { return <>{value === null ? "No prior-period baseline" : value === 100 ? "New vs zero baseline" : `${value > 0 ? "+" : ""}${value.toFixed(1)}% vs previous period`}</>; }
function DateFilter({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const selected = value ? parseISO(value) : undefined;
  return <Popover><PopoverTrigger asChild><Button type="button" variant="outline" aria-label={label} className="h-9 justify-between gap-2 px-3 text-sm font-normal">
    <span>{selected ? format(selected, "dd/MM/yyyy") : label}</span><CalendarDays className="size-4 shrink-0 text-muted-foreground" />
  </Button></PopoverTrigger><PopoverContent align="start" className="w-auto p-0"><Calendar mode="single" selected={selected} onSelect={(date) => onChange(date ? format(date, "yyyy-MM-dd") : "")} /></PopoverContent></Popover>;
}

export function FinanceClient() {
  const [filters, setFilters] = useState<RevenueFilters>({ range: "30d", plan: "all", paymentMethod: "all", fulfillment: "all" });
  const [restaurantInput, setRestaurantInput] = useState("");
  const [tab, setTab] = useState<TabName>("overview");
  useEffect(() => { const timer = setTimeout(() => setFilters((current) => ({ ...current, restaurant: restaurantInput })), 300); return () => clearTimeout(timer); }, [restaurantInput]);
  const query = useQuery({ queryKey: ["super-admin", "finance", "revenue", filters], queryFn: () => getPlatformRevenueStats(filters), staleTime: 3 * 60_000 });
  const data = query.data;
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
          <Card className="print:border-none print:shadow-none"><CardHeader className="print:hidden"><CardTitle>GMV and recorded Platform Revenue</CardTitle><CardDescription>GMV uses delivered order creation time; platform fees use their ledger recorded time.</CardDescription></CardHeader><CardContent className="print:p-0"><p className="mb-2 text-xs text-muted-foreground print:text-black print:mb-4"><span className="font-bold text-orange-600">ORANGE BARS</span>: GMV · <span className="font-bold text-blue-600">BLUE LINE</span>: Recorded Platform Revenue</p>{data.chartData.length ? <ResponsiveContainer width="100%" height={320}><ComposedChart data={data.chartData}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" /><XAxis dataKey="date" tick={{ fill: '#000' }} tickFormatter={(v) => new Date(`${v.replace(" ", "T")}+05:00`).toLocaleDateString("en-PK", { month: "short", day: "numeric", timeZone: "Asia/Karachi" })} /><YAxis tick={{ fill: '#000' }} tickFormatter={(v) => `${Math.round(v / 1000)}k`} /><Tooltip formatter={(value, name) => [formatCurrency(Number(value ?? 0)), name]} /><Legend /><Bar dataKey="gmv" name="GMV" fill={colors.gmv} radius={[3, 3, 0, 0]} /><Line dataKey="platformRevenue" name="Platform Revenue" stroke={colors.revenue} strokeWidth={3} dot={false} /></ComposedChart></ResponsiveContainer> : <Empty>No orders or fee entries in this range.</Empty>}</CardContent></Card>
          <div className="grid gap-4 lg:grid-cols-2 print:grid-cols-2 print:gap-8 print:mt-6"><Breakdown title="Fulfillment mix" description="Delivered order GMV and count." data={data.fulfillment.map((row) => ({ name: row.type.replace("_", " "), value: row.gmv, count: row.count }))} /><Card className="print:border-none print:shadow-none"><CardHeader className="print:p-0 print:pb-2"><CardTitle className="print:text-sm print:uppercase print:tracking-wide">Refunds and adjustments</CardTitle><CardDescription className="print:hidden">Immutable financial events, by recorded time.</CardDescription></CardHeader><CardContent className="space-y-3 text-sm print:p-0 print:text-xs"><LineItem label={`Refunds out · ${data.kpis.refundEvents} events`} value={formatCurrency(data.kpis.refunds)} /><LineItem label={`Adjustment money in · ${data.kpis.adjustmentInEvents} events`} value={formatCurrency(data.kpis.adjustmentIn)} /><LineItem label={`Adjustment money out · ${data.kpis.adjustmentOutEvents} events`} value={formatCurrency(data.kpis.adjustmentOut)} /><p className="text-xs text-muted-foreground print:text-[10px]">These register events are shown separately and are not netted against platform fee revenue.</p></CardContent></Card></div>
        </TabsContent>
        
        <TabsContent value="restaurants" className="space-y-4 print:!block print:mb-8 print:break-before-page">
          <div className="hidden print:block border-b border-slate-300 pb-1 mb-2"><h2 className="text-lg font-bold text-black uppercase tracking-widest">2. Restaurants Summary</h2></div>
          <div className="grid gap-4 lg:grid-cols-2 print:grid-cols-2 print:gap-8"><ContributionChart title="GMV by restaurant" data={data.restaurants.map((row) => ({ name: row.name, value: row.gmv }))} /><ContributionChart title="Recorded platform fees by restaurant" data={data.restaurants.map((row) => ({ name: row.name, value: row.platformRevenue }))} /></div><Card className="print:border-none print:shadow-none print:mt-4"><CardHeader className="print:p-0 print:pb-2"><CardTitle className="print:text-sm print:uppercase print:tracking-wide">Top restaurants by GMV</CardTitle></CardHeader><CardContent className="print:p-0"><SimpleTable headers={["Restaurant", "City", "Orders", "GMV", "AOV", "Recorded fees"]} rows={data.restaurants.map((row) => [row.name, row.city, row.orders.toLocaleString(), formatCurrency(row.gmv), row.averageOrderValue === null ? "—" : formatCurrency(row.averageOrderValue), formatCurrency(row.platformRevenue)])} /></CardContent></Card>
        </TabsContent>
        
        <TabsContent value="cities" className="space-y-4 print:!block print:mb-8">
          <div className="hidden print:block border-b border-slate-300 pb-1 mb-2"><h2 className="text-lg font-bold text-black uppercase tracking-widest">3. Cities Summary</h2></div>
          <ContributionChart title="GMV by city" data={data.cities.map((row) => ({ name: row.name, value: row.gmv }))} /><Card className="print:border-none print:shadow-none print:mt-4"><CardHeader className="print:p-0 print:pb-2"><CardTitle className="print:text-sm print:uppercase print:tracking-wide">City contribution</CardTitle></CardHeader><CardContent className="print:p-0"><SimpleTable headers={["City", "Active restaurants", "Orders", "GMV", "AOV", "Recorded fees"]} rows={data.cities.map((row) => [row.name, row.activeRestaurants.toLocaleString(), row.orders.toLocaleString(), formatCurrency(row.gmv), row.averageOrderValue === null ? "—" : formatCurrency(row.averageOrderValue), formatCurrency(row.platformRevenue)])} /></CardContent></Card>
        </TabsContent>
        
        <TabsContent value="payments" className="print:!block print:mb-8 print:break-before-page">
          <div className="hidden print:block border-b border-slate-300 pb-1 mb-2"><h2 className="text-lg font-bold text-black uppercase tracking-widest">4. Payments Mix</h2></div>
          <div className="grid gap-4 lg:grid-cols-2 print:grid-cols-2 print:gap-8"><Card className="print:border-none print:shadow-none"><CardHeader className="print:p-0 print:pb-2"><CardTitle className="print:text-sm print:uppercase print:tracking-wide">Recorded inbound payment mix</CardTitle></CardHeader><CardContent className="print:p-0">{data.payments.length ? <ResponsiveContainer width="100%" height={260}><PieChart><Pie data={data.payments} dataKey="amount" nameKey="method" outerRadius={90} label={(entry) => entry.name} labelLine={{ stroke: '#000' }}>{data.payments.map((row, i) => <Cell key={row.method} fill={colors.payment[i % colors.payment.length]} />)}</Pie><Tooltip formatter={(value) => formatCurrency(Number(value ?? 0))} /><Legend /></PieChart></ResponsiveContainer> : <Empty>No inbound payment events in this range.</Empty>}</CardContent></Card><Card className="print:border-none print:shadow-none"><CardHeader className="print:p-0 print:pb-2"><CardTitle className="print:text-sm print:uppercase print:tracking-wide">Payment methods</CardTitle></CardHeader><CardContent className="print:p-0"><SimpleTable headers={["Method", "Events", "Amount", "Share"]} rows={data.payments.map((row) => [row.method, row.count.toLocaleString(), formatCurrency(row.amount), `${row.sharePct.toFixed(1)}%`])} /></CardContent></Card></div>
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
function Breakdown({ title, description, data }: { title: string; description: string; data: { name: string; value: number; count: number }[] }) { return <Card className="print:border-none print:shadow-none"><CardHeader className="print:p-0 print:pb-2"><CardTitle className="print:text-sm print:uppercase print:tracking-wide">{title}</CardTitle><CardDescription className="print:hidden">{description}</CardDescription></CardHeader><CardContent className="print:p-0">{data.length ? <ResponsiveContainer width="100%" height={260}><BarChart data={data} layout="vertical" margin={{ left: 12 }}><CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" /><XAxis type="number" tick={{ fill: '#000' }} tickFormatter={(v) => `${Math.round(v / 1000)}k`} /><YAxis type="category" dataKey="name" width={75} tick={{ fill: '#000' }} /><Tooltip formatter={(value) => formatCurrency(Number(value ?? 0))} /><Bar dataKey="value" name="GMV" radius={[0, 4, 4, 0]}>{data.map((row, index) => <Cell key={row.name} fill={chartPalette[index % chartPalette.length]} />)}</Bar></BarChart></ResponsiveContainer> : <Empty>No fulfillment data for this period.</Empty>}</CardContent></Card>; }
function ContributionChart({ title, data }: { title: string; data: { name: string; value: number }[] }) { const visibleData = data.filter((item) => item.value > 0); return <Card className="print:border-none print:shadow-none"><CardHeader className="print:p-0 print:pb-2"><CardTitle className="print:text-sm print:uppercase print:tracking-wide">{title}</CardTitle><CardDescription className="print:hidden">Top 10 for the selected filter and period.</CardDescription></CardHeader><CardContent className="print:p-0">{visibleData.length ? <ResponsiveContainer width="100%" height={280}><BarChart data={visibleData} layout="vertical" margin={{ left: 12, right: 12 }}><CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" /><XAxis type="number" tick={{ fill: '#000' }} tickFormatter={(value) => `${Math.round(value / 1000)}k`} /><YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 11, fill: '#000' }} /><Tooltip formatter={(value) => formatCurrency(Number(value ?? 0))} /><Bar dataKey="value" name="PKR" radius={[0, 4, 4, 0]}>{visibleData.map((row, index) => <Cell key={row.name} fill={chartPalette[index % chartPalette.length]} />)}</Bar></BarChart></ResponsiveContainer> : <Empty>No contribution data for this period.</Empty>}</CardContent></Card>; }
function SimpleTable({ headers, rows }: { headers: string[]; rows: string[][] }) { return <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-sm print:text-xs"><thead><tr className="border-b print:border-black text-left text-xs print:text-[10px] print:font-bold print:uppercase text-muted-foreground print:text-black">{headers.map((header) => <th className="p-2 print:px-0 print:py-1" key={header}>{header}</th>)}</tr></thead><tbody className="divide-y print:divide-black/20">{rows.map((row, i) => <tr key={`${row[0]}-${i}`}>{row.map((cell, j) => <td key={j} className={`p-2 print:px-0 print:py-1.5 ${j > 1 ? "tabular-nums" : ""}`}>{cell}</td>)}</tr>)}{rows.length === 0 && <tr><td colSpan={headers.length} className="p-8 text-center text-muted-foreground">No data for this period.</td></tr>}</tbody></table></div>; }
function FinanceSkeleton() { return <div className="space-y-5"><Skeleton className="h-12 w-72" /><Skeleton className="h-10 w-full" /><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-28" />)}</div><Skeleton className="h-96 w-full" /></div>; }

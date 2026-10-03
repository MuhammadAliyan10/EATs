"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { AnalyticsDateRangePicker } from "@/components/shared/analytics-date-range-picker";
import { getRestaurantAnalytics } from "@/server/actions/analytics-reports";
import { conversionRate, formatGrowth } from "@/lib/analytics/metrics";

type Report = Awaited<ReturnType<typeof getRestaurantAnalytics>>;
const n = (value: number) => value.toLocaleString("en-PK");
const dateKey = (date: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);

export function RestaurantAnalyticsClient({ initialReport }: { initialReport: Report }) {
  const [report, setReport] = useState(initialReport);
  const [from, setFrom] = useState(initialReport.filters.from);
  const [to, setTo] = useState(initialReport.filters.to);
  const [busy, setBusy] = useState(false);

  async function apply() {
    if (!from || !to) return;
    setBusy(true);
    try { setReport(await getRestaurantAnalytics({ from, to })); }
    finally { setBusy(false); }
  }

  function applyPreset(days: number) {
    const end = new Date();
    const start = new Date();
    start.setDate(start.getDate() - (days - 1));
    setFrom(dateKey(start));
    setTo(dateKey(end));
  }

  const { kpis } = report;
  const visitToOrder = conversionRate(kpis.orders, kpis.restaurantVisits);
  const returningRate = conversionRate(kpis.returningVisitors, kpis.visitors);
  const cards = [
    ["Restaurant impressions", kpis.restaurantImpressions], ["Unique visitors", kpis.visitors], ["Restaurant visits", kpis.restaurantVisits],
    ["Menu views", kpis.itemViews], ["Added to bucket", kpis.cartAdds], ["Orders", kpis.orders],
    ["Visit to order", visitToOrder === null ? "—" : `${visitToOrder.toFixed(1)}%`],
    ["Average engaged time", `${Math.floor(kpis.averageEngagedSeconds / 60)}m ${kpis.averageEngagedSeconds % 60}s`],
    ["Returning visitors", returningRate === null ? "—" : `${returningRate.toFixed(1)}%`],
  ] as const;

  return <main className="analytics-print-report min-w-0 space-y-5 print:space-y-4 print:p-0">
    <PageHeader heading="Growth Analytics" description={`See how guests discover and order from ${report.restaurantName}.`} className="analytics-screen-header mb-0 border-b border-border pb-4 print:border-b-2 print:border-black print:pb-3">
      <Button variant="outline" onClick={() => window.print()} className="analytics-screen-only"><Download className="mr-2 size-4" />Print / Export</Button>
    </PageHeader>
    <div className="analytics-print-cover hidden border-b-2 border-black pb-3 print:block">
      <div className="flex items-end justify-between gap-6"><div><p className="text-xs font-semibold uppercase tracking-[.18em] text-primary print:text-black">Eats · Restaurant report</p><h1 className="mt-1 text-2xl font-bold tracking-tight">Growth Analytics</h1><p className="mt-1 text-sm text-slate-700">{report.restaurantName}</p></div><div className="text-right text-xs text-slate-700"><p><strong>PERIOD</strong> · {report.filters.from} – {report.filters.to}</p><p className="mt-1"><strong>GENERATED</strong> · {new Intl.DateTimeFormat("en-PK", { dateStyle: "medium", timeZone: "Asia/Karachi" }).format(new Date())}</p></div></div>
    </div>
    <section className="analytics-screen-only flex flex-wrap items-end gap-3 rounded-xl border bg-card p-3">
      <label className="grid gap-1 text-xs text-muted-foreground">Date range<AnalyticsDateRangePicker from={from} to={to} onChange={(nextFrom, nextTo) => { setFrom(nextFrom); setTo(nextTo); }} disabled={busy} /></label>
      <div className="flex flex-wrap items-center gap-1">{[7, 30, 90].map((days) => <Button key={days} type="button" variant="ghost" size="sm" onClick={() => applyPreset(days)} disabled={busy}>{days} days</Button>)}</div>
      <Button onClick={() => void apply()} disabled={!from || !to || busy} className="h-10">{busy ? "Updating…" : "Update report"}</Button>
    </section>
    <section className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 print:grid-cols-3 print:gap-3">{cards.map(([title, value]) => <article key={title} className="analytics-print-card rounded-xl border bg-card p-3 sm:p-4 print:break-inside-avoid print:rounded-none print:bg-white print:p-3"><p className="text-xs leading-snug text-muted-foreground print:text-slate-600">{title}</p><p className="mt-2 text-xl font-bold tabular-nums print:text-black">{typeof value === "number" ? n(value) : value}</p></article>)}</section>
    <section className="analytics-print-card rounded-xl border bg-card p-4 print:break-inside-avoid print:rounded-none print:bg-white"><h2 className="font-semibold">Growth vs previous period</h2><p className="mb-3 text-xs text-muted-foreground">Compared with the immediately preceding period of the same length.</p><div className="grid grid-cols-3 gap-3 text-sm">{[["Visitors", report.growth.visitors], ["Visits", report.growth.visits], ["Orders", report.growth.orders]].map(([label, value]) => <div key={String(label)}><p className="text-muted-foreground">{label}</p><b>{formatGrowth(value as number | null)}</b></div>)}</div></section>
    <section className="grid gap-4 lg:grid-cols-2 print:grid-cols-2 print:gap-3"><article className="analytics-print-card rounded-xl border bg-card p-4 print:break-inside-avoid print:rounded-none print:bg-white"><h2 className="mb-3 font-semibold">Customer journey</h2>{report.funnel.map((row, i) => <div key={row.type} className="flex justify-between border-b py-2 text-sm"><span>{["Saw your restaurant", "Visited your page", "Viewed menu items", "Added to bucket", "Started checkout", "Placed orders"][i]}</span><b>{n(row.count)}</b></div>)}</article><article className="analytics-print-card rounded-xl border bg-card p-4 print:break-inside-avoid print:rounded-none print:bg-white"><h2 className="mb-3 font-semibold">Where guests found you</h2>{report.sources.map((row) => <div key={row.source} className="flex justify-between border-b py-2 text-sm"><span className="capitalize">{row.source.replaceAll("_", " ")}</span><b>{n(row.count)}</b></div>)}{!report.sources.length ? <p className="text-sm text-muted-foreground">No source data in this period.</p> : null}</article></section>
    <section className="grid gap-4 lg:grid-cols-2 print:grid-cols-2 print:gap-3"><article className="analytics-print-card rounded-xl border bg-card p-4 print:break-inside-avoid print:rounded-none print:bg-white"><h2 className="mb-2 font-semibold">Most viewed items</h2>{[...report.items].sort((a, b) => b.views - a.views).slice(0, 10).map((item) => <div key={item.itemId} className="flex justify-between gap-3 border-b py-2 text-sm"><span className="truncate">{item.name}</span><b>{n(item.views)} views</b></div>)}{!report.items.some((item) => item.views) ? <p className="text-sm text-muted-foreground">No menu views recorded yet.</p> : null}</article><article className="analytics-print-card rounded-xl border bg-card p-4 print:break-inside-avoid print:rounded-none print:bg-white"><h2 className="mb-2 font-semibold">Most ordered items</h2>{[...report.items].sort((a, b) => b.orders - a.orders).slice(0, 10).map((item) => <div key={item.itemId} className="flex justify-between gap-3 border-b py-2 text-sm"><span className="truncate">{item.name}</span><b>{n(item.orders)} ordered</b></div>)}{!report.items.some((item) => item.orders) ? <p className="text-sm text-muted-foreground">No attributed item orders recorded yet.</p> : null}</article></section>
    <section className="grid gap-4 lg:grid-cols-2 print:grid-cols-2 print:gap-3"><article className="analytics-print-card rounded-xl border bg-card p-4 print:break-inside-avoid print:rounded-none print:bg-white"><h2 className="mb-2 font-semibold">Highest converting items</h2><p className="mb-2 text-xs text-muted-foreground">Orders divided by item views; items need at least five views.</p>{report.highestConvertingItems.map((item) => <div key={item.itemId} className="flex justify-between gap-3 border-b py-2 text-sm"><span className="truncate">{item.name} <span className="text-muted-foreground">({n(item.orders)} orders / {n(item.views)} views)</span></span><b>{item.conversion?.toFixed(1) ?? "—"}%</b></div>)}{!report.highestConvertingItems.length ? <p className="text-sm text-muted-foreground">More item views are needed to calculate a useful ranking.</p> : null}</article><article className="analytics-print-card rounded-xl border bg-card p-4 print:break-inside-avoid print:rounded-none print:bg-white"><h2 className="mb-2 font-semibold">Device use (tracked events)</h2>{Object.entries(report.devices).map(([device, count]) => <div key={device} className="flex justify-between border-b py-2 text-sm"><span className="capitalize">{device}</span><b>{n(count)}</b></div>)}<h3 className="mb-2 mt-4 font-semibold">Traffic source activity</h3>{report.sources.map((row) => <div key={row.source} className="flex justify-between border-b py-2 text-sm"><span className="capitalize">{row.source}</span><b>{n(row.count)} events</b></div>)}</article></section>
    <p className="text-xs text-muted-foreground print:mt-4 print:border-t print:border-slate-300 print:pt-2 print:text-[9px] print:text-slate-600">Figures are aggregated. Returning visitors use an anonymous first-party ID and a 400-day lookback. Reporting dates use Asia/Karachi.</p>
  </main>;
}

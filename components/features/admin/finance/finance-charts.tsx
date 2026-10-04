"use client";

import { curveMonotoneX } from "@visx/curve";
import { Pie } from "@visx/shape";
import { useId, useState } from "react";
import { Area, AreaChart, ChartTooltip, Grid, Ring, RingCenter, RingChart, XAxis, YAxis } from "@/components/charts";
import { EatsTrendChart } from "@/components/charts/eats-visualizations";
import { eatsChartColors } from "@/components/charts/eats-chart-colors";
import type { DailyRevenue, PaymentBreakdown, FinancialStats } from "@/server/actions/finance";
import { formatCurrency } from "@/lib/utils";

interface FinanceChartsProps {
  dailyRevenue: DailyRevenue[];
  paymentBreakdown: PaymentBreakdown[];
  stats: FinancialStats;
}

function ChartPanel({ title, description, children, className = "" }: { title: string; description: string; children: React.ReactNode; className?: string }) {
  return <section className={`min-w-0 overflow-hidden rounded-xl border bg-card p-5 shadow-sm ${className}`}><div className="mb-4 min-w-0"><h2 className="font-semibold tracking-tight">{title}</h2><p className="mt-1 text-sm text-muted-foreground">{description}</p></div>{children}</section>;
}

const money = (amount: number) => formatCurrency(amount);

export function FinanceCharts({ dailyRevenue, paymentBreakdown, stats }: FinanceChartsProps) {
  const totalCollected = paymentBreakdown.reduce((sum, entry) => sum + entry.collected, 0);
  const gradientPrefix = `finance-payment-${useId().replaceAll(":", "")}`;
  const paymentColors = [eatsChartColors.orders, eatsChartColors.comparison, eatsChartColors.warning];
  const chartData = dailyRevenue.map((point) => ({
    ...point,
    chartDate: new Date(`${point.date}T12:00:00`),
    revenue: point.orderValue,
    netSales: point.netSales,
  }));
  const paymentStatus = [
    { label: "Received by restaurant", value: stats.paidAmount, color: eatsChartColors.orders },
    { label: "Still due from customers", value: stats.unpaidAmount, color: eatsChartColors.warning },
    { label: "With riders, awaiting handover", value: stats.cashWithRiders, color: eatsChartColors.comparison },
  ];
  const trackedPayments = paymentStatus.reduce((sum, item) => sum + item.value, 0);
  return <div className="grid min-w-0 grid-cols-1 gap-5 xl:grid-cols-2">
    <ChartPanel title="Order value by day" description="Daily order totals after discounts, including delivery fees. Hover over a date for the exact amount." className="xl:col-span-2">
      {stats.totalOrders === 0 ? <div className="flex h-64 items-center justify-center rounded-lg bg-muted/30 text-sm text-muted-foreground">No orders in this date range.</div> : <div className="min-w-0 w-full overflow-hidden">
        <AreaChart data={chartData} xDataKey="chartDate" aspectRatio="4 / 1" margin={{ top: 24, right: 34, bottom: 38, left: 66 }} className="max-w-full">
          <Grid horizontal />
          <Area curve={curveMonotoneX} dataKey="revenue" fill="var(--chart-line-primary)" fillOpacity={0.3} stroke={eatsChartColors.revenue} strokeWidth={2} />
          <Area curve={curveMonotoneX} dataKey="netSales" fill="var(--chart-line-secondary)" fillOpacity={0.2} stroke={eatsChartColors.comparison} strokeWidth={1.5} />
          <YAxis numTicks={4} formatValue={(value) => money(Math.round(value))} />
          <XAxis numTicks={Math.min(7, dailyRevenue.length)} />
          <ChartTooltip rows={(point) => [
            { color: eatsChartColors.revenue, label: "Order value", value: money(Number(point.revenue ?? 0)) },
            { color: eatsChartColors.comparison, label: "Net sales", value: money(Number(point.netSales ?? 0)) },
            { color: eatsChartColors.warning, label: "Discounts", value: money(Number(point.discounts ?? 0)) },
          ]} />
        </AreaChart>
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 border-t pt-3 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-2"><i className="size-2.5 rounded-sm" style={{ backgroundColor: eatsChartColors.revenue }} />Order value</span>
          <span className="inline-flex items-center gap-2"><i className="size-2.5 rounded-sm" style={{ backgroundColor: eatsChartColors.comparison }} />Net sales</span>
          <span className="inline-flex items-center gap-2"><i className="size-2.5 rounded-sm" style={{ backgroundColor: eatsChartColors.warning }} />Discounts in tooltip</span>
        </div>
      </div>}
    </ChartPanel>

    <ChartPanel title="Payment status" description="See what reached the restaurant, what customers still owe, and what riders need to hand in.">
      {trackedPayments === 0 ? <div className="flex h-64 items-center justify-center rounded-lg bg-muted/30 text-sm text-muted-foreground">No payments to show in this period.</div> : <PaymentStatusBreakdown data={paymentStatus} total={trackedPayments} />}
    </ChartPanel>

    <ChartPanel title="Money received by method" description="Restaurant receipts from orders marked paid.">
      {paymentBreakdown.length === 0 || totalCollected === 0 ? <div className="flex h-64 items-center justify-center rounded-lg bg-muted/30 text-sm text-muted-foreground">No payments recorded in this period.</div> : <div className="flex min-w-0 flex-col items-center gap-5 sm:flex-row sm:justify-start">
        <PaymentMethodPie data={paymentBreakdown} total={totalCollected} gradientPrefix={gradientPrefix} />
        <ul className="grid w-full min-w-0 flex-1 gap-2">
          {paymentBreakdown.map((entry, index) => <li key={entry.method} className="flex min-w-0 items-center justify-between gap-3 rounded-lg border bg-background px-3 py-2.5">
            <span className="inline-flex min-w-0 items-center gap-2"><span className="size-3 shrink-0 rounded-full" style={{ backgroundColor: paymentColors[index % paymentColors.length] }} /><span className="truncate text-sm font-medium">{entry.method}</span></span>
            <span className="shrink-0 text-right"><span className="block text-sm font-semibold tabular-nums">{money(entry.collected)}</span><span className="block text-xs text-muted-foreground">{entry.count.toLocaleString()} {entry.count === 1 ? "payment" : "payments"}</span></span>
          </li>)}
        </ul>
      </div>}
    </ChartPanel>

    <ChartPanel title="Discounts given by day" description="See how much was taken off order totals each day." className="xl:col-span-2">
      {stats.totalDiscounts === 0 ? <div className="flex h-56 items-center justify-center rounded-lg bg-muted/30 text-sm text-muted-foreground">No discounts in this date range.</div> : <div className="min-w-0 w-full overflow-hidden"><EatsTrendChart data={dailyRevenue} xKey="date" area series={[{ key: "discounts", label: "Discounts", color: eatsChartColors.warning, format: money }]} emptyMessage="No discounts in this date range." /></div>}
    </ChartPanel>
  </div>;
}

function PaymentStatusBreakdown({ data, total }: { data: { label: string; value: number; color: string }[]; total: number }) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const chartData = data.map((item) => ({ ...item, maxValue: total }));

  return <div className="grid min-w-0 items-center gap-4 sm:grid-cols-[minmax(150px,0.8fr)_minmax(0,1.2fr)]">
    <div className="mx-auto size-[180px] max-w-full" onMouseLeave={() => setHoveredIndex(null)}>
      <RingChart data={chartData} size={180} baseInnerRadius={37} strokeWidth={11} ringGap={4} hoveredIndex={hoveredIndex} onHoverChange={setHoveredIndex}>
        {chartData.map((item, index) => <Ring key={item.label} index={index} color={item.color} showGlow={false} />)}
        <RingCenter defaultLabel="Total" prefix="Rs " />
      </RingChart>
    </div>
    <ul className="min-w-0 divide-y rounded-lg border bg-background px-3">
      {chartData.map((item, index) => {
        const selected = hoveredIndex === index;
        const dimmed = hoveredIndex !== null && !selected;
        return <li key={item.label}>
          <button type="button" className={`flex w-full min-w-0 items-start gap-2.5 py-3 text-left transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${dimmed ? "opacity-50" : ""}`} onMouseEnter={() => setHoveredIndex(index)} onMouseLeave={() => setHoveredIndex(null)} onFocus={() => setHoveredIndex(index)} onBlur={() => setHoveredIndex(null)} aria-pressed={selected}>
            <span className="mt-1 size-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.color }} />
            <span className="min-w-0 flex-1">
              <span className="block break-words text-xs leading-4 text-muted-foreground">{item.label}</span>
              <span className="mt-1 flex items-baseline justify-between gap-2"><span className="min-w-0 truncate text-sm font-semibold tabular-nums">{money(item.value)}</span><span className="shrink-0 text-xs font-medium tabular-nums text-muted-foreground">{Math.round(item.value / total * 100)}%</span></span>
            </span>
          </button>
        </li>;
      })}
    </ul>
  </div>;
}

function PaymentMethodPie({ data, total, gradientPrefix }: { data: PaymentBreakdown[]; total: number; gradientPrefix: string }) {
  const pieData = data.filter((entry) => entry.collected > 0);
  return <div className="relative size-[200px] max-w-full shrink-0" aria-label="Money received by payment method">
    <svg className="size-full overflow-visible" role="img" viewBox="0 0 200 200">
      <defs>
        <radialGradient id={`${gradientPrefix}-1`}><stop offset="0%" stopColor="#0ea5e9" /><stop offset="100%" stopColor="#06b6d4" /></radialGradient>
        <radialGradient id={`${gradientPrefix}-2`}><stop offset="0%" stopColor="#a855f7" /><stop offset="100%" stopColor="#ec4899" /></radialGradient>
        <radialGradient id={`${gradientPrefix}-3`}><stop offset="0%" stopColor="#f59e0b" /><stop offset="100%" stopColor="#ef4444" /></radialGradient>
      </defs>
      <Pie data={pieData} pieValue={(item) => item.collected} outerRadius={94} innerRadius={58} padAngle={0.025} cornerRadius={3}>
        {({ arcs, path }) => arcs.map((arc, index) => <path
          key={arc.data.method}
          d={path(arc) ?? ""}
          fill={`url(#${gradientPrefix}-${(index % 3) + 1})`}
          stroke="var(--card)"
          strokeWidth={2}
          transform="translate(100 100)"
        />)}
      </Pie>
    </svg>
    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
      <span className="text-xs text-muted-foreground">Received</span>
      <span className="max-w-[120px] truncate text-base font-semibold tabular-nums">{money(total)}</span>
    </div>
  </div>;
}

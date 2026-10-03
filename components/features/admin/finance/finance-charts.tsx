"use client";

import { EatsBarChart, EatsRingChart, EatsTrendChart } from "@/components/charts/eats-visualizations";
import { eatsChartColors } from "@/components/charts/eats-chart-colors";
import type { DailyRevenue, PaymentBreakdown, FinancialStats } from "@/server/actions/finance";
import { formatCurrency } from "@/lib/utils";

interface FinanceChartsProps {
  dailyRevenue: DailyRevenue[];
  paymentBreakdown: PaymentBreakdown[];
  stats: FinancialStats;
}

function ChartPanel({ title, description, children, className = "" }: { title: string; description: string; children: React.ReactNode; className?: string }) {
  return <section className={`min-w-0 rounded-xl border bg-card p-5 shadow-sm ${className}`}><div className="mb-4"><h2 className="font-semibold tracking-tight">{title}</h2><p className="mt-1 text-sm text-muted-foreground">{description}</p></div>{children}</section>;
}

const money = (amount: number) => formatCurrency(amount);

export function FinanceCharts({ dailyRevenue, paymentBreakdown, stats }: FinanceChartsProps) {
  const totalCollected = paymentBreakdown.reduce((sum, entry) => sum + entry.collected, 0);
  const paymentStatus = [
    { label: "Received by restaurant", value: stats.paidAmount, color: eatsChartColors.orders },
    { label: "Still due from customers", value: stats.unpaidAmount, color: eatsChartColors.warning },
    { label: "With riders, awaiting handover", value: stats.cashWithRiders, color: eatsChartColors.comparison },
  ];
  const trackedPayments = paymentStatus.reduce((sum, item) => sum + item.value, 0);
  return <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
    <ChartPanel title="Order value by day" description="Daily order totals after discounts, including delivery fees. Hover over a date for the exact amount." className="xl:col-span-2">
      {stats.totalOrders === 0 ? <div className="flex h-64 items-center justify-center rounded-lg bg-muted/30 text-sm text-muted-foreground">No orders in this date range.</div> : <EatsTrendChart data={dailyRevenue} xKey="date" area series={[{ key: "orderValue", label: "Order value", color: eatsChartColors.revenue, format: money }]} emptyMessage="No order values in this date range." />}
    </ChartPanel>

    <ChartPanel title="Payment status" description="See what reached the restaurant, what customers still owe, and what riders need to hand in.">
      {trackedPayments === 0 ? <div className="flex h-64 items-center justify-center rounded-lg bg-muted/30 text-sm text-muted-foreground">No payments to show in this period.</div> : <div className="grid items-center gap-4 sm:grid-cols-[minmax(180px,1fr)_minmax(160px,1fr)]">
        <div className="mx-auto w-full max-w-[330px]"><EatsRingChart data={paymentStatus} emptyMessage="No payment status data." /></div>
        <div className="space-y-4">{paymentStatus.map((item) => { const share = item.value / trackedPayments * 100; return <div key={item.label} className="flex items-start gap-2.5"><span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.color }} /><div className="min-w-0 flex-1"><div className="flex items-center justify-between gap-2 text-sm"><span className="text-muted-foreground">{item.label}</span><span className="shrink-0 font-semibold tabular-nums">{Math.round(share)}%</span></div><p className="mt-0.5 font-semibold tabular-nums">{money(item.value)}</p></div></div>; })}</div>
      </div>}
    </ChartPanel>

    <ChartPanel title="Discounts given by day" description="See how much was taken off order totals each day.">
      {stats.totalDiscounts === 0 ? <div className="flex h-56 items-center justify-center rounded-lg bg-muted/30 text-sm text-muted-foreground">No discounts in this date range.</div> : <EatsTrendChart data={dailyRevenue} xKey="date" area series={[{ key: "discounts", label: "Discounts", color: eatsChartColors.warning, format: money }]} emptyMessage="No discounts in this date range." />}
    </ChartPanel>

    <ChartPanel title="Money received by method" description="Restaurant receipts from orders marked paid." className="xl:col-span-2">
      {paymentBreakdown.length === 0 || totalCollected === 0 ? <div className="flex h-64 items-center justify-center rounded-lg bg-muted/30 text-sm text-muted-foreground">No payments recorded in this period.</div> : <EatsBarChart data={paymentBreakdown} categoryKey="method" valueKey="collected" label="Money received" color={eatsChartColors.orders} formatValue={money} emptyMessage="No payments recorded in this period." />}
    </ChartPanel>
  </div>;
}

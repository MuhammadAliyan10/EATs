"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EatsTrendChart } from "@/components/charts/eats-visualizations";
import { eatsChartColors } from "@/components/charts/eats-chart-colors";
import type { WeeklyRevenuePoint } from "@/types/analytics";
import { formatCurrency } from "@/lib/utils";

interface RevenueChartProps { data: WeeklyRevenuePoint[] }

export function RevenueChart({ data }: RevenueChartProps) {
  const total = data.reduce((sum, point) => sum + point.revenue, 0);
  const bestDay = data.reduce<WeeklyRevenuePoint | null>((best, point) => !best || point.revenue > best.revenue ? point : best, null);
  const totalOrders = data.reduce((sum, point) => sum + point.orders, 0);
  const activeDays = data.filter((point) => point.revenue > 0).length;

  return (
    <Card className="h-full overflow-hidden border-0 shadow-sm ring-1 ring-border/70">
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><CardTitle>Order value this week</CardTitle><CardDescription>Daily order totals for the last 7 days, excluding cancelled and rejected orders.</CardDescription></div>
          <div className="rounded-xl bg-indigo-50 px-3 py-2 text-right dark:bg-indigo-950/40"><p className="text-xs text-muted-foreground">7-day order value</p><p className="font-bold text-indigo-700 dark:text-indigo-300">{formatCurrency(total)}</p></div>
        </div>
      </CardHeader>
      <CardContent className="pt-2">
        {totalOrders === 0 ? <div className="flex h-[250px] items-center justify-center text-sm text-muted-foreground">No orders this week yet. They will show here as orders arrive.</div> : (
          <EatsTrendChart data={data} xKey="date" area emptyMessage="No order value recorded this week." series={[{ key: "revenue", label: "Order value", color: eatsChartColors.revenue, format: formatCurrency }]} />
        )}
        {totalOrders > 0 && <div className="mt-3 rounded-xl bg-cyan-50/70 px-3 pt-3 dark:bg-cyan-950/20">
          <p className="px-1 text-xs font-medium text-cyan-900 dark:text-cyan-100">Orders each day</p>
          <EatsTrendChart data={data} xKey="date" series={[{ key: "orders", label: "Orders", color: eatsChartColors.orders }]} emptyMessage="No orders recorded this week." />
        </div>}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs text-muted-foreground">
          <span>{totalOrders.toLocaleString()} orders across {activeDays} {activeDays === 1 ? "day" : "days"}</span>
          {bestDay && bestDay.revenue > 0 && <span>Best day: <strong className="font-semibold text-foreground">{bestDay.date}</strong> · {formatCurrency(bestDay.revenue)}</span>}
        </div>
      </CardContent>
    </Card>
  );
}

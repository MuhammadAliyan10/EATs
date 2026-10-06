"use client";

import { curveMonotoneX } from "@visx/curve";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Area, AreaChart, ChartTooltip, Grid, XAxis, YAxis } from "@/components/charts";
import type { WeeklyRevenuePoint } from "@/types/analytics";
import { formatCurrency } from "@/lib/utils";

interface RevenueChartProps { data: WeeklyRevenuePoint[] }

export function RevenueChart({ data }: RevenueChartProps) {
  const total = data.reduce((sum, point) => sum + point.revenue, 0);
  const bestDay = data.reduce<WeeklyRevenuePoint | null>((best, point) => !best || point.revenue > best.revenue ? point : best, null);
  const totalOrders = data.reduce((sum, point) => sum + point.orders, 0);
  const activeDays = data.filter((point) => point.revenue > 0).length;
  const today = new Date();
  const chartData = data.map((point, index) => ({
    ...point,
    chartDate: new Date(today.getFullYear(), today.getMonth(), today.getDate() - (data.length - 1 - index), 12),
  }));

  return (
    <Card className="flex h-full flex-col overflow-hidden border-0 shadow-sm ring-1 ring-border/70">
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><CardTitle>Order value this week</CardTitle><CardDescription>Daily order totals for the last 7 days, excluding cancelled and rejected orders.</CardDescription></div>
          <div className="rounded-xl bg-indigo-50 px-3 py-2 text-right dark:bg-indigo-950/40"><p className="text-xs text-muted-foreground">7-day order value</p><p className="font-bold text-indigo-700 dark:text-indigo-300">{formatCurrency(total)}</p></div>
        </div>
      </CardHeader>
      <CardContent className="flex min-h-0 flex-1 flex-col pt-2">
        {totalOrders === 0 ? <div className="flex min-h-[280px] flex-1 items-center justify-center text-sm text-muted-foreground">No orders this week yet. They will show here as orders arrive.</div> : (
          <div className="min-h-[280px] w-full flex-1">
            <AreaChart data={chartData} xDataKey="chartDate" aspectRatio="auto" style={{ height: "100%", aspectRatio: "auto" }} margin={{ top: 24, right: 34, bottom: 34, left: 54 }}>
              <Grid horizontal />
              <Area dataKey="revenue" curve={curveMonotoneX} fill="var(--chart-line-primary)" fillOpacity={0.3} stroke="var(--chart-line-primary)" strokeWidth={2} />
              <YAxis numTicks={4} formatValue={(value) => formatCurrency(Math.round(value))} />
              <XAxis numTicks={7} />
              <ChartTooltip rows={(point) => [{ color: "var(--chart-line-primary)", label: "Order value", value: formatCurrency(Number(point.revenue ?? 0)) }, { color: "var(--chart-line-secondary)", label: "Orders", value: Number(point.orders ?? 0).toLocaleString() }]} />
            </AreaChart>
          </div>
        )}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs text-muted-foreground">
          <span>{totalOrders.toLocaleString()} orders across {activeDays} {activeDays === 1 ? "day" : "days"}</span>
          {bestDay && bestDay.revenue > 0 && <span>Best day: <strong className="font-semibold text-foreground">{bestDay.date}</strong> · {formatCurrency(bestDay.revenue)}</span>}
        </div>
      </CardContent>
    </Card>
  );
}

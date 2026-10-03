"use client";

import { ChartTooltip, ComposedChart, Grid, Line, SeriesBar, XAxis, YAxis } from "@/components/charts";
import { eatsChartColors } from "@/components/charts/eats-chart-colors";
import { formatCurrency } from "@/lib/utils";

type Point = { date: string; label: string; orders: number; platformRevenue: number };

export function GmvChart({ data }: { data: Point[] }) {
  const hasData = data.some((point) => point.orders > 0 || point.platformRevenue > 0);

  if (!hasData) {
    return <div className="flex h-[250px] items-center justify-center rounded-md bg-muted/20 text-sm text-muted-foreground">No orders or platform revenue in the last 14 days.</div>;
  }

  return (
    <div role="img" aria-label="Orders and platform-earned revenue over the last 14 days" className="space-y-2">
      <div className="h-[260px] w-full">
        <ComposedChart data={data} xDataKey="date" aspectRatio="2 / 1" margin={{ top: 12, right: 42, bottom: 30, left: 42 }} maxBarSize={22}>
          <Grid horizontal />
          <SeriesBar dataKey="orders" fill={eatsChartColors.orders} radius={3} />
          <Line dataKey="platformRevenue" stroke={eatsChartColors.revenue} yAxisId="revenue" />
          <YAxis yAxisId="left" numTicks={4} formatValue={(value) => Math.round(value).toLocaleString("en-PK")} />
          <YAxis yAxisId="revenue" orientation="right" numTicks={4} formatValue={(value) => value >= 1000 ? `${Math.round(value / 1000)}k` : String(Math.round(value))} />
          <XAxis numTicks={6} />
          <ChartTooltip showCrosshair={false} rows={(point) => [
            { color: eatsChartColors.orders, label: "Orders", value: Number(point.orders ?? 0) },
            { color: eatsChartColors.revenue, label: "Platform revenue", value: formatCurrency(Number(point.platformRevenue ?? 0)) },
          ]} />
        </ComposedChart>
      </div>
      <div className="flex justify-center gap-5 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-2"><span className="size-2.5 rounded-sm" style={{ background: eatsChartColors.orders }} />Orders</span>
        <span className="inline-flex items-center gap-2"><span className="h-0.5 w-4" style={{ background: eatsChartColors.revenue }} />Platform revenue</span>
      </div>
    </div>
  );
}

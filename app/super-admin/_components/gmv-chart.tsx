"use client";

import { curveMonotoneX } from "@visx/curve";
import { Area, AreaChart, ChartTooltip, Grid, XAxis, YAxis } from "@/components/charts";
import { formatCurrency } from "@/lib/utils";

type Point = { date: string; label: string; orders: number; platformRevenue: number };

export function GmvChart({ data }: { data: Point[] }) {
  const hasData = data.some((point) => point.orders > 0 || point.platformRevenue > 0);
  const chartData = data.map((point) => ({
    ...point,
    chartDate: new Date(`${point.date}T12:00:00`),
  }));

  if (!hasData) {
    return <div className="flex h-[320px] items-center justify-center rounded-md bg-muted/20 text-sm text-muted-foreground">No orders or subscription revenue in the last 14 days.</div>;
  }

  return (
    <div className="min-w-0 space-y-2">
      <div className="h-[320px] min-w-0 w-full overflow-hidden">
        <AreaChart data={chartData} xDataKey="chartDate" aspectRatio="auto" style={{ height: "100%", aspectRatio: "auto" }} margin={{ top: 18, right: 66, bottom: 34, left: 50 }} className="max-w-full">
          <Grid horizontal />
          <Area dataKey="platformRevenue" yAxisId="revenue" curve={curveMonotoneX} fill="var(--chart-line-primary)" fillOpacity={0.3} stroke="var(--chart-line-primary)" strokeWidth={2} />
          <Area dataKey="orders" yAxisId="orders" curve={curveMonotoneX} fill="var(--chart-line-secondary)" fillOpacity={0.2} stroke="var(--chart-line-secondary)" strokeWidth={1.5} />
          <YAxis yAxisId="orders" numTicks={4} formatValue={(value) => Math.round(value).toLocaleString("en-PK")} />
          <YAxis yAxisId="revenue" orientation="right" numTicks={4} formatValue={(value) => value >= 1000 ? `${Math.round(value / 1000)}k` : String(Math.round(value))} />
          <XAxis numTicks={7} />
          <ChartTooltip showCrosshair={false} rows={(point) => [
            { color: "var(--chart-line-secondary)", label: "Orders", value: Number(point.orders ?? 0) },
            { color: "var(--chart-line-primary)", label: "Subscription revenue", value: formatCurrency(Number(point.platformRevenue ?? 0)) },
          ]} />
        </AreaChart>
      </div>
      <div className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-2"><span className="size-2.5 rounded-sm bg-[var(--chart-line-secondary)]" />Orders</span>
        <span className="inline-flex items-center gap-2"><span className="size-2.5 rounded-sm bg-[var(--chart-line-primary)]" />Subscription revenue</span>
      </div>
    </div>
  );
}

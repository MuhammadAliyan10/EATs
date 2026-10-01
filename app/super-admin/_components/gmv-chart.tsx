"use client";

import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatCurrency } from "@/lib/utils";
import { ChartContainer } from "@/components/ui/chart";

const chartConfig = {
  orders: { label: "Orders", color: "#f97316" },
  platformRevenue: { label: "Platform revenue", color: "#059669" },
};

type Point = { date: string; label: string; orders: number; platformRevenue: number };

export function GmvChart({ data }: { data: Point[] }) {
  const hasData = data.some((point) => point.orders > 0 || point.platformRevenue > 0);

  if (!hasData) {
    return <div className="flex h-[250px] items-center justify-center rounded-md bg-muted/20 text-sm text-muted-foreground">No orders or platform revenue in the last 14 days.</div>;
  }

  return (
    <div role="img" aria-label="Orders and platform-earned revenue over the last 14 days">
      <ChartContainer config={chartConfig} className="h-[260px] w-full">
        <ComposedChart data={data} margin={{ top: 8, right: 2, bottom: 0, left: -18 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} minTickGap={18} tick={{ fontSize: 11 }} />
          <YAxis yAxisId="orders" tickLine={false} axisLine={false} allowDecimals={false} width={34} tick={{ fontSize: 10 }} />
          <YAxis yAxisId="revenue" orientation="right" tickLine={false} axisLine={false} width={44} tickFormatter={(value: number) => value >= 1000 ? `${Math.round(value / 1000)}k` : String(value)} tick={{ fontSize: 10 }} />
          <Tooltip
            cursor={{ fill: "hsl(var(--muted) / 0.35)" }}
            contentStyle={{ borderRadius: 10, borderColor: "hsl(var(--border))", fontSize: 12 }}
            labelStyle={{ color: "hsl(var(--foreground))", fontWeight: 600, marginBottom: 4 }}
            formatter={(value, name) => name === "platformRevenue" ? [formatCurrency(Number(value)), "Platform revenue"] : [Number(value), "Orders"]}
            labelFormatter={(_, payload) => payload?.[0]?.payload?.date ?? ""}
          />
          <Bar yAxisId="orders" dataKey="orders" name="orders" fill="var(--color-orders)" radius={[3, 3, 0, 0]} maxBarSize={24} />
          <Line yAxisId="revenue" dataKey="platformRevenue" name="platformRevenue" type="monotone" stroke="var(--color-platformRevenue)" strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} />
        </ComposedChart>
      </ChartContainer>
      <div className="mt-3 flex justify-center gap-5 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-2"><span className="size-2.5 rounded-sm bg-orange-500" />Orders</span>
        <span className="inline-flex items-center gap-2"><span className="h-0.5 w-4 bg-emerald-600" />Platform revenue</span>
      </div>
    </div>
  );
}

"use client";

import { Bar, BarChart, CartesianGrid, XAxis, YAxis, ResponsiveContainer, Line, ComposedChart, Tooltip } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";

const chartConfig = {
  gmv: {
    label: "GMV (Rs)",
    color: "hsl(var(--primary))",
  },
  orders: {
    label: "Orders",
    color: "hsl(142 71% 45%)",
  },
};

export function GmvChart({ data }: { data: { date: string; gmv: number; orders?: number }[] }) {
  return (
    <ChartContainer config={chartConfig} className="h-[280px] w-full mt-2">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} barCategoryGap="30%">
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--muted-foreground)/0.15)" />
          <XAxis
            dataKey="date"
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
          />
          <YAxis
            yAxisId="gmv"
            orientation="left"
            tickLine={false}
            axisLine={false}
            tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`}
            tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
            width={40}
          />
          <YAxis
            yAxisId="orders"
            orientation="right"
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
            width={30}
          />
          <ChartTooltip
            cursor={{ fill: "hsl(var(--muted)/0.5)" }}
            content={<ChartTooltipContent indicator="dot" />}
          />
          <Bar
            yAxisId="gmv"
            dataKey="gmv"
            fill="var(--color-gmv)"
            radius={[4, 4, 0, 0]}
            maxBarSize={44}
          />
          <Line
            yAxisId="orders"
            type="monotone"
            dataKey="orders"
            stroke="var(--color-orders)"
            strokeWidth={2}
            dot={{ r: 3, fill: "var(--color-orders)" }}
            activeDot={{ r: 5 }}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartContainer>
  );
}

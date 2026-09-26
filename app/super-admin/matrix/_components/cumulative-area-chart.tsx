"use client";

import { Area, AreaChart, CartesianGrid, XAxis, YAxis, ResponsiveContainer } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";

export function CumulativeAreaChart({ data }: { data: { month: string; cumulativeGmv: number; cumulativeRevenue: number }[] }) {
  const chartConfig = {
    cumulativeGmv: {
      label: "Total GMV (Cum.)",
      color: "#3b82f6", // Vibrant Blue
    },
    cumulativeRevenue: {
      label: "Total Revenue (Cum.)",
      color: "#f97316", // Vibrant Orange
    },
  };

  return (
    <ChartContainer config={chartConfig} className="h-[300px] w-full mt-4">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data}>
          <defs>
            <linearGradient id="colorGmv" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="var(--color-cumulativeGmv)" stopOpacity={0.8}/>
              <stop offset="95%" stopColor="var(--color-cumulativeGmv)" stopOpacity={0}/>
            </linearGradient>
            <linearGradient id="colorRev" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="var(--color-cumulativeRevenue)" stopOpacity={0.8}/>
              <stop offset="95%" stopColor="var(--color-cumulativeRevenue)" stopOpacity={0}/>
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--muted-foreground)/0.2)" />
          <XAxis 
            dataKey="month" 
            tickLine={false}
            axisLine={false}
            className="text-xs font-medium text-muted-foreground"
          />
          <YAxis 
            tickLine={false}
            axisLine={false}
            tickFormatter={(value) => `Rs ${value.toLocaleString()}`}
            className="text-xs font-medium text-muted-foreground"
            width={70}
          />
          <ChartTooltip cursor={false} content={<ChartTooltipContent indicator="dot" />} />
          <Area type="monotone" dataKey="cumulativeGmv" stroke="var(--color-cumulativeGmv)" fillOpacity={1} fill="url(#colorGmv)" />
          <Area type="monotone" dataKey="cumulativeRevenue" stroke="var(--color-cumulativeRevenue)" fillOpacity={1} fill="url(#colorRev)" />
        </AreaChart>
      </ResponsiveContainer>
    </ChartContainer>
  );
}

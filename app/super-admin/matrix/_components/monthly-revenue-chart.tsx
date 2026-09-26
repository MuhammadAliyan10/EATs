"use client";

import { Bar, ComposedChart, Line, CartesianGrid, XAxis, YAxis, ResponsiveContainer } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";

export function MonthlyRevenueChart({ data }: { data: { month: string; gmv: number; revenue: number }[] }) {
  const chartConfig = {
    gmv: {
      label: "Gross GMV",
      color: "#3b82f6", // Vibrant Blue
    },
    revenue: {
      label: "Platform Revenue",
      color: "#f97316", // Vibrant Orange
    },
  };

  return (
    <ChartContainer config={chartConfig} className="h-[300px] w-full mt-4">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--muted-foreground)/0.2)" />
          <XAxis 
            dataKey="month" 
            tickLine={false}
            axisLine={false}
            className="text-xs font-medium text-muted-foreground"
          />
          <YAxis 
            yAxisId="left"
            tickLine={false}
            axisLine={false}
            tickFormatter={(value) => `Rs ${value.toLocaleString()}`}
            className="text-xs font-medium text-muted-foreground"
            width={70}
          />
          <YAxis 
            yAxisId="right"
            orientation="right"
            tickLine={false}
            axisLine={false}
            tickFormatter={(value) => `Rs ${value.toLocaleString()}`}
            className="text-xs font-medium text-muted-foreground"
            width={70}
          />
          <ChartTooltip cursor={false} content={<ChartTooltipContent indicator="dashed" />} />
          <Bar yAxisId="left" dataKey="gmv" fill="var(--color-gmv)" radius={[4, 4, 0, 0]} maxBarSize={40} />
          <Line 
            yAxisId="right" 
            type="monotone" 
            dataKey="revenue" 
            stroke="var(--color-revenue)" 
            strokeWidth={3} 
            dot={{ r: 4, fill: "var(--color-revenue)", strokeWidth: 0 }} 
            activeDot={{ r: 6 }} 
          />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartContainer>
  );
}

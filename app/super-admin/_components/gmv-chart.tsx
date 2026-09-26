"use client";

import { Bar, BarChart, CartesianGrid, XAxis, YAxis, ResponsiveContainer } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";

export function GmvChart({ data }: { data: { date: string; gmv: number }[] }) {
  const chartConfig = {
    gmv: {
      label: "Gross GMV",
      color: "hsl(var(--primary))",
    },
  };

  return (
    <ChartContainer config={chartConfig} className="h-[300px] w-full mt-4">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--muted-foreground)/0.2)" />
          <XAxis 
            dataKey="date" 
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
          <ChartTooltip cursor={false} content={<ChartTooltipContent indicator="dashed" />} />
          <Bar dataKey="gmv" fill="var(--color-gmv)" radius={[4, 4, 0, 0]} maxBarSize={50} />
        </BarChart>
      </ResponsiveContainer>
    </ChartContainer>
  );
}

"use client";

import { Bar, BarChart, CartesianGrid, XAxis, YAxis, ResponsiveContainer } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";

export function TenantGrowthChart({ data }: { data: { month: string; onboarded: number }[] }) {
  const chartConfig = {
    onboarded: {
      label: "New Tenants",
      color: "#f59e0b", // Vibrant Amber
    },
  };

  return (
    <ChartContainer config={chartConfig} className="h-[300px] w-full mt-4">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data}>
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
            className="text-xs font-medium text-muted-foreground"
            width={40}
            allowDecimals={false}
          />
          <ChartTooltip cursor={false} content={<ChartTooltipContent indicator="dashed" />} />
          <Bar dataKey="onboarded" fill="var(--color-onboarded)" radius={[4, 4, 0, 0]} maxBarSize={40} />
        </BarChart>
      </ResponsiveContainer>
    </ChartContainer>
  );
}

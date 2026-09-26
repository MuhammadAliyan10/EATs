"use client";

import { Bar, BarChart, CartesianGrid, XAxis, YAxis, ResponsiveContainer } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";

export function TopTenantsChart({ data }: { data: { name: string; gmv: number }[] }) {
  const chartConfig = {
    gmv: {
      label: "Total GMV",
      color: "#10b981", // Vibrant Emerald
    },
  };

  return (
    <ChartContainer config={chartConfig} className="h-[300px] w-full mt-4">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ left: 20 }}>
          <CartesianGrid strokeDasharray="3 3" horizontal={true} vertical={false} stroke="hsl(var(--muted-foreground)/0.2)" />
          <XAxis 
            type="number"
            tickLine={false}
            axisLine={false}
            tickFormatter={(value) => `Rs ${value.toLocaleString()}`}
            className="text-xs font-medium text-muted-foreground"
          />
          <YAxis 
            type="category"
            dataKey="name"
            tickLine={false}
            axisLine={false}
            className="text-xs font-medium text-muted-foreground"
            width={100}
          />
          <ChartTooltip cursor={false} content={<ChartTooltipContent indicator="dashed" />} />
          <Bar dataKey="gmv" fill="var(--color-gmv)" radius={[0, 4, 4, 0]} barSize={24} />
        </BarChart>
      </ResponsiveContainer>
    </ChartContainer>
  );
}

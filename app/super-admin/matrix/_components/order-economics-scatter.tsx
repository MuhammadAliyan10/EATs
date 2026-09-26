"use client";

import { Scatter, ScatterChart, CartesianGrid, XAxis, YAxis, ResponsiveContainer, ZAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";

export function OrderEconomicsScatter({ data }: { data: { distance: number; fee: number; value: number }[] }) {
  const chartConfig = {
    fee: {
      label: "Delivery Fee",
      color: "#10b981", // Vibrant Emerald
    },
    distance: {
      label: "Distance (km)",
    },
    value: {
      label: "Order Value (Rs)",
    }
  };

  return (
    <ChartContainer config={chartConfig} className="h-[300px] w-full mt-4">
      <ResponsiveContainer width="100%" height="100%">
        <ScatterChart>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--muted-foreground)/0.2)" />
          <XAxis 
            type="number" 
            dataKey="distance" 
            name="Distance" 
            unit="km" 
            tickLine={false}
            axisLine={false}
            className="text-xs font-medium text-muted-foreground"
          />
          <YAxis 
            type="number" 
            dataKey="fee" 
            name="Fee" 
            unit=" Rs"
            tickLine={false}
            axisLine={false}
            className="text-xs font-medium text-muted-foreground"
            width={50}
          />
          <ZAxis type="number" dataKey="value" range={[50, 400]} name="Order Value" />
          <ChartTooltip cursor={{ strokeDasharray: '3 3' }} content={<ChartTooltipContent indicator="dashed" />} />
          <Scatter name="Economics" data={data} fill="var(--color-fee)" fillOpacity={0.6} />
        </ScatterChart>
      </ResponsiveContainer>
    </ChartContainer>
  );
}

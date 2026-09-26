"use client";

import { PolarAngleAxis, PolarGrid, Radar, RadarChart, ResponsiveContainer, PolarRadiusAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";

export function PlatformHealthRadar({ data }: { data: { metric: string; value: number }[] }) {
  const chartConfig = {
    value: {
      label: "Health Score",
      color: "#8b5cf6", // Vibrant Violet
    },
  };

  return (
    <ChartContainer config={chartConfig} className="h-[300px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <RadarChart cx="50%" cy="50%" outerRadius="80%" data={data}>
          <PolarGrid stroke="hsl(var(--muted-foreground)/0.3)" />
          <PolarAngleAxis dataKey="metric" className="text-xs fill-muted-foreground font-medium" />
          <PolarRadiusAxis angle={30} domain={[0, 100]} tick={false} axisLine={false} />
          <Radar name="Platform Health" dataKey="value" stroke="var(--color-value)" fill="var(--color-value)" fillOpacity={0.6} />
          <ChartTooltip content={<ChartTooltipContent indicator="dashed" />} />
        </RadarChart>
      </ResponsiveContainer>
    </ChartContainer>
  );
}

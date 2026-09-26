"use client";

import { useQuery } from "@tanstack/react-query";
import { getPlatformRevenueStats } from "@/server/actions/super-admin/finance";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { formatCurrency } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { 
  AreaChart, 
  Area, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  BarChart,
  Bar
} from "recharts";
import { format, parseISO } from "date-fns";
import { DollarSign, TrendingUp, Calendar, Clock } from "lucide-react";
import { ChartContainer, ChartTooltipContent } from "@/components/ui/chart";

const chartConfig = {
  revenue: {
    label: "Platform Revenue",
    color: "#10b981", // Emerald 500 for money
  },
};

export function FinanceClient() {
  const { data, isLoading } = useQuery({
    queryKey: ["super-admin", "finance", "revenue"],
    queryFn: () => getPlatformRevenueStats(),
    staleTime: 5 * 60 * 1000,
  });

  if (isLoading) {
    return <FinanceSkeleton />;
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      <PageHeader 
        heading="Platform Revenue" 
        description="Monitor commissions, fixed fees, and total SaaS ledger earnings."
      />

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Today's Revenue</CardTitle>
            <Clock className="h-4 w-4 text-emerald-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatCurrency(data.todayRevenue)}</div>
            <p className="text-xs text-zinc-500 mt-1">Platform cuts collected today</p>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">This Week</CardTitle>
            <Calendar className="h-4 w-4 text-emerald-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatCurrency(data.weekRevenue)}</div>
            <p className="text-xs text-zinc-500 mt-1">Rolling weekly cuts</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">This Month</CardTitle>
            <TrendingUp className="h-4 w-4 text-emerald-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatCurrency(data.monthRevenue)}</div>
            <p className="text-xs text-zinc-500 mt-1">Total revenue this month</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Last 90 Days</CardTitle>
            <DollarSign className="h-4 w-4 text-emerald-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-emerald-600">{formatCurrency(data.total90DayRevenue)}</div>
            <p className="text-xs text-zinc-500 mt-1">Gross platform earnings</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 md:grid-cols-7">
        <Card className="md:col-span-4">
          <CardHeader>
            <CardTitle>Revenue Timeline (Last 30 Days)</CardTitle>
            <CardDescription>Daily platform earnings from commissions and fees</CardDescription>
          </CardHeader>
          <CardContent className="px-2">
            <ChartContainer config={chartConfig} className="h-[350px] w-full">
              <AreaChart data={data.chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="fillRevenue" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--color-revenue)" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="var(--color-revenue)" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e4e4e7" />
                <XAxis 
                  dataKey="date" 
                  tickFormatter={(val) => format(parseISO(val), "MMM dd")}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 12, fill: "#71717a" }}
                  dy={10}
                />
                <YAxis 
                  tickFormatter={(val) => `Rs ${val / 1000}k`} 
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 12, fill: "#71717a" }}
                  dx={-10}
                />
                <Tooltip content={<ChartTooltipContent />} />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  stroke="var(--color-revenue)"
                  strokeWidth={3}
                  fill="url(#fillRevenue)"
                  animationDuration={1500}
                />
              </AreaChart>
            </ChartContainer>
          </CardContent>
        </Card>

        <Card className="md:col-span-3">
          <CardHeader>
            <CardTitle>Recent Platform Cuts</CardTitle>
            <CardDescription>Latest commissions extracted per order</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-auto h-[350px] pr-2">
              <div className="space-y-4">
                {data.recentTransactions.map((tx) => (
                  <div key={tx.orderId} className="flex items-center justify-between border-b pb-4 last:border-0 last:pb-0">
                    <div>
                      <p className="text-sm font-medium">{tx.restaurantName}</p>
                      <p className="text-xs text-zinc-500">{format(new Date(tx.date || new Date()), "PPp")}</p>
                      <p className="text-xs text-zinc-400 mt-0.5">Order #{tx.orderId} • Subtotal: {formatCurrency(tx.subtotal)}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-bold text-emerald-600">+{formatCurrency(tx.totalPlatformRevenue)}</p>
                      <p className="text-[10px] text-zinc-500 mt-0.5">
                        {tx.commission > 0 && `Com: ${formatCurrency(tx.commission)} `}
                        {tx.fixedFee > 0 && `Fee: ${formatCurrency(tx.fixedFee)}`}
                      </p>
                    </div>
                  </div>
                ))}
                {data.recentTransactions.length === 0 && (
                  <div className="text-sm text-zinc-500 text-center py-8">
                    No recent transactions found.
                  </div>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function FinanceSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2 pb-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-96" />
      </div>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map(i => (
          <Card key={i}>
            <CardHeader className="pb-2"><Skeleton className="h-4 w-32" /></CardHeader>
            <CardContent><Skeleton className="h-8 w-24 mb-2" /><Skeleton className="h-3 w-40" /></CardContent>
          </Card>
        ))}
      </div>
      <div className="grid gap-6 md:grid-cols-7">
        <Skeleton className="h-[450px] md:col-span-4 rounded-xl" />
        <Skeleton className="h-[450px] md:col-span-3 rounded-xl" />
      </div>
    </div>
  );
}

"use client";

import { format, parseISO } from "date-fns";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import type { DailyRevenue, PaymentBreakdown, FinancialStats } from "@/server/actions/finance";

interface FinanceChartsProps {
  dailyRevenue: DailyRevenue[];
  paymentBreakdown: PaymentBreakdown[];
  stats: FinancialStats;
}

const trendConfig = {
  orderValue: { label: "Order value", color: "hsl(221 83% 53%)" },
} satisfies ChartConfig;

const statusConfig = {
  received: { label: "Received by restaurant", color: "#10b981" },
  due: { label: "Still due from customers", color: "#f59e0b" },
  riders: { label: "With riders", color: "#3b82f6" },
} satisfies ChartConfig;

const methodConfig = {
  collected: { label: "Received", color: "hsl(221 83% 53%)" },
} satisfies ChartConfig;

const fulfillmentConfig = {
  orderValue: { label: "Order value", color: "hsl(265 83% 58%)" },
} satisfies ChartConfig;

const methodColors: Record<string, string> = {
  Cash: "#10b981",
  COD: "#3b82f6",
  Card: "#8b5cf6",
  JazzCash: "#f97316",
  EasyPaisa: "#16a34a",
  Bank: "#0ea5e9",
};

const money = (amount: number) => `Rs. ${amount.toLocaleString()}`;
const compactMoney = (amount: number) => amount >= 1000 ? `${(amount / 1000).toFixed(amount % 1000 === 0 ? 0 : 1)}k` : `${amount}`;

function ChartPanel({ title, description, children, className = "" }: {
  title: string;
  description: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`min-w-0 rounded-xl border bg-card p-5 shadow-sm ${className}`}>
      <div className="mb-4">
        <h2 className="font-semibold tracking-tight">{title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      {children}
    </section>
  );
}

export function FinanceCharts({ dailyRevenue, paymentBreakdown, stats }: FinanceChartsProps) {
  const totalOrderValue = stats.deliveryRevenue + stats.pickupRevenue + stats.dineInRevenue;
  const totalCollected = paymentBreakdown.reduce((sum, entry) => sum + entry.collected, 0);
  const paymentStatus = [
    { key: "received", label: "Received by restaurant", amount: stats.paidAmount },
    { key: "due", label: "Still due from customers", amount: stats.unpaidAmount },
    { key: "riders", label: "With riders, awaiting handover", amount: stats.cashWithRiders },
  ];
  const trackedPayments = paymentStatus.reduce((sum, item) => sum + item.amount, 0);
  const orderTypes = [
    { label: "Delivery", orderValue: stats.deliveryRevenue, orders: stats.deliveryOrders, color: "#4f46e5" },
    { label: "Pickup", orderValue: stats.pickupRevenue, orders: stats.pickupOrders, color: "#f59e0b" },
    { label: "Dine-in", orderValue: stats.dineInRevenue, orders: stats.dineInOrders, color: "#10b981" },
  ];

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
      <ChartPanel
        title="Order value by day"
        description="Daily order totals after discounts, including delivery fees. Hover over a date for the exact amount."
        className="xl:col-span-2"
      >
        {stats.totalOrders === 0 ? (
          <div className="flex h-64 items-center justify-center rounded-lg bg-muted/30 text-sm text-muted-foreground">
            No orders in this date range.
          </div>
        ) : (
          <ChartContainer config={trendConfig} className="h-72 w-full">
            <AreaChart data={dailyRevenue} margin={{ top: 12, right: 14, left: 4, bottom: 0 }}>
              <defs>
                <linearGradient id="financeOrderValue" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-orderValue)" stopOpacity={0.28} />
                  <stop offset="100%" stopColor="var(--color-orderValue)" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
              <XAxis
                dataKey="date"
                tickLine={false}
                axisLine={false}
                minTickGap={24}
                tick={{ fontSize: 11 }}
                tickFormatter={(value: string) => format(parseISO(value), "MMM d")}
              />
              <YAxis
                tickLine={false}
                axisLine={false}
                width={66}
                tick={{ fontSize: 11 }}
                tickFormatter={(value: number) => compactMoney(value)}
              />
              <ChartTooltip
                content={
                  <ChartTooltipContent
                    labelFormatter={(label) => format(parseISO(String(label)), "EEEE, MMM d, yyyy")}
                    formatter={(value) => (
                      <div className="flex min-w-40 items-center justify-between gap-5">
                        <span>Order value</span>
                        <span className="font-mono font-semibold">{money(Number(value))}</span>
                      </div>
                    )}
                  />
                }
              />
              <Area
                type="monotone"
                dataKey="orderValue"
                stroke="var(--color-orderValue)"
                strokeWidth={2.5}
                fill="url(#financeOrderValue)"
                activeDot={{ r: 5, fill: "var(--color-orderValue)" }}
              />
            </AreaChart>
          </ChartContainer>
        )}
      </ChartPanel>

      <ChartPanel title="Payment status" description="See what reached the restaurant, what customers still owe, and what riders need to hand in.">
        {trackedPayments === 0 ? (
          <div className="flex h-64 items-center justify-center rounded-lg bg-muted/30 text-sm text-muted-foreground">No payments to show in this period.</div>
        ) : (
          <div className="grid items-center gap-4 sm:grid-cols-[minmax(180px,1fr)_minmax(160px,1fr)]">
            <div className="relative mx-auto w-full max-w-[280px]">
              <ChartContainer config={statusConfig} className="h-64 w-full">
                <PieChart>
                  <ChartTooltip
                    content={<ChartTooltipContent nameKey="key" formatter={(value) => <span className="font-semibold">{money(Number(value))}</span>} />}
                  />
                  <Pie
                    data={paymentStatus}
                    dataKey="amount"
                    nameKey="label"
                    innerRadius={65}
                    outerRadius={94}
                    paddingAngle={3}
                    stroke="hsl(var(--card))"
                    strokeWidth={3}
                  >
                    {paymentStatus.map((item) => (
                      <Cell key={item.key} fill={`var(--color-${item.key})`} />
                    ))}
                  </Pie>
                </PieChart>
              </ChartContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-xs text-muted-foreground">Total tracked</span>
                <span className="mt-1 text-lg font-bold tabular-nums">{money(trackedPayments)}</span>
              </div>
            </div>
            <div className="space-y-4">
              {paymentStatus.map((item) => {
                const share = (item.amount / trackedPayments) * 100;
                return (
                  <div key={item.key} className="flex items-start gap-2.5">
                    <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: `var(--color-${item.key})` }} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="text-muted-foreground">{item.label}</span>
                        <span className="shrink-0 font-semibold tabular-nums">{Math.round(share)}%</span>
                      </div>
                      <p className="mt-0.5 font-semibold tabular-nums">{money(item.amount)}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </ChartPanel>

      <ChartPanel title="Money received by method" description="Restaurant receipts from orders marked paid.">
        {paymentBreakdown.length === 0 || totalCollected === 0 ? (
          <div className="flex h-64 items-center justify-center rounded-lg bg-muted/30 text-sm text-muted-foreground">No payments recorded in this period.</div>
        ) : (
          <ChartContainer config={methodConfig} className="h-64 w-full">
            <BarChart data={paymentBreakdown} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="hsl(var(--border))" />
              <XAxis type="number" tickLine={false} axisLine={false} tick={{ fontSize: 11 }} tickFormatter={(value: number) => compactMoney(value)} />
              <YAxis type="category" dataKey="method" width={76} tickLine={false} axisLine={false} tick={{ fontSize: 11 }} />
              <ChartTooltip
                content={<ChartTooltipContent labelKey="method" formatter={(value) => <span className="font-semibold">{money(Number(value))}</span>} />}
              />
              <Bar dataKey="collected" fill="var(--color-collected)" radius={[0, 5, 5, 0]} maxBarSize={32}>
                {paymentBreakdown.map((item) => (
                  <Cell key={item.method} fill={methodColors[item.method] ?? "#64748b"} />
                ))}
              </Bar>
            </BarChart>
          </ChartContainer>
        )}
      </ChartPanel>

      <ChartPanel title="Order value by type" description="Compare delivery, pickup, and dine-in totals and order counts." className="xl:col-span-2">
        {totalOrderValue === 0 ? (
          <div className="flex h-64 items-center justify-center rounded-lg bg-muted/30 text-sm text-muted-foreground">No orders to compare.</div>
        ) : (
          <ChartContainer config={fulfillmentConfig} className="h-72 w-full">
            <BarChart data={orderTypes} margin={{ top: 8, right: 20, left: 8, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 12 }} />
              <YAxis tickLine={false} axisLine={false} width={66} tick={{ fontSize: 11 }} tickFormatter={(value: number) => compactMoney(value)} />
              <ChartTooltip
                content={<ChartTooltipContent labelKey="label" formatter={(value, _name, item) => (
                  <div className="space-y-0.5">
                    <p className="font-semibold">{money(Number(value))}</p>
                    <p className="text-muted-foreground">{item.payload.orders} orders</p>
                  </div>
                )} />}
              />
              <Bar dataKey="orderValue" fill="var(--color-orderValue)" radius={[5, 5, 0, 0]} maxBarSize={76}>
                {orderTypes.map((item) => <Cell key={item.label} fill={item.color} />)}
              </Bar>
            </BarChart>
          </ChartContainer>
        )}
      </ChartPanel>
    </div>
  );
}

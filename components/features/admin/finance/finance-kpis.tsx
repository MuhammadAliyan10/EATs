import type { ComponentType } from "react";
import type { FinancialStats } from "@/server/actions/finance";
import { AlertTriangle, Banknote, CircleDollarSign, ShoppingBag } from "lucide-react";
import { cn } from "@/lib/utils";

interface FinanceKPIsProps {
  stats: FinancialStats;
  lostRevenue: number;
}

const formatRs = (amount: number) => `Rs. ${amount.toLocaleString()}`;

function KPI({ label, value, detail, icon: Icon, tone }: {
  label: string;
  value: string;
  detail: string;
  icon: ComponentType<{ className?: string }>;
  tone: "blue" | "green" | "rose" | "violet";
}) {
  const tones = {
    blue: "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300",
    green: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
    rose: "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300",
    violet: "bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300",
  };

  return (
    <div className="min-w-0 rounded-xl border bg-card p-4 shadow-sm">
      <div className="flex items-center gap-2">
        <span className={cn("rounded-md p-1.5", tones[tone])}><Icon className="h-4 w-4" /></span>
        <p className="truncate text-sm font-medium text-muted-foreground">{label}</p>
      </div>
      <p className="mt-3 truncate text-2xl font-bold tracking-tight">{value}</p>
      <p className="mt-1 truncate text-xs text-muted-foreground">{detail}</p>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b py-3 last:border-b-0">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-right text-sm font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

export function FinanceKPIs({ stats, lostRevenue }: FinanceKPIsProps) {
  return (
    <section aria-label="Financial summary" className="space-y-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <KPI label="Total order value" value={formatRs(stats.orderValue)} detail="After discounts, including delivery fees" icon={CircleDollarSign} tone="blue" />
          <KPI label="Item sales after discounts" value={formatRs(stats.netRevenue)} detail="Before delivery fees" icon={Banknote} tone="green" />
          <KPI label="Received by restaurant" value={formatRs(stats.paidAmount)} detail="Orders marked paid" icon={ShoppingBag} tone="violet" />
          <KPI label="Still unpaid" value={formatRs(stats.unpaidAmount)} detail="Customer payment is still due" icon={AlertTriangle} tone="rose" />
        </div>
        <div className="rounded-xl border bg-card px-4 sm:px-6">
          <h2 className="border-b py-3 text-sm font-semibold">More financial details</h2>
          <dl className="grid grid-cols-1 gap-x-10 sm:grid-cols-2 xl:grid-cols-3">
          <Detail label="Gross item sales" value={formatRs(stats.grossSales)} />
          <Detail label="Discounts given" value={formatRs(stats.totalDiscounts)} />
          <Detail label="Delivery fees" value={formatRs(stats.totalDeliveryFees)} />
          <Detail label="Collected by riders, awaiting handover" value={formatRs(stats.cashWithRiders)} />
          <Detail label="Orders in this period" value={stats.totalOrders.toLocaleString()} />
          <Detail label="Average order value" value={formatRs(stats.avgOrderValue)} />
          <Detail label="Cancelled / rejected order value" value={formatRs(lostRevenue)} />
          </dl>
        </div>
    </section>
  );
}

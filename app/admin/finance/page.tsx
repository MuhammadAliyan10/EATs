import type { Metadata } from "next";
// app/admin/finance/page.tsx
import { Suspense } from "react";
import { getFinancialSummary } from "@/server/actions/finance";
import { PageHeader } from "@/components/shared/page-header";
import { FinanceDateFilter } from "@/components/features/admin/finance/finance-date-filter";
import { FinanceKPIs } from "@/components/features/admin/finance/finance-kpis";
import { FinanceCharts } from "@/components/features/admin/finance/finance-charts";
import { FinanceTables } from "@/components/features/admin/finance/finance-tables";
import { PrintableLedger } from "@/components/features/admin/finance/printable-ledger";
import { Skeleton } from "@/components/ui/skeleton";
import { getSession } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/rbac";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertCircle, Calculator, ArrowRight } from "lucide-react";
import Link from "next/link";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const metadata: Metadata = {
  title: "Finance",
};

export const dynamic = "force-dynamic";

function KPISkeleton() {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {Array.from({ length: 4 }).map((_, i) => (
        <Skeleton key={i} className="h-28" />
      ))}
    </div>
  );
}

function ChartSkeleton() {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <Skeleton className="h-80" />
      <Skeleton className="h-80" />
    </div>
  );
}

function TableSkeleton() {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <Skeleton className="h-96" />
      <Skeleton className="h-96" />
    </div>
  );
}

export default async function FinancePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const from = typeof params.from === "string" ? params.from : undefined;
  const to = typeof params.to === "string" ? params.to : undefined;

  const session = await getSession();
  if (!hasPermission(session, "finance", "read")) {
    return (
      <div className="p-8">
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Access Restricted</AlertTitle>
          <AlertDescription>
            You do not have permission to view the Finance dashboard.
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const result = await getFinancialSummary({ from, to });

  if (!result.success) {
    return (
      <div className="p-8 text-center text-destructive">
        <p className="font-bold">Failed to load financial data.</p>
        <p className="text-sm text-muted-foreground">{result.error}</p>
      </div>
    );
  }

  const { data } = result;

  return (
    <div className="space-y-8 print:space-y-4">
      {/* Header — hidden on print */}
      <div className="flex items-start justify-between gap-4 flex-wrap print:hidden">
        <PageHeader
          heading="Finance"
          description="Orders and payments for the selected dates. Cancelled, rejected, and refunded orders are excluded from sales."
          className="mb-0"
        />
        <FinanceDateFilter key={`${from ?? ""}:${to ?? ""}`} from={from} to={to} />
      </div>

      {/* Print-only header */}
      <div className="hidden print:block mb-6">
        <h1 className="text-2xl font-black">Financial Report</h1>
        {from && to && <p className="text-sm text-gray-600">{from} — {to}</p>}
        <p className="text-xs text-gray-500 mt-1">Generated: {new Date().toLocaleString()}</p>
      </div>

      <Tabs defaultValue="summary" className="space-y-5 print:hidden">
        <TabsList aria-label="Finance views">
          <TabsTrigger value="summary">Summary</TabsTrigger>
          <TabsTrigger value="visualization">Visualization</TabsTrigger>
        </TabsList>

        <TabsContent value="summary" className="space-y-8">
          <Suspense fallback={<KPISkeleton />}>
            <FinanceKPIs stats={data.stats} lostRevenue={data.lostRevenue} />
          </Suspense>

          {/* Register shortcuts */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Link
              href="/admin/finance/register"
              className="group flex items-center justify-between gap-4 border border-primary/25 bg-primary/5 px-5 py-4 transition-colors hover:bg-primary/10"
            >
              <div className="flex items-center gap-3">
                <div className="bg-primary/15 p-2 text-primary">
                  <Calculator className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-sm font-black">Daily Register</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">Manage today&apos;s active shift</p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5 text-xs font-bold text-primary">
                Open Register
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </div>
            </Link>
            <Link
              href="/admin/finance/history"
              className="group flex items-center justify-between gap-4 border border-border bg-card px-5 py-4 transition-colors hover:bg-accent/50"
            >
              <div className="flex items-center gap-3">
                <div className="bg-muted p-2 text-muted-foreground">
                  <Calculator className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-sm font-black">Register History</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">Review past closed shifts</p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5 text-xs font-bold text-muted-foreground">
                View History
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </div>
            </Link>
          </div>

          <Suspense fallback={<TableSkeleton />}>
            <FinanceTables unpaidOrders={data.unpaidOrders} lostOrders={data.lostOrders} />
          </Suspense>
        </TabsContent>

        <TabsContent value="visualization">
          <Suspense fallback={<ChartSkeleton />}>
            <FinanceCharts
              dailyRevenue={data.dailyRevenue}
              paymentBreakdown={data.paymentBreakdown}
              stats={data.stats}
            />
          </Suspense>
        </TabsContent>
      </Tabs>

      <PrintableLedger dailyRevenue={data.dailyRevenue} stats={data.stats} from={from} to={to} />
    </div>
  );
}

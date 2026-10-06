"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  CircleDollarSign,
  MapPin,
  MessageCircleWarning,
  ShoppingBag,
  Store,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency } from "@/lib/utils";
import { getDashboardMetrics, type SuperAdminOverviewData } from "@/server/actions/super-admin";
import { GmvChart } from "./gmv-chart";
import { RefreshButton } from "./refresh-button";
import { RestaurantHealthChart } from "./restaurant-health-chart";

const STATUS_STYLES: Record<string, string> = {
  pending: "border-amber-200 bg-amber-50 text-amber-800",
  approved: "border-sky-200 bg-sky-50 text-sky-800",
  preparing: "border-blue-200 bg-blue-50 text-blue-800",
  ready_for_pickup: "border-violet-200 bg-violet-50 text-violet-800",
  delayed: "border-orange-200 bg-orange-50 text-orange-800",
  out_for_delivery: "border-indigo-200 bg-indigo-50 text-indigo-800",
  delivered: "border-emerald-200 bg-emerald-50 text-emerald-800",
  rejected: "border-rose-200 bg-rose-50 text-rose-800",
  cancelled: "border-zinc-200 bg-zinc-100 text-zinc-700",
};

const ORDER_TYPE_LABELS: Record<string, string> = { delivery: "Delivery", pickup: "Pickup", dine_in: "Dine-in" };

function cityLabel(slug: string) {
  return slug.split("-").filter(Boolean).map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(" ") || "Unknown city";
}

function readable(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function KpiCard({
  title,
  value,
  context,
  icon: Icon,
  accent,
  href,
}: {
  title: string;
  value: string;
  context: string;
  icon: typeof Store;
  accent: string;
  href?: string;
}) {
  const content = (
    <Card className={`h-full border-l-[3px] ${accent}`}>
      <CardContent className="p-3 sm:p-4">
        <div className="flex items-start justify-between gap-2">
          <p className="min-w-0 text-[11px] font-medium uppercase tracking-wide text-muted-foreground sm:text-xs">{title}</p>
          <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </div>
        <p className="mt-2 truncate text-xl font-bold tabular-nums tracking-tight sm:text-2xl">{value}</p>
        <p className="mt-1 truncate text-[11px] text-muted-foreground sm:text-xs">{context}</p>
      </CardContent>
    </Card>
  );
  return href ? <Link href={href} className="block rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring">{content}</Link> : content;
}

export function DashboardClient({ initialData }: { initialData: SuperAdminOverviewData }) {
  const { data, isError } = useQuery({
    queryKey: ["super-admin", "dashboard"],
    queryFn: () => getDashboardMetrics(),
    initialData,
    initialDataUpdatedAt: initialData.generatedAt,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
    refetchInterval: false,
  });

  if (!data) return <DashboardSkeleton />;

  const { kpis, health, readiness, chart, recentOrders, cities, sectionErrors } = data;
  const hasIssues = kpis.launchIssues > 0 || kpis.failedMessages > 0;

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader heading="Overview" description="Platform health and operations at a glance.">
        <RefreshButton queryKey={["super-admin", "dashboard"]} />
      </PageHeader>

      {(sectionErrors.length > 0 || isError) && (
        <div role="status" className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Some overview data could not be refreshed. Available sections are still shown; use Refresh to try again.
        </div>
      )}

      <section aria-label="Platform key metrics" className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-3 xl:grid-cols-5">
        <KpiCard title="Active restaurants" value={String(kpis.activeRestaurants)} context={`${kpis.totalRestaurants} total restaurants`} icon={Store} accent="border-l-emerald-500" href="/super-admin/restaurants" />
        <KpiCard title="Orders today" value={String(kpis.ordersToday)} context={`${kpis.ordersYesterday} yesterday · PKT`} icon={ShoppingBag} accent="border-l-orange-500" href="/super-admin/orders" />
        <KpiCard title="Subscription revenue" value={formatCurrency(kpis.platformRevenue30d)} context="Earned in the last 30 days" icon={CircleDollarSign} accent="border-l-emerald-600" href="/super-admin/finance" />
        <KpiCard title="Active cities" value={String(kpis.activeCities)} context="Cities with active restaurants" icon={MapPin} accent="border-l-sky-500" href="/super-admin/restaurants/cities" />
        <KpiCard title="Launch issues" value={String(kpis.launchIssues)} context="Active restaurants needing setup" icon={AlertTriangle} accent="border-l-amber-500" href="/super-admin/restaurants/launch-readiness" />
      </section>

      <section className="grid min-w-0 gap-4 lg:grid-cols-5">
        <Card className="min-w-0 lg:col-span-3">
          <CardHeader className="pb-1">
            <CardTitle className="text-base">Orders &amp; subscription revenue</CardTitle>
            <CardDescription>Daily activity for the last 14 days · Pakistan time</CardDescription>
          </CardHeader>
          <CardContent className="min-w-0 px-2 pb-4 sm:px-5">
            <GmvChart data={chart} />
          </CardContent>
        </Card>

        <Card className="min-w-0 lg:col-span-2">
          <CardHeader className="pb-1">
            <CardTitle className="text-base">Restaurant readiness</CardTitle>
            <CardDescription>Active restaurants ready for their enabled capabilities</CardDescription>
          </CardHeader>
          <CardContent className="pt-3">
            <RestaurantHealthChart data={health} />
            <div className="mt-3 flex items-center justify-between border-t pt-3 text-xs text-muted-foreground">
              <span>{kpis.totalRestaurants} restaurants in total</span>
              <Link href="/super-admin/restaurants/launch-readiness" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">Readiness <ArrowRight className="size-3.5" /></Link>
            </div>
          </CardContent>
        </Card>
      </section>

      <section className="grid min-w-0 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-3 pb-3">
            <div>
              <CardTitle className="text-base">Needs attention</CardTitle>
              <CardDescription>Operational issues with an available follow-up route</CardDescription>
            </div>
            {hasIssues ? <Badge variant="destructive">{kpis.launchIssues + kpis.failedMessages} items</Badge> : <Badge variant="secondary">All clear</Badge>}
          </CardHeader>
          <CardContent className="space-y-2">
            {kpis.failedMessages > 0 && <Link href="/super-admin/operations/failed-message-delivery" className="flex min-h-14 items-center gap-3 rounded-md border border-rose-200 bg-rose-50/60 p-3 hover:bg-rose-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <MessageCircleWarning className="size-4 shrink-0 text-rose-600" />
              <span className="min-w-0 flex-1"><span className="block text-sm font-medium">Failed message delivery</span><span className="block text-xs text-muted-foreground">{kpis.failedMessages} messages failed</span></span>
              <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
            </Link>}
            {kpis.launchIssues > 0 && <Link href="/super-admin/restaurants/launch-readiness" className="flex min-h-14 items-center gap-3 rounded-md border border-amber-200 bg-amber-50/60 p-3 hover:bg-amber-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <AlertTriangle className="size-4 shrink-0 text-amber-700" />
              <span className="min-w-0 flex-1"><span className="block text-sm font-medium">Restaurant launch blockers</span><span className="block text-xs text-muted-foreground">{kpis.launchIssues} active restaurants need setup</span></span>
              <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
            </Link>}
            {!hasIssues && <div className="flex items-center gap-2 rounded-md bg-emerald-50 px-3 py-4 text-sm text-emerald-800"><CheckCircle2 className="size-4" />No launch blockers or failed messages found.</div>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-3 pb-3">
            <div><CardTitle className="text-base">Launch readiness</CardTitle><CardDescription>Restaurants with setup issues · up to 5 shown</CardDescription></div>
            <Button variant="ghost" size="sm" asChild><Link href="/super-admin/restaurants/launch-readiness">Review <ArrowRight className="ml-1 size-4" /></Link></Button>
          </CardHeader>
          <CardContent className="p-0">
            {readiness.tenants.length > 0 ? <ul className="divide-y">
              {readiness.tenants.map((tenant) => <li key={tenant.id} className="flex items-start gap-3 px-4 py-3">
                <Building2 className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1"><span className="truncate text-sm font-medium">{tenant.name}</span><span className="text-xs text-muted-foreground">{cityLabel(tenant.citySlug)}</span></div>
                  <p className="mt-1 text-xs leading-5 text-amber-800">{tenant.issues.join(" · ")}</p>
                </div>
              </li>)}
            </ul> : <div className="px-4 py-8 text-center text-sm text-muted-foreground">No active restaurants are missing required setup.</div>}
            {readiness.attentionCount > readiness.tenants.length && <p className="border-t px-4 py-2 text-xs text-muted-foreground">Showing 5 of {readiness.attentionCount} restaurants needing setup.</p>}
          </CardContent>
        </Card>
      </section>

      <section className="grid min-w-0 gap-4 lg:grid-cols-2">
        <Card className="min-w-0">
          <CardHeader className="flex flex-row items-start justify-between gap-3 pb-3">
            <div><CardTitle className="text-base">Recent orders</CardTitle><CardDescription>Latest platform order activity · up to 5</CardDescription></div>
            <Button variant="ghost" size="sm" asChild><Link href="/super-admin/orders">All orders <ArrowRight className="ml-1 size-4" /></Link></Button>
          </CardHeader>
          <CardContent className="p-0">
            {recentOrders.length > 0 ? <ul className="divide-y">
              {recentOrders.map((order) => <li key={order.id}>
                <Link href="/super-admin/orders" className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring" aria-label={`Open platform orders. Order ${order.id}, ${order.restaurantName}`}>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2"><span className="font-mono text-xs font-semibold">#{order.id}</span><Badge variant="outline" className={`text-[10px] ${STATUS_STYLES[order.status] ?? ""}`}>{readable(order.status)}</Badge></div>
                    <p className="mt-1 truncate text-xs text-muted-foreground">{order.restaurantName} · {ORDER_TYPE_LABELS[order.orderType] ?? readable(order.orderType)} · {order.createdAt ? formatDistanceToNow(new Date(order.createdAt), { addSuffix: true }) : "Time unavailable"}</p>
                  </div>
                  <span className="shrink-0 text-sm font-semibold tabular-nums">{formatCurrency(order.totalAmount)}</span>
                </Link>
              </li>)}
            </ul> : <div className="px-4 py-8 text-center text-sm text-muted-foreground">No orders have been placed yet.</div>}
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader className="flex flex-row items-start justify-between gap-3 pb-3">
            <div><CardTitle className="text-base">Active cities</CardTitle><CardDescription>Top cities by active restaurants · today&apos;s orders and 30-day subscription revenue</CardDescription></div>
            <Button variant="ghost" size="sm" asChild><Link href="/super-admin/restaurants/cities">Cities <ArrowRight className="ml-1 size-4" /></Link></Button>
          </CardHeader>
          <CardContent className="p-0">
            {cities.length > 0 ? <ul className="divide-y">
              {cities.map((city) => <li key={city.citySlug} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="flex min-w-0 items-center gap-2"><MapPin className="size-4 shrink-0 text-sky-600" /><span className="truncate text-sm font-medium">{cityLabel(city.citySlug)}</span></div>
                <div className="shrink-0 text-right"><p className="text-xs font-medium tabular-nums">{city.activeRestaurants} restaurants · {city.ordersToday} orders today</p><p className="mt-1 text-[10px] text-muted-foreground">{formatCurrency(city.platformRevenue30d)} subscription revenue · 30d</p></div>
              </li>)}
            </ul> : <div className="px-4 py-8 text-center text-sm text-muted-foreground">No active city coverage yet.</div>}
          </CardContent>
        </Card>
      </section>

      {sectionErrors.length > 0 && <p className="flex items-center gap-2 text-xs text-muted-foreground"><Activity className="size-3.5" />Unavailable sections: {sectionErrors.join(", ")}</p>}
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="space-y-5 sm:space-y-6" aria-label="Loading platform overview">
      <PageHeader heading="Overview" description="Platform health and operations at a glance." />

      <section aria-label="Platform key metrics" className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-3 xl:grid-cols-5">
        {Array.from({ length: 5 }, (_, index) => (
          <Card key={index} className="h-full border-l-[3px] border-l-muted">
            <CardContent className="p-3 sm:p-4">
              <div className="flex items-start justify-between gap-2">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="size-4 shrink-0" />
              </div>
              <Skeleton className="mt-2 h-7 w-20 sm:w-28" />
              <Skeleton className="mt-1 h-3 w-32" />
            </CardContent>
          </Card>
        ))}
      </section>

      <section className="grid min-w-0 gap-4 lg:grid-cols-5">
        <Card className="min-w-0 lg:col-span-3">
          <CardHeader className="pb-1">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="mt-1 h-4 w-64" />
          </CardHeader>
          <CardContent className="min-w-0 px-2 pb-4 sm:px-5">
            <Skeleton className="h-[280px] w-full" />
          </CardContent>
        </Card>

        <Card className="min-w-0 lg:col-span-2">
          <CardHeader className="pb-1">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="mt-1 h-4 w-56" />
          </CardHeader>
          <CardContent className="pt-3">
            <Skeleton className="h-[280px] w-full" />
          </CardContent>
        </Card>
      </section>

      <section className="grid min-w-0 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-3 pb-3">
            <div>
              <Skeleton className="h-5 w-32" />
              <Skeleton className="mt-1 h-4 w-48" />
            </div>
            <Skeleton className="h-5 w-16 rounded-full" />
          </CardHeader>
          <CardContent className="space-y-2">
            <Skeleton className="h-14 w-full rounded-md" />
            <Skeleton className="h-14 w-full rounded-md" />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-3 pb-3">
            <div>
              <Skeleton className="h-5 w-32" />
              <Skeleton className="mt-1 h-4 w-48" />
            </div>
            <Skeleton className="h-8 w-16" />
          </CardHeader>
          <CardContent className="p-0">
            <ul className="divide-y">
              {Array.from({ length: 4 }, (_, i) => (
                <li key={i} className="flex items-start gap-3 px-4 py-3">
                  <Skeleton className="mt-0.5 size-4 shrink-0" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <Skeleton className="h-4 w-32" />
                    <Skeleton className="h-3 w-48" />
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </section>

      <section className="grid min-w-0 gap-4 lg:grid-cols-2">
        <Card className="min-w-0">
          <CardHeader className="flex flex-row items-start justify-between gap-3 pb-3">
            <div>
              <Skeleton className="h-5 w-32" />
              <Skeleton className="mt-1 h-4 w-48" />
            </div>
            <Skeleton className="h-8 w-24" />
          </CardHeader>
          <CardContent className="p-0">
            <ul className="divide-y">
              {Array.from({ length: 4 }, (_, i) => (
                <li key={i} className="flex min-h-16 items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1 space-y-2">
                    <Skeleton className="h-4 w-24" />
                    <Skeleton className="h-3 w-40" />
                  </div>
                  <Skeleton className="h-4 w-12" />
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader className="flex flex-row items-start justify-between gap-3 pb-3">
            <div>
              <Skeleton className="h-5 w-32" />
              <Skeleton className="mt-1 h-4 w-48" />
            </div>
            <Skeleton className="h-8 w-16" />
          </CardHeader>
          <CardContent className="p-0">
            <ul className="divide-y">
              {Array.from({ length: 4 }, (_, i) => (
                <li key={i} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="flex items-center gap-2">
                    <Skeleton className="size-4 shrink-0" />
                    <Skeleton className="h-4 w-24" />
                  </div>
                  <div className="space-y-1 text-right">
                    <Skeleton className="h-3 w-32 ml-auto" />
                    <Skeleton className="h-2 w-24 ml-auto" />
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}

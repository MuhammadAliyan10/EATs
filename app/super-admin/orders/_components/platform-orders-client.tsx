"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2, Clock3, MapPin, RefreshCw, Search, ShoppingBag, Store, XCircle } from "lucide-react";
import { format, formatDistanceToNow, subDays } from "date-fns";
import { DateRangePicker } from "@/components/shared/date-range-picker";
import { getPlatformOrderDetails, getPlatformOrders, type PlatformOrderFilters } from "@/server/actions/super-admin/orders";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency } from "@/lib/utils";

type ListResult = Awaited<ReturnType<typeof getPlatformOrders>>;
type OrderRow = Extract<ListResult, { success: true }>["data"][number];
type OrderDetailResult = Awaited<ReturnType<typeof getPlatformOrderDetails>>;
type OrderDetail = Extract<OrderDetailResult, { success: true }>["data"];
type Status = OrderRow["status"];

const baseFilters: PlatformOrderFilters = { page: 1, range: "7d", city: "all", status: "all", fulfillment: "all", payment: "all", issuesOnly: false };
const statusLabels: Record<Status, string> = {
  pending: "Pending", approved: "Approved", preparing: "Preparing", ready_for_pickup: "Ready for pickup", delayed: "Delayed",
  out_for_delivery: "Out for delivery", delivered: "Delivered", rejected: "Rejected", cancelled: "Cancelled",
};
const activeStatuses = new Set<Status>(["pending", "approved", "preparing", "ready_for_pickup", "delayed", "out_for_delivery"]);

function dateTime(value: Date | string | null): string {
  if (!value) return "Time unavailable";
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? "Time unavailable" : format(date, "MMM d, yyyy · h:mm a");
}

function statusClass(status: Status): string {
  if (status === "delivered") return "border-emerald-300 bg-emerald-50 text-emerald-800";
  if (status === "rejected" || status === "cancelled") return "border-red-300 bg-red-50 text-red-800";
  if (status === "delayed") return "border-orange-300 bg-orange-50 text-orange-900";
  if (activeStatuses.has(status)) return "border-blue-300 bg-blue-50 text-blue-800";
  return "";
}

function fulfillmentLabel(value: OrderRow["fulfillment"]): string {
  return value === "dine_in" ? "Dine in" : value === "pickup" ? "Pickup" : "Delivery";
}

function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: { value: string; label: string }[] }) {
  return <div className="space-y-1.5">
    <Label className="text-xs text-muted-foreground">{label}</Label>
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="h-9 w-full bg-background"><SelectValue /></SelectTrigger>
      <SelectContent>
        {options.map((opt) => (
          <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  </div>;
}

export function PlatformOrdersClient() {
  const [filters, setFilters] = useState<PlatformOrderFilters>(baseFilters);
  const [searchInput, setSearchInput] = useState("");
  const [restaurantInput, setRestaurantInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [debouncedRestaurant, setDebouncedRestaurant] = useState("");
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedSearch(searchInput.trim()), 300);
    return () => window.clearTimeout(timeout);
  }, [searchInput]);
  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedRestaurant(restaurantInput.trim()), 300);
    return () => window.clearTimeout(timeout);
  }, [restaurantInput]);

  const queryFilters: PlatformOrderFilters = { ...filters, search: debouncedSearch, restaurant: debouncedRestaurant };
  const listQuery = useQuery({
    queryKey: ["super-admin", "orders", queryFilters],
    queryFn: () => getPlatformOrders(queryFilters),
    staleTime: 45_000,
    refetchOnWindowFocus: true,
    refetchOnMount: true,
    retry: 1,
  });
  const detailQuery = useQuery({
    queryKey: ["super-admin", "orders", "detail", selectedOrderId],
    queryFn: () => getPlatformOrderDetails(selectedOrderId!),
    enabled: Boolean(selectedOrderId),
    staleTime: 30_000,
    retry: 1,
  });

  const data = listQuery.data?.success ? listQuery.data : null;
  const failure = listQuery.data && !listQuery.data.success ? listQuery.data.error : listQuery.error ? "Could not load platform orders. Please retry." : null;

  function updateFilter<K extends keyof PlatformOrderFilters>(key: K, value: PlatformOrderFilters[K]) {
    setFilters((current) => ({ ...current, [key]: value, page: 1 }));
  }

  const clearFilters = () => {
    setFilters(baseFilters);
    setSearchInput("");
    setRestaurantInput("");
    setDebouncedSearch("");
    setDebouncedRestaurant("");
  };

  return <div className="space-y-5">
    <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Platform Orders</h1>
        <p className="mt-1 text-sm text-muted-foreground">Search and investigate orders across all restaurants.</p>
      </div>
      <Button variant="outline" size="sm" onClick={() => void listQuery.refetch()} disabled={listQuery.isFetching}>
        <RefreshCw className={`mr-2 size-4 ${listQuery.isFetching ? "animate-spin" : ""}`} /> Refresh
      </Button>
    </header>

    {listQuery.isLoading ? <SummarySkeleton /> : data ? <section aria-label="Order summary" className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <Metric title="Orders today" value={data.metrics.ordersToday} icon={ShoppingBag} />
      <Metric title="Active orders" value={data.metrics.activeOrders} icon={Clock3} />
      <Metric title="Cancelled / rejected today" value={data.metrics.cancelledRejectedToday} icon={XCircle} />
      <Metric title="Completed today" value={data.metrics.completedToday} icon={CheckCircle2} />
    </section> : null}

    <Card><CardContent className="space-y-4 p-4">
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[minmax(220px,1.4fr)_minmax(180px,1fr)_repeat(4,minmax(130px,0.8fr))]">
        <div className="space-y-1.5">
          <Label htmlFor="platform-order-search" className="text-xs text-muted-foreground">Search order, customer, phone or restaurant</Label>
          <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input id="platform-order-search" value={searchInput} onChange={(event) => { setSearchInput(event.target.value); setFilters((current) => ({ ...current, page: 1 })); }} placeholder="Order number or at least 2 characters" className="h-9 pl-9" />
          </div>
          {searchInput.length === 1 && <p className="text-[11px] text-muted-foreground">Enter one more character to search.</p>}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="platform-order-restaurant" className="text-xs text-muted-foreground">Restaurant</Label>
          <div className="relative"><Store className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input id="platform-order-restaurant" value={restaurantInput} onChange={(event) => { setRestaurantInput(event.target.value); setFilters((current) => ({ ...current, page: 1 })); }} placeholder="Filter by restaurant" className="h-9 pl-9" />
          </div>
          {restaurantInput.length === 1 && <p className="text-[11px] text-muted-foreground">Enter one more character to filter.</p>}
        </div>
        <FilterSelect label="City" value={filters.city ?? "all"} onChange={(value) => updateFilter("city", value)} options={[
          { value: "all", label: "All cities" },
          ...(data?.cities.map((city) => ({ value: city.slug, label: city.name })) ?? [])
        ]} />
        <FilterSelect label="Status" value={filters.status ?? "all"} onChange={(value) => updateFilter("status", value as PlatformOrderFilters["status"])} options={[
          { value: "all", label: "All statuses" },
          ...Object.entries(statusLabels).map(([value, label]) => ({ value, label }))
        ]} />
        <FilterSelect label="Fulfillment" value={filters.fulfillment ?? "all"} onChange={(value) => updateFilter("fulfillment", value as PlatformOrderFilters["fulfillment"])} options={[
          { value: "all", label: "All types" },
          { value: "delivery", label: "Delivery" },
          { value: "pickup", label: "Pickup" },
          { value: "dine_in", label: "Dine in" }
        ]} />
        <FilterSelect label="Payment" value={filters.payment ?? "all"} onChange={(value) => updateFilter("payment", value as PlatformOrderFilters["payment"])} options={[
          { value: "all", label: "All payment states" },
          { value: "unpaid", label: "Unpaid" },
          { value: "paid", label: "Paid" },
          { value: "refunded", label: "Refunded" },
          { value: "collected_by_rider", label: "Collected by rider" }
        ]} />
      </div>
      <div className="flex flex-col gap-3 border-t pt-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-wrap items-end gap-3">
          <FilterSelect label="Date range" value={filters.range ?? "7d"} onChange={(value) => {
            if (value === "custom") {
              const today = format(new Date(), "yyyy-MM-dd");
              const defaultStart = format(subDays(new Date(), 6), "yyyy-MM-dd");
              setFilters((current) => ({ ...current, range: "custom", dateFrom: current.dateFrom ?? defaultStart, dateTo: current.dateTo ?? today, page: 1 }));
            } else updateFilter("range", value as PlatformOrderFilters["range"]);
          }} options={[
            { value: "today", label: "Today" },
            { value: "7d", label: "Last 7 days" },
            { value: "30d", label: "Last 30 days" },
            { value: "custom", label: "Custom · up to 90 days" }
          ]} />
          {filters.range === "custom" && <div className="grid gap-1.5 text-xs font-medium text-muted-foreground">
            <Label>Date range</Label>
            <DateRangePicker
              from={filters.dateFrom ?? ""}
              to={filters.dateTo ?? ""}
              label="Choose order date range"
              className="h-9 text-sm"
              maxDays={90}
              onChange={(dateFrom, dateTo) => setFilters((current) => ({ ...current, range: "custom", dateFrom, dateTo, page: 1 }))}
            />
          </div>}
          <label className="flex min-h-9 items-center gap-2 text-sm"><Checkbox checked={filters.issuesOnly} onCheckedChange={(value) => updateFilter("issuesOnly", value === true)} />Issues only</label>
        </div>
        <div className="flex items-center gap-3">
          {data && <span className="text-xs text-muted-foreground">{data.total.toLocaleString()} orders in selected range</span>}
          <Button variant="secondary" size="sm" onClick={clearFilters}>Clear filters</Button>
        </div>
      </div>
    </CardContent></Card>

    {listQuery.isLoading ? <ListSkeleton /> : failure ? <Card><CardContent className="flex flex-col items-center gap-3 py-12 text-center">
      <AlertTriangle className="size-8 text-destructive" /><p className="text-sm text-muted-foreground">{failure}</p><Button variant="outline" onClick={() => void listQuery.refetch()}>Retry</Button>
    </CardContent></Card> : data && data.data.length === 0 ? <Card><CardContent className="py-14 text-center">
      <ShoppingBag className="mx-auto size-9 text-muted-foreground/50" /><h2 className="mt-3 font-semibold">{debouncedSearch || debouncedRestaurant || filters.issuesOnly ? "No matching orders" : "No orders in this date range"}</h2><p className="mt-1 text-sm text-muted-foreground">Try different filters or expand the date range.</p>
      {(debouncedSearch || debouncedRestaurant || filters.issuesOnly) && <Button className="mt-4" variant="outline" onClick={clearFilters}>Clear filters</Button>}
    </CardContent></Card> : data ? <>
      <div className="hidden overflow-hidden rounded-lg border bg-card md:block">
        <div className="overflow-x-auto"><table className="w-full min-w-[1050px] text-sm">
          <thead className="border-b bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground"><tr>
            <th className="px-4 py-3">Order</th><th className="px-4 py-3">Restaurant / City</th><th className="px-4 py-3">Customer</th><th className="px-4 py-3">Fulfillment</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Payment</th><th className="px-4 py-3 text-right">Total</th><th className="px-4 py-3">Created</th><th className="px-4 py-3">Issue</th><th className="px-4 py-3 text-right"> </th>
          </tr></thead>
          <tbody className="divide-y">{data.data.map((order) => <tr key={order.id} className="hover:bg-muted/30">
            <td className="px-4 py-3 font-mono text-xs font-semibold">#{order.id.toUpperCase()}</td>
            <td className="px-4 py-3"><Link href={`/super-admin/restaurants/${order.restaurantId}`} className="font-medium hover:text-primary hover:underline">{order.restaurantName}</Link><div className="mt-0.5 text-xs text-muted-foreground">{order.cityName ?? order.citySlug}</div></td>
            <td className="px-4 py-3"><div className="max-w-44 truncate font-medium">{order.customerName || "Walk-in guest"}</div>{order.customerPhoneMasked && <div className="text-xs text-muted-foreground">{order.customerPhoneMasked}</div>}</td>
            <td className="px-4 py-3">{fulfillmentLabel(order.fulfillment)}</td>
            <td className="px-4 py-3"><Badge variant="outline" className={statusClass(order.status)}>{statusLabels[order.status]}</Badge></td>
            <td className="px-4 py-3"><Badge variant={order.paymentStatus === "paid" ? "default" : "secondary"} className={order.paymentStatus === "paid" ? "bg-emerald-700 text-white hover:bg-emerald-700" : "capitalize"}>{order.paymentStatus.replace(/_/g, " ")}</Badge></td>
            <td className="px-4 py-3 text-right font-semibold">{formatCurrency(order.total)}</td>
            <td className="px-4 py-3 whitespace-nowrap text-xs text-muted-foreground">{dateTime(order.createdAt)}</td>
            <td className="px-4 py-3">{order.hasIssue && <Badge variant="outline" className="border-orange-300 bg-orange-50 text-orange-900"><AlertTriangle className="mr-1 size-3" /> Review</Badge>}</td>
            <td className="px-4 py-3 text-right"><Button variant="outline" size="sm" onClick={() => setSelectedOrderId(order.id)}>View</Button></td>
          </tr>)}</tbody>
        </table></div>
      </div>
      <div className="space-y-3 md:hidden">{data.data.map((order) => <article key={order.id} className="rounded-lg border bg-card p-4 shadow-sm">
        <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="font-mono text-sm font-semibold">#{order.id.toUpperCase()}</p><Link href={`/super-admin/restaurants/${order.restaurantId}`} className="mt-1 block truncate text-sm font-medium hover:text-primary">{order.restaurantName}</Link><p className="text-xs text-muted-foreground">{order.cityName ?? order.citySlug}</p></div><p className="shrink-0 font-semibold">{formatCurrency(order.total)}</p></div>
        <div className="mt-3 flex flex-wrap items-center gap-2"><Badge variant="outline" className={statusClass(order.status)}>{statusLabels[order.status]}</Badge><Badge variant="secondary">{fulfillmentLabel(order.fulfillment)}</Badge>{order.hasIssue && <Badge variant="outline" className="border-orange-300 text-orange-900">Issue</Badge>}</div>
        <div className="mt-3 flex items-end justify-between gap-3"><div className="min-w-0 text-xs text-muted-foreground"><p className="truncate">{order.customerName || "Walk-in guest"}{order.customerPhoneMasked ? ` · ${order.customerPhoneMasked}` : ""}</p><p className="mt-1">{dateTime(order.createdAt)}</p></div><Button size="sm" variant="outline" onClick={() => setSelectedOrderId(order.id)}>View</Button></div>
      </article>)}</div>
      <nav aria-label="Platform orders pagination" className="flex items-center justify-between gap-3 rounded-lg border bg-card px-4 py-3">
        <p className="text-xs text-muted-foreground">Page {data.page} of {data.totalPages} · {data.total.toLocaleString()} orders</p>
        <div className="flex gap-2"><Button variant="outline" size="sm" disabled={data.page <= 1 || listQuery.isFetching} onClick={() => updateFilter("page", data.page - 1)}><ArrowLeft className="mr-1 size-4" />Previous</Button><Button variant="outline" size="sm" disabled={!data.hasNextPage || listQuery.isFetching} onClick={() => updateFilter("page", data.page + 1)}>Next<ArrowRight className="ml-1 size-4" /></Button></div>
      </nav>
    </> : null}

    <OrderDetailSheet orderId={selectedOrderId} result={detailQuery.data} isLoading={detailQuery.isLoading} isError={detailQuery.isError || Boolean(detailQuery.data && !detailQuery.data.success)} onRetry={() => void detailQuery.refetch()} onClose={() => setSelectedOrderId(null)} />
  </div>;
}

function Metric({ title, value, icon: Icon }: { title: string; value: number; icon: typeof ShoppingBag }) {
  return <Card><CardContent className="flex items-center justify-between gap-3 p-4"><div className="min-w-0"><p className="truncate text-xs font-medium text-muted-foreground">{title}</p><p className="mt-1 text-2xl font-bold tabular-nums">{value.toLocaleString()}</p></div><span className="rounded-md bg-primary/10 p-2.5 text-primary"><Icon className="size-4" /></span></CardContent></Card>;
}

function SummarySkeleton() {
  return <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{[0, 1, 2, 3].map((key) => <Card key={key}><CardContent className="p-4"><Skeleton className="h-3 w-28" /><Skeleton className="mt-3 h-7 w-16" /></CardContent></Card>)}</div>;
}

function ListSkeleton() {
  return <div className="space-y-3 rounded-lg border p-4">{[0, 1, 2, 3, 4, 5].map((key) => <Skeleton key={key} className="h-14 w-full" />)}</div>;
}

function OrderDetailSheet({ orderId, result, isLoading, isError, onRetry, onClose }: {
  orderId: string | null;
  result: OrderDetailResult | undefined;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onClose: () => void;
}) {
  const detail = result?.success ? result.data : null;
  const errorText = result && !result.success ? result.error : "Order details could not be loaded.";
  return <Sheet open={Boolean(orderId)} onOpenChange={(open) => { if (!open) onClose(); }}>
    <SheetContent side="right" className="w-full gap-0 overflow-hidden p-0 sm:max-w-2xl">
      {isLoading ? <div className="space-y-4 p-6"><Skeleton className="h-7 w-56" /><Skeleton className="h-4 w-72" /><Skeleton className="h-24 w-full" /><Skeleton className="h-48 w-full" /></div> : isError ? <div className="p-6"><h2 className="font-semibold">Couldn’t load order details</h2><p className="mt-1 text-sm text-muted-foreground">{errorText}</p><Button className="mt-4" variant="outline" onClick={onRetry}>Retry</Button></div> : detail ? <OrderDetailContent detail={detail} /> : null}
    </SheetContent>
  </Sheet>;
}

function OrderDetailContent({ detail }: { detail: OrderDetail }) {
  const mapUrl = detail.mapUrl;
  return <>
    <SheetHeader className="border-b pr-12">
      <SheetTitle className="font-mono text-lg">Order #{detail.id.toUpperCase()}</SheetTitle>
      <SheetDescription>{detail.restaurantName} · {detail.cityName ?? detail.citySlug} · {dateTime(detail.createdAt)}</SheetDescription>
      <div className="flex flex-wrap gap-2 pt-2"><Badge variant="outline" className={statusClass(detail.status)}>{statusLabels[detail.status]}</Badge><Badge variant="secondary">{fulfillmentLabel(detail.fulfillment)}</Badge><Badge className={detail.paymentStatus === "paid" ? "bg-emerald-700 text-white" : ""}>{detail.paymentStatus.replace(/_/g, " ")}</Badge></div>
    </SheetHeader>
    <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
      <section className="rounded-lg border p-4">
        <div className="flex items-start justify-between gap-3"><div><h3 className="font-semibold">Restaurant</h3><p className="mt-1 text-sm">{detail.restaurantName}</p><p className="text-xs text-muted-foreground">{detail.cityName ?? detail.citySlug}{detail.restaurantAddress ? ` · ${detail.restaurantAddress}` : ""}</p></div><Button asChild size="sm" variant="outline"><Link href={`/super-admin/restaurants/${detail.restaurantId}`}>View Restaurant</Link></Button></div>
      </section>
      <section className="grid gap-4 rounded-lg border p-4 sm:grid-cols-2">
        <div><h3 className="font-semibold">Customer</h3><p className="mt-2 text-sm">{detail.customerName || "Walk-in guest"}</p>{detail.customerPhone && <a className="text-sm text-primary hover:underline" href={`tel:${detail.customerPhone}`}>{detail.customerPhone}</a>}{detail.customerId && <p className="mt-1 text-xs text-muted-foreground">Registered customer</p>}</div>
        <div><h3 className="font-semibold">Fulfillment</h3>{detail.fulfillment === "delivery" ? <><p className="mt-2 text-sm">{detail.deliveryAddress || "Delivery address not recorded"}</p>{detail.deliveryNotes && <p className="mt-1 text-xs text-muted-foreground">Instructions: {detail.deliveryNotes}</p>}{detail.riderName && <p className="mt-1 text-xs text-muted-foreground">Rider: {detail.riderName}</p>}{mapUrl && <a className="mt-2 inline-flex items-center gap-1 text-xs text-primary hover:underline" href={mapUrl} target="_blank" rel="noreferrer"><MapPin className="size-3" /> Open delivery location</a>}</> : detail.fulfillment === "dine_in" ? <p className="mt-2 text-sm">Table {detail.tableName ?? detail.tableNumber ?? "not recorded"}{detail.waiterName ? ` · ${detail.waiterName}` : ""}</p> : <p className="mt-2 text-sm">Pickup order</p>}</div>
      </section>
      <section className="rounded-lg border">
        <div className="flex items-center justify-between gap-2 border-b px-4 py-3"><h3 className="font-semibold">Items</h3><span className="text-xs text-muted-foreground">{detail.items.reduce((sum, item) => sum + item.quantity, 0)} units</span></div>
        {detail.items.length ? <div className="divide-y">{detail.items.map((item) => <div key={item.id} className="px-4 py-3"><div className="flex justify-between gap-3"><div className="min-w-0"><p className="text-sm font-medium">{item.quantity} × {item.itemName}</p>{item.variantName && <p className="text-xs text-muted-foreground">{item.variantName}</p>}{Array.isArray(item.selectedAddOns) && item.selectedAddOns.length > 0 && <p className="text-xs text-muted-foreground">Add-ons: {item.selectedAddOns.map((addon) => typeof addon === "object" && addon !== null && "name" in addon && typeof addon.name === "string" ? addon.name : "").filter(Boolean).join(", ")}</p>}{Array.isArray(item.dealSelections) && item.dealSelections.map((selection, index) => <p key={`${item.id}-deal-${index}`} className="text-xs text-muted-foreground">• {selection.name}{selection.quantity > 1 ? ` × ${selection.quantity}` : ""}{selection.variantName ? ` · ${selection.variantName}` : ""}</p>)}{item.specialInstructions && <p className="mt-1 text-xs text-muted-foreground">Note: {item.specialInstructions}</p>}</div><p className="shrink-0 text-sm font-semibold">{formatCurrency(item.subtotal)}</p></div></div>)}</div> : <p className="p-4 text-sm text-muted-foreground">No item snapshots were saved for this order.</p>}
      </section>
      <section className="space-y-2 rounded-lg border p-4">
        <h3 className="font-semibold">Payment summary</h3><DetailLine label="Subtotal" value={formatCurrency(detail.subtotal)} />{detail.discount > 0 && <DetailLine label={detail.couponCode ? `Discount · ${detail.couponCode}` : "Discount"} value={`− ${formatCurrency(detail.discount)}`} />}{detail.deliveryFee > 0 && <DetailLine label="Delivery fee" value={formatCurrency(detail.deliveryFee)} />}<Separator className="my-2" /><DetailLine label="Total" value={formatCurrency(detail.total)} emphasized /><DetailLine label="Method" value={detail.paymentMethod} />
        {detail.payments.length > 0 && <div className="space-y-2 border-t pt-3"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Recorded financial events</p>{detail.payments.map((event) => <div key={event.id} className="flex items-start justify-between gap-3 text-xs"><span>{event.type} · {event.direction} · {event.paymentMethod}{event.reference ? ` · Ref ${event.reference}` : ""}{event.reason ? ` · ${event.reason}` : ""}<span className="block text-muted-foreground">{dateTime(event.recordedAt)}</span></span><span className="shrink-0 font-medium">{formatCurrency(event.amount)}</span></div>)}</div>}
        {detail.billingEntries.length > 0 && <div className="space-y-2 border-t pt-3"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Platform billing ledger</p>{detail.billingEntries.map((entry) => <div key={entry.id} className="flex justify-between gap-3 text-xs"><span>{entry.description}<span className="block text-muted-foreground">{dateTime(entry.createdAt)}</span></span><span>{formatCurrency(entry.amount)}</span></div>)}</div>}
        {detail.payments.length === 0 && detail.billingEntries.length === 0 && <p className="border-t pt-3 text-xs text-muted-foreground">No immutable financial events or platform billing entries are linked to this order.</p>}
      </section>
      {(detail.delayReason || detail.rejectionReason || detail.voidReason || detail.isWaste) && <section className="rounded-lg border border-orange-300 bg-orange-50 p-4 text-sm text-orange-950"><div className="flex items-center gap-2 font-semibold"><AlertTriangle className="size-4" /> Order issue</div>{detail.delayReason && <p className="mt-2">Delay: {detail.delayReason}</p>}{detail.rejectionReason && <p className="mt-2">Rejection: {detail.rejectionReason}</p>}{detail.voidReason && <p className="mt-2">Void: {detail.voidReason}</p>}{detail.isWaste && <p className="mt-2">This order is marked as waste.</p>}</section>}
      <section className="rounded-lg border p-4"><h3 className="font-semibold">Order history</h3>{detail.history.length ? <ol className="mt-3 space-y-3">{detail.history.map((entry) => <li key={entry.id} className="border-l-2 border-primary/50 pl-3"><p className="text-sm font-medium">{entry.fromStatus ? `${entry.fromStatus.replace(/_/g, " ")} → ` : "Created as "}{entry.toStatus.replace(/_/g, " ")}</p><p className="text-xs text-muted-foreground">{dateTime(entry.createdAt)} · {entry.actorName ?? "System"}{entry.actorRole ? ` (${entry.actorRole})` : ""} · {entry.source}</p></li>)}</ol> : <p className="mt-2 text-sm text-muted-foreground">No status history was recorded.</p>}</section>
      <section className="rounded-lg border p-4 text-xs text-muted-foreground"><p>Order placed {detail.createdAt ? formatDistanceToNow(new Date(detail.createdAt), { addSuffix: true }) : "at an unknown time"} · Last updated {dateTime(detail.updatedAt)} · Version {detail.orderVersion}</p></section>
    </div>
  </>;
}

function DetailLine({ label, value, emphasized = false }: { label: string; value: string; emphasized?: boolean }) {
  return <div className={`flex justify-between gap-4 text-sm ${emphasized ? "font-bold" : ""}`}><span className="text-muted-foreground">{label}</span><span className="text-right">{value}</span></div>;
}

"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowDownLeft, ArrowLeft, ArrowRight, ArrowUpRight, CalendarDays, Search } from "lucide-react";
import { format, parseISO } from "date-fns";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatCurrency } from "@/lib/utils";
import { getPlatformFeeHistory, getTransactionHistory } from "@/server/actions/super-admin/history";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const key = ["super-admin", "finance", "history"] as const;
type EventRow = NonNullable<Awaited<ReturnType<typeof getTransactionHistory>>["rows"]>[number];

export function HistoryClient() {
  const [searchInput, setSearchInput] = useState(""); const [search, setSearch] = useState("");
  const [city, setCity] = useState(""); const [type, setType] = useState("all"); const [method, setMethod] = useState("all");
  const [from, setFrom] = useState(""); const [to, setTo] = useState(""); const [page, setPage] = useState(1); const [selected, setSelected] = useState<EventRow | null>(null);
  const [source, setSource] = useState<"events" | "tenant-ledger">("events");
  useEffect(() => { const timer = setTimeout(() => { setSearch(searchInput.trim()); setPage(1); }, 300); return () => clearTimeout(timer); }, [searchInput]);
  const query = useQuery({ queryKey: [...key, { page, search, city, type, method, from, to }], queryFn: () => getTransactionHistory({ page, pageSize: 25, search, city, type: type as "all" | "payment" | "refund" | "adjustment", paymentMethod: method as "all" | "COD" | "Cash" | "Card" | "JazzCash" | "EasyPaisa" | "Bank", from: from || undefined, to: to || undefined }), staleTime: 60_000, enabled: source === "events" });
  const ledgerQuery = useQuery({ queryKey: [...key, "tenant-ledger", { page, search, city, from, to }], queryFn: () => getPlatformFeeHistory({ page, pageSize: 25, search, city, from: from || undefined, to: to || undefined }), staleTime: 60_000, enabled: source === "tenant-ledger" });
  const data = query.data;
  if ((source === "events" && query.isLoading) || (source === "tenant-ledger" && ledgerQuery.isLoading)) return <HistorySkeleton />;
  return <div className="space-y-5">
    <PageHeader heading="Financial event history" description="Immutable register payments, refunds, and adjustments recorded by restaurants. Tenant balance ledger entries are a separate legacy record." />
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="w-full sm:w-auto shrink-0">
        <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input className="h-9 w-full pl-9 sm:w-[260px]" placeholder="Search reference, order, restaurant…" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} /></div>
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
        <Select value={city || "all"} onValueChange={(value) => { setCity(value === "all" ? "" : value); setPage(1); }}><SelectTrigger aria-label="City" className="h-9 data-[size=default]:h-9 w-full sm:w-auto sm:min-w-36 px-3 pr-3 text-sm"><SelectValue placeholder="All cities" /></SelectTrigger><SelectContent><SelectItem value="all">All cities</SelectItem>{data?.cities.map((item) => <SelectItem key={item.slug} value={item.slug}>{item.name}</SelectItem>)}</SelectContent></Select>
        {source === "events" && <><Select value={type} onValueChange={(value) => { setType(value); setPage(1); }}><SelectTrigger aria-label="Event type" className="h-9 data-[size=default]:h-9 w-full sm:w-auto sm:min-w-36 px-3 pr-3 text-sm"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All event types</SelectItem><SelectItem value="payment">Payments</SelectItem><SelectItem value="refund">Refunds</SelectItem><SelectItem value="adjustment">Adjustments</SelectItem></SelectContent></Select>
        <Select value={method} onValueChange={(value) => { setMethod(value); setPage(1); }}><SelectTrigger aria-label="Payment method" className="h-9 data-[size=default]:h-9 w-full sm:w-auto sm:min-w-36 px-3 pr-3 text-sm"><SelectValue placeholder="All methods" /></SelectTrigger><SelectContent><SelectItem value="all">All methods</SelectItem>{["COD", "Cash", "Card", "JazzCash", "EasyPaisa", "Bank"].map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select></>}
        <DateFilter label="From date" value={from} onChange={(value) => { setFrom(value); setPage(1); }} />
        <DateFilter label="To date" value={to} onChange={(value) => { setTo(value); setPage(1); }} />
      </div>
    </div>
    <Tabs value={source} onValueChange={(value) => { setSource(value as "events" | "tenant-ledger"); setPage(1); }}><TabsList><TabsTrigger value="events">Register events</TabsTrigger><TabsTrigger value="tenant-ledger">Platform fee / balance ledger</TabsTrigger></TabsList><p className="text-xs text-muted-foreground">Money in/out below describes the restaurant register direction. Fee ledger entries show tenant balance debit/credit instead of cash direction.</p>
    <TabsContent value="events">{query.isError ? <Card><CardContent className="p-8 text-center"><p className="font-medium">Unable to load financial history.</p><Button className="mt-3" variant="outline" onClick={() => void query.refetch()}>Retry</Button></CardContent></Card> : <Card><CardContent className="p-0">
      <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-sm"><thead className="border-b bg-muted/50 text-left text-xs uppercase text-muted-foreground"><tr><th className="p-3">Recorded</th><th className="p-3">Restaurant</th><th className="p-3">Event</th><th className="p-3">Order / reference</th><th className="p-3">Shift / actor</th><th className="p-3 text-right">Direction and amount</th></tr></thead>
      <tbody className="divide-y">{data?.rows.map((row) => { const inbound = row.direction === "in"; const DirectionIcon = inbound ? ArrowDownLeft : ArrowUpRight; return <tr key={row.id} className="cursor-pointer hover:bg-muted/40" onClick={() => setSelected(row)}>
        <td className="p-3 whitespace-nowrap">{new Intl.DateTimeFormat("en-PK", { timeZone: "Asia/Karachi", dateStyle: "medium", timeStyle: "short" }).format(new Date(row.recordedAt))}<span className="block text-xs text-muted-foreground">PKT</span></td>
        <td className="p-3"><span className="font-medium">{row.restaurantName}</span><span className="block text-xs text-muted-foreground">{row.city}</span></td>
        <td className="p-3"><span className="capitalize">{row.type}</span><span className="block text-xs text-muted-foreground">{row.paymentMethod}</span></td>
        <td className="p-3">{row.orderId ? `#${row.orderId}` : "—"}<span className="block max-w-48 truncate text-xs text-muted-foreground">{row.reference || row.id}</span></td>
        <td className="p-3">{row.shiftId ? <span title={row.shiftId}>Register shift</span> : "No shift"}<span className="block text-xs text-muted-foreground">{row.actorName || "Former/deleted user"}</span></td>
        <td className={`p-3 text-right font-semibold tabular-nums ${inbound ? "text-emerald-700" : "text-rose-700"}`}><span className="inline-flex items-center gap-1"><DirectionIcon className="h-4 w-4" />Money {inbound ? "in" : "out"} {formatCurrency(row.amount)}</span></td>
      </tr>; })}{!data?.rows.length && <tr><td colSpan={6} className="p-10 text-center text-muted-foreground">No financial events match these filters.</td></tr>}</tbody>
      </table></div>
      <div className="flex items-center justify-between border-t p-3 text-sm"><span className="text-muted-foreground">{data?.total ?? 0} events · page {data?.page ?? 1} of {data?.pageCount ?? 1}</span><div className="flex gap-2"><Button aria-label="Previous page" size="icon" variant="outline" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}><ArrowLeft className="h-4 w-4" /></Button><Button aria-label="Next page" size="icon" variant="outline" disabled={page >= (data?.pageCount ?? 1)} onClick={() => setPage((value) => value + 1)}><ArrowRight className="h-4 w-4" /></Button></div></div>
    </CardContent></Card>}</TabsContent>
    <TabsContent value="tenant-ledger">{ledgerQuery.isError ? <Card><CardContent className="p-8 text-center"><p>Unable to load platform fee history.</p><Button className="mt-3" variant="outline" onClick={() => void ledgerQuery.refetch()}>Retry</Button></CardContent></Card> : <Card><CardContent className="p-0"><div className="overflow-x-auto"><table className="w-full min-w-[850px] text-sm"><thead className="border-b bg-muted/50 text-left text-xs uppercase text-muted-foreground"><tr><th className="p-3">Recorded (PKT)</th><th className="p-3">Restaurant / city</th><th className="p-3">Entry</th><th className="p-3">Order / description</th><th className="p-3 text-right">Balance movement</th><th className="p-3 text-right">Balance after</th></tr></thead><tbody className="divide-y">{ledgerQuery.data?.rows.map((row) => <tr key={row.id}><td className="p-3">{new Intl.DateTimeFormat("en-PK", { timeZone: "Asia/Karachi", dateStyle: "medium", timeStyle: "short" }).format(new Date(row.createdAt))}</td><td className="p-3">{row.restaurantName}<span className="block text-xs text-muted-foreground">{row.city}</span></td><td className="p-3 capitalize">{row.entryType.replace("_", " ")}</td><td className="p-3">{row.orderId ? `#${row.orderId} · ` : ""}{row.description}</td><td className={`p-3 text-right font-semibold tabular-nums ${row.amount < 0 ? "text-rose-700" : "text-emerald-700"}`}>{row.amount < 0 ? "Tenant debit " : "Tenant credit "}{formatCurrency(Math.abs(row.amount))}</td><td className="p-3 text-right tabular-nums">{formatCurrency(row.balanceAfter)}</td></tr>)}{!ledgerQuery.data?.rows.length && <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">No tenant balance ledger entries found.</td></tr>}</tbody></table></div><div className="flex items-center justify-between border-t p-3 text-sm"><span>{ledgerQuery.data?.total ?? 0} entries · page {ledgerQuery.data?.page ?? 1} of {ledgerQuery.data?.pageCount ?? 1}</span><div className="flex gap-2"><Button size="icon" variant="outline" disabled={page <= 1} onClick={() => setPage((v) => v - 1)}><ArrowLeft className="h-4 w-4" /></Button><Button size="icon" variant="outline" disabled={page >= (ledgerQuery.data?.pageCount ?? 1)} onClick={() => setPage((v) => v + 1)}><ArrowRight className="h-4 w-4" /></Button></div></div></CardContent></Card>}</TabsContent></Tabs>
    <Dialog open={!!selected} onOpenChange={(open) => { if (!open) setSelected(null); }}><DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl"><DialogHeader><DialogTitle>Financial event</DialogTitle><DialogDescription>Immutable event details. Corrections must be recorded as a separate adjustment.</DialogDescription></DialogHeader>{selected && <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">{[
      ["Event ID", selected.id], ["Restaurant", `${selected.restaurantName} (${selected.city})`], ["Type", selected.type], ["Direction", `Money ${selected.direction === "in" ? "in" : "out"} · ${formatCurrency(selected.amount)}`], ["Payment method", selected.paymentMethod], ["Order", selected.orderId ? `#${selected.orderId}` : "None"], ["Shift", selected.shiftId || "None"], ["Shift opened", selected.shiftOpenedAt ? new Date(selected.shiftOpenedAt).toLocaleString("en-PK", { timeZone: "Asia/Karachi" }) : "—"], ["Shift closed", selected.shiftClosedAt ? new Date(selected.shiftClosedAt).toLocaleString("en-PK", { timeZone: "Asia/Karachi" }) : "Open / not recorded"], ["Actor", selected.actorName ? `${selected.actorName} · ${selected.actorPhone || ""}` : "Former/deleted user"], ["Reference", selected.reference || "—"], ["Reason", selected.reason || "—"], ["Recorded at (PKT)", new Date(selected.recordedAt).toLocaleString("en-PK", { timeZone: "Asia/Karachi" })],
    ].map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="break-words font-medium">{value}</dd></div>)}</dl>}</DialogContent></Dialog>
  </div>;
}

function HistorySkeleton() { return <div className="space-y-5"><Skeleton className="h-12 w-72" /><Skeleton className="h-10 w-full" /><Skeleton className="h-96 w-full" /></div>; }

function DateFilter({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const selected = value ? parseISO(value) : undefined;
  return <Popover><PopoverTrigger asChild><Button type="button" variant="outline" aria-label={label} className="h-9 data-[size=default]:h-9 w-full sm:w-auto justify-between gap-2 px-3 text-sm font-normal">
    <span className="truncate">{selected ? format(selected, "dd/MM/yyyy") : label}</span><CalendarDays className="size-4 shrink-0 text-muted-foreground" />
  </Button></PopoverTrigger><PopoverContent align="start" className="w-auto p-0"><Calendar mode="single" selected={selected} onSelect={(date) => onChange(date ? format(date, "yyyy-MM-dd") : "")} /></PopoverContent></Popover>;
}

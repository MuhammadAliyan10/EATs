"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, CheckCircle2, CircleAlert, Search, ShieldCheck, ShieldX, TriangleAlert, Moon } from "lucide-react";
import { toast } from "sonner";
import { getLaunchReadinessDirectory, toggleRestaurantStatus } from "@/server/actions/super-admin/restaurants";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

type ReadinessFilter = "all" | "ready" | "blocked" | "warning";
type PendingActivation = { id: string; name: string; activating: boolean; blockers: string[] } | null;

export function LaunchReadinessClient() {
  const cache = useQueryClient();
  const searchParams = useSearchParams();
  const [search, setSearch] = useState(""); const [term, setTerm] = useState(""); const [page, setPage] = useState(1);
  const [city, setCity] = useState(() => searchParams.get("city") || "all"); const [model, setModel] = useState("all"); const [readiness, setReadiness] = useState<ReadinessFilter>(() => { const value = searchParams.get("readiness"); return value === "ready" || value === "blocked" || value === "warning" ? value : "all"; }); const [active, setActive] = useState("all");
  const [pending, setPending] = useState<PendingActivation>(null);
  useEffect(() => { const timer = window.setTimeout(() => setTerm(search.trim()), 300); return () => window.clearTimeout(timer); }, [search]);
  const query = useQuery({ queryKey: ["super-admin", "launch-readiness", page, term, city, model, readiness, active], queryFn: () => getLaunchReadinessDirectory({ page, pageSize: 20, search: term, city, model: model as "all" | "listing" | "digital" | "commerce", readiness, status: active as "all" | "active" | "inactive" }), staleTime: 15_000 });
  const activate = useMutation({ mutationFn: () => { if (!pending) throw new Error("Select a restaurant."); return toggleRestaurantStatus(pending.id, pending.activating); }, onSuccess: () => { toast.success("Restaurant status updated"); setPending(null); void cache.invalidateQueries({ queryKey: ["super-admin"] }); }, onError: (error: unknown) => toast.error(error instanceof Error ? error.message : "Could not update status") });
  const data = query.data;
  const setFilter = (setter: (value: string) => void, value: string) => { setter(value); setPage(1); };
  return <div className="space-y-5">
    <PageHeader heading="Launch Readiness" description="Review restaurant setup, resolve launch blockers, and activate tenants confidently." />
    {query.isError ? <p role="alert" className="rounded-md border border-destructive/40 p-3 text-sm text-destructive">Readiness data could not be loaded. Refresh to retry; no tenant is assumed ready.</p> : null}
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {([
        ["Ready", data?.summary.ready, "border-emerald-200 bg-emerald-50 text-emerald-800", ShieldCheck, "text-emerald-600"],
        ["Blocked", data?.summary.blocked, "border-red-200 bg-red-50 text-red-800", ShieldX, "text-red-600"],
        ["Warnings", data?.summary.warnings, "border-amber-200 bg-amber-50 text-amber-900", TriangleAlert, "text-amber-600"],
        ["Draft / inactive", data?.summary.inactive, "border-zinc-200 bg-zinc-50 text-zinc-700", Moon, "text-zinc-500"]
      ] as const).map(([label, value, style, Icon, iconColor]) => (
        <div key={label} className={`flex items-center justify-between gap-2 rounded-md border px-3 py-2.5 ${style}`}>
          <div className="flex items-center gap-2">
            <Icon className={`size-4 ${iconColor}`} />
            <span className="text-sm font-medium">{label}</span>
          </div>
          {value === undefined ? <Skeleton className="h-5 w-8" /> : <strong className="text-base font-bold tabular-nums">{value}</strong>}
        </div>
      ))}
    </div>
    <div className="flex flex-col gap-3 rounded-lg border bg-card p-3 md:flex-row md:items-center md:justify-between">
      <div className="relative w-full md:max-w-[280px]">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input className="pl-9" aria-label="Search restaurants" placeholder="Search restaurant…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
      </div>
      <div className="flex flex-wrap items-center gap-2 md:gap-3">
        <Select value={city} onValueChange={(v) => setFilter(setCity, v)}><SelectTrigger className="w-[140px]"><SelectValue placeholder="All cities" /></SelectTrigger><SelectContent><SelectItem value="all">All cities</SelectItem>{(data?.cities ?? []).map((value) => <SelectItem key={value} value={value}>{cityName(value)}</SelectItem>)}</SelectContent></Select>
        <Select value={model} onValueChange={(v) => setFilter(setModel, v)}><SelectTrigger className="w-[140px]"><SelectValue placeholder="All models" /></SelectTrigger><SelectContent><SelectItem value="all">All types</SelectItem><SelectItem value="listing">Listing only</SelectItem><SelectItem value="digital">Digital</SelectItem><SelectItem value="commerce">Full commerce</SelectItem></SelectContent></Select>
        <Select value={readiness} onValueChange={(v) => { setReadiness(v as ReadinessFilter); setPage(1); }}><SelectTrigger className="w-[140px]"><SelectValue placeholder="All readiness" /></SelectTrigger><SelectContent><SelectItem value="all">All readiness</SelectItem><SelectItem value="ready">Ready</SelectItem><SelectItem value="blocked">Blocked</SelectItem><SelectItem value="warning">Warnings</SelectItem></SelectContent></Select>
        <Select value={active} onValueChange={(v) => setFilter(setActive, v)}><SelectTrigger className="w-[150px]"><SelectValue placeholder="Any status" /></SelectTrigger><SelectContent><SelectItem value="all">Active & inactive</SelectItem><SelectItem value="active">Active</SelectItem><SelectItem value="inactive">Draft / inactive</SelectItem></SelectContent></Select>
      </div>
    </div>
    <div className="overflow-hidden rounded-lg border bg-card">
      <div className="flex items-center justify-between border-b px-4 py-3"><h2 className="text-sm font-semibold">Restaurant launch queue</h2><span className="text-xs text-muted-foreground">{data ? `${data.total} restaurants` : "Loading…"}</span></div>
      {query.isLoading ? <div className="space-y-2 p-4">{Array.from({ length: 5 }, (_, index) => <Skeleton key={index} className="h-12 w-full" />)}</div> : query.isError ? null : data?.items.length ? <>
        <div className="hidden md:block"><Table><TableHeader><TableRow><TableHead>Restaurant</TableHead><TableHead>City</TableHead><TableHead>Type / capabilities</TableHead><TableHead>Readiness</TableHead><TableHead>Issues</TableHead><TableHead>Tenant state</TableHead><TableHead>Updated</TableHead><TableHead className="text-right">Action</TableHead></TableRow></TableHeader><TableBody>{data.items.map((row) => <TableRow key={row.id}>
          <TableCell className="font-medium">{row.name}<div className="max-w-48 truncate text-xs font-normal text-muted-foreground">/{row.citySlug}/{row.slug}</div></TableCell><TableCell>{cityName(row.citySlug)}</TableCell>
          <TableCell><Badge variant="secondary" className="capitalize">{row.readiness.model}</Badge><div className="mt-1 max-w-48 text-xs text-muted-foreground">{capabilities(row.features).join(" · ") || "No capabilities"}</div></TableCell>
          <TableCell><ReadinessBadge status={row.readiness.status} active={row.isActive} /></TableCell><TableCell><span className="text-red-700">{row.readiness.blockers.length} blockers</span><span className="mx-1 text-muted-foreground">·</span><span className="text-amber-700">{row.readiness.warnings.length} warnings</span><div className="max-w-56 truncate text-xs text-muted-foreground">{row.readiness.blockers[0]?.title ?? row.readiness.warnings[0]?.title ?? "No actions required"}</div></TableCell>
          <TableCell><Badge variant={row.isActive ? "default" : "outline"} className={row.isActive ? "bg-emerald-700 text-white" : ""}>{row.isActive ? "Active" : "Draft / inactive"}</Badge></TableCell><TableCell className="whitespace-nowrap text-xs text-muted-foreground">{new Date(row.lastUpdatedAt).toLocaleDateString()}</TableCell>
          <TableCell><div className="flex justify-end gap-1"><Button asChild size="sm" variant="outline"><Link href={`/super-admin/restaurants/${row.id}/readiness`}>Review</Link></Button>{row.isActive ? <Button size="sm" className="bg-amber-100 text-amber-800 hover:bg-amber-200" onClick={() => setPending({ id: row.id, name: row.name, activating: false, blockers: [] })}>Pause</Button> : <Button size="sm" disabled={row.readiness.status === "blocked"} onClick={() => setPending({ id: row.id, name: row.name, activating: true, blockers: row.readiness.blockers.map((item) => item.description) })}>Activate</Button>}</div></TableCell>
        </TableRow>)}</TableBody></Table></div>
        <div className="divide-y md:hidden">{data.items.map((row) => <article key={row.id} className="space-y-2 p-3"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><div className="truncate font-semibold">{row.name}</div><div className="truncate text-xs text-muted-foreground">{cityName(row.citySlug)} · {row.slug}</div></div><ReadinessBadge status={row.readiness.status} active={row.isActive} /></div><div className="flex flex-wrap gap-1"><Badge variant="secondary" className="capitalize">{row.readiness.model}</Badge>{capabilities(row.features).map((cap) => <Badge key={cap} variant="outline">{cap}</Badge>)}</div><div className="text-xs"><span className="text-red-700">{row.readiness.blockers.length} blockers</span> · <span className="text-amber-700">{row.readiness.warnings.length} warnings</span>{(row.readiness.blockers[0] ?? row.readiness.warnings[0]) && <p className="mt-1 text-muted-foreground">{(row.readiness.blockers[0] ?? row.readiness.warnings[0]).description}</p>}</div><div className="flex justify-end gap-2"><Button asChild size="sm" variant="outline"><Link href={`/super-admin/restaurants/${row.id}/readiness`}>Review</Link></Button>{!row.isActive && <Button size="sm" disabled={row.readiness.status === "blocked"} onClick={() => setPending({ id: row.id, name: row.name, activating: true, blockers: row.readiness.blockers.map((item) => item.description) })}>Activate</Button>}</div></article>)}</div>
        <div className="flex items-center justify-between border-t px-3 py-2"><span className="text-xs text-muted-foreground">Page {data.page} of {Math.max(1, data.pageCount)}</span><div className="flex gap-2"><Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}><ArrowLeft className="mr-1 size-4" />Previous</Button><Button size="sm" variant="outline" disabled={page >= data.pageCount} onClick={() => setPage(page + 1)}>Next<ArrowRight className="ml-1 size-4" /></Button></div></div>
      </> : <div className="px-4 py-12 text-center text-sm text-muted-foreground">No restaurants match these filters.</div>}
    </div>
    <AlertDialog open={!!pending} onOpenChange={(open) => { if (!open && !activate.isPending) setPending(null); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{pending?.activating ? `Activate ${pending.name}?` : `Pause ${pending?.name}?`}</AlertDialogTitle><AlertDialogDescription>{pending?.activating ? "This makes the tenant visible to customers. Warnings are allowed." : "The public storefront is hidden. Existing orders and records are kept."}{pending?.blockers.length ? ` Resolve these first: ${pending.blockers.join(" · ")}` : ""}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={activate.isPending}>Cancel</AlertDialogCancel><AlertDialogAction disabled={activate.isPending || (!!pending?.activating && !!pending.blockers.length)} onClick={(event) => { event.preventDefault(); activate.mutate(); }}>{activate.isPending ? "Saving…" : pending?.activating ? "Activate" : "Pause"}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
}

function ReadinessBadge({ status, active }: { status: "ready" | "blocked" | "warning"; active: boolean }) { const style = status === "ready" ? "border-emerald-300 bg-emerald-50 text-emerald-800" : status === "warning" ? "border-amber-300 bg-amber-50 text-amber-900" : "border-red-300 bg-red-50 text-red-800"; return <Badge variant="outline" className={style}>{active && status === "blocked" ? "Active · Blocked" : <>{status === "ready" ? <CheckCircle2 className="mr-1 size-3" /> : <CircleAlert className="mr-1 size-3" />}{status === "ready" ? "Ready" : status === "blocked" ? "Blocked" : "Warning"}</>}</Badge>; }
function cityName(value: string) { return value.split("-").map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(" "); }
function capabilities(f: { onlineStore: boolean; dineIn: boolean; pickup: boolean; delivery: boolean; qr: boolean; whatsapp: boolean }) { return [f.onlineStore && "Storefront", f.pickup && "Pickup", f.dineIn && "Dine-in", f.delivery && "Delivery", f.qr && "QR"].filter((x): x is string => typeof x === "string"); }

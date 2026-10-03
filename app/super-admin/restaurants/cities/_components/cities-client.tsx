"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, CircleAlert, MapPin, Plus, Search, Building2, Store, CheckCircle2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { getCities, setCityActive } from "@/server/actions/super-admin/cities";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { CityFormDialog } from "./city-form-dialog";

type CityRow = Awaited<ReturnType<typeof getCities>>["items"][number];

export function CitiesClient() {
  const cache = useQueryClient();
  const [search, setSearch] = useState(""); const [term, setTerm] = useState(""); const [status, setStatus] = useState<"all" | "active" | "inactive">("all"); const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false); const [editing, setEditing] = useState<CityRow | null>(null); const [pendingStatus, setPendingStatus] = useState<CityRow | null>(null);
  useEffect(() => { const timer = window.setTimeout(() => setTerm(search.trim()), 250); return () => window.clearTimeout(timer); }, [search]);
  const query = useQuery({ queryKey: ["super-admin", "cities", page, term, status], queryFn: () => getCities({ page, pageSize: 20, search: term, status }), staleTime: 20_000 });
  const statusMutation = useMutation({ mutationFn: () => { if (!pendingStatus) throw new Error("Select a city first."); return setCityActive({ id: pendingStatus.id, isActive: !pendingStatus.isActive, confirmLiveOrders: pendingStatus.liveOrderCount > 0 }); }, onSuccess: () => { toast.success(pendingStatus?.isActive ? "City deactivated" : "City activated"); setPendingStatus(null); void cache.invalidateQueries({ queryKey: ["super-admin", "cities"] }); void cache.invalidateQueries({ queryKey: ["super-admin", "restaurants"] }); }, onError: (error: unknown) => toast.error(error instanceof Error ? error.message : "Could not update city") });
  const data = query.data;
  function edit(city: CityRow) { setEditing({ ...city }); setFormOpen(true); }
  function add() { setEditing(null); setFormOpen(true); }
  return <div className="space-y-5">
    <PageHeader heading="Cities" description="Control which city marketplaces are prepared and publicly available." />
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <Kpi label="Active cities" value={data?.kpis.activeCities} style="border-emerald-200 bg-emerald-50 text-emerald-800" iconColor="text-emerald-600" Icon={CheckCircle2} />
      <Kpi label="Total cities" value={data?.kpis.totalCities} style="border-zinc-200 bg-zinc-50 text-zinc-700" iconColor="text-zinc-500" Icon={Building2} />
      <Kpi label="Active restaurants" value={data?.kpis.activeRestaurants} style="border-sky-200 bg-sky-50 text-sky-800" iconColor="text-sky-600" Icon={Store} />
      <Kpi label="No active restaurants" value={data?.kpis.citiesWithoutActiveRestaurants} style="border-amber-200 bg-amber-50 text-amber-900" iconColor="text-amber-600" Icon={TriangleAlert} />
    </div>
    <div className="flex flex-col gap-3 rounded-lg border bg-card p-3 sm:flex-row sm:items-center">
      <div className="relative min-w-0 flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input aria-label="Search cities" className="pl-9" placeholder="Search city or slug…" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} /></div>
      <Select value={status} onValueChange={(value) => { setStatus(value as typeof status); setPage(1); }}><SelectTrigger className="w-full sm:w-40"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All statuses</SelectItem><SelectItem value="active">Active</SelectItem><SelectItem value="inactive">Inactive</SelectItem></SelectContent></Select>
      <Button onClick={add} className="shrink-0"><Plus className="mr-2 size-4" />Add City</Button>
    </div>
    <div className="overflow-hidden rounded-lg border bg-card">
      <div className="flex items-center justify-between border-b px-4 py-3"><h2 className="text-sm font-semibold">City marketplaces</h2><span className="text-xs text-muted-foreground">{data ? `${data.total} cities` : "Loading…"}</span></div>
      {query.isLoading ? <div className="space-y-2 p-4">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-12 w-full" />)}</div> : query.isError ? <div role="alert" className="p-8 text-center text-sm text-destructive">Could not load cities. Refresh to retry.</div> : data?.items.length ? <>
        <div className="hidden overflow-x-auto lg:block"><Table><TableHeader><TableRow><TableHead>City</TableHead><TableHead>Country</TableHead><TableHead>Path</TableHead><TableHead>Status</TableHead><TableHead>Restaurants</TableHead><TableHead>Ordering enabled</TableHead><TableHead>Readiness issues</TableHead><TableHead>Created</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader><TableBody>{data.items.map((city) => <TableRow key={city.id}>
          <TableCell><Link href={`/super-admin/restaurants/cities/${encodeURIComponent(city.slug)}`} className="font-medium hover:text-primary hover:underline">{city.name}</Link><div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">{city.region ? <span>{city.region}</span> : null}<span>{city.mapRegionName ? `Map: ${city.mapRegionName} tehsil` : "Map region not assigned"}</span></div></TableCell><TableCell className="whitespace-nowrap text-muted-foreground">{city.country}</TableCell><TableCell className="whitespace-nowrap"><span className="text-muted-foreground">/{city.slug || "(empty)"}</span>{city.legacySlug ? <Badge variant="outline" className="ml-2 border-amber-300 bg-amber-50 text-amber-900"><CircleAlert className="mr-1 size-3" />Review slug</Badge> : null}</TableCell>
          <TableCell><StatusBadge active={city.isActive} /></TableCell><TableCell><div>{city.activeRestaurantCount} active / {city.restaurantCount} total</div><div className="text-xs text-muted-foreground">{city.restaurantCount - city.activeRestaurantCount} inactive</div></TableCell><TableCell>{city.orderingRestaurantCount}</TableCell><TableCell>{city.blockedRestaurantCount ? <Link className="font-medium text-amber-700 hover:underline" href={`/super-admin/restaurants/launch-readiness?city=${encodeURIComponent(city.slug)}&readiness=blocked`}>{city.blockedRestaurantCount} blocked</Link> : <span className="text-muted-foreground">0</span>}</TableCell><TableCell className="whitespace-nowrap text-xs text-muted-foreground">{new Date(city.createdAt).toLocaleDateString()}</TableCell><TableCell><div className="flex justify-end gap-1"><Button asChild size="sm" className="bg-sky-100 text-sky-800 hover:bg-sky-200 shadow-none"><Link href={`/super-admin/restaurants/cities/${encodeURIComponent(city.slug)}`}>Manage</Link></Button><Button size="sm" className="bg-slate-100 text-slate-800 hover:bg-slate-200 shadow-none" onClick={() => edit(city)}>Edit</Button><Button size="sm" className={city.isActive ? "bg-rose-100 text-rose-800 hover:bg-rose-200 shadow-none" : "bg-emerald-100 text-emerald-800 hover:bg-emerald-200 shadow-none"} onClick={() => setPendingStatus(city)}>{city.isActive ? "Deactivate" : "Activate"}</Button></div></TableCell>
        </TableRow>)}</TableBody></Table></div>
        <div className="divide-y lg:hidden">{data.items.map((city) => <article key={city.id} className="space-y-3 p-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><Link href={`/super-admin/restaurants/cities/${encodeURIComponent(city.slug)}`} className="font-semibold hover:underline">{city.name}</Link><p className="truncate text-xs text-muted-foreground">/{city.slug || "(empty legacy slug)"} · {city.region || city.country}</p>{city.legacySlug ? <Badge variant="outline" className="mt-1 border-amber-300 bg-amber-50 text-amber-900">Review legacy slug</Badge> : null}</div><StatusBadge active={city.isActive} /></div><div className="grid grid-cols-3 gap-2 rounded-md bg-muted/50 p-2 text-center"><MiniCount label="Restaurants" value={`${city.activeRestaurantCount}/${city.restaurantCount}`} /><MiniCount label="Ordering" value={city.orderingRestaurantCount} /><MiniCount label="Blocked" value={city.blockedRestaurantCount} /></div><div className="flex flex-wrap justify-between gap-2"><Button size="sm" className="bg-slate-100 text-slate-800 hover:bg-slate-200 shadow-none" onClick={() => edit(city)}>Edit</Button><div className="flex gap-2"><Button asChild size="sm" className="bg-sky-100 text-sky-800 hover:bg-sky-200 shadow-none"><Link href={`/super-admin/restaurants/cities/${encodeURIComponent(city.slug)}`}>Manage <ArrowRight className="ml-1 size-4" /></Link></Button><Button size="sm" className={city.isActive ? "bg-rose-100 text-rose-800 hover:bg-rose-200 shadow-none" : "bg-emerald-100 text-emerald-800 hover:bg-emerald-200 shadow-none"} onClick={() => setPendingStatus(city)}>{city.isActive ? "Deactivate" : "Activate"}</Button></div></div></article>)}</div>
        <div className="flex items-center justify-between border-t px-4 py-3"><p className="text-xs text-muted-foreground">Page {data.page} of {Math.max(data.pageCount, 1)}</p><div className="flex gap-2"><Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}><ArrowLeft className="mr-1 size-4" />Previous</Button><Button size="sm" variant="outline" disabled={page >= data.pageCount} onClick={() => setPage((value) => value + 1)}>Next<ArrowRight className="ml-1 size-4" /></Button></div></div>
      </> : <div className="px-4 py-14 text-center"><MapPin className="mx-auto mb-3 size-9 text-muted-foreground/60" /><p className="font-medium">No cities found</p><p className="mt-1 text-sm text-muted-foreground">{search || status !== "all" ? "Change the search or status filter." : "Add a city to prepare a marketplace."}</p><Button onClick={add} variant="outline" size="sm" className="mt-4"><Plus className="mr-2 size-4" />Add City</Button></div>}
    </div>
    <CityFormDialog key={`${formOpen}-${editing?.id ?? "new"}`} open={formOpen} onOpenChange={setFormOpen} city={editing} />
    <AlertDialog open={!!pendingStatus} onOpenChange={(open) => { if (!open) setPendingStatus(null); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{pendingStatus?.isActive ? `Deactivate ${pendingStatus.name}?` : `Activate ${pendingStatus?.name}?`}</AlertDialogTitle><AlertDialogDescription>{pendingStatus?.isActive ? <>This hides the city from new public discovery and city selection. Its {pendingStatus.restaurantCount} restaurant records and order history will be preserved; no restaurant will be automatically deactivated.{pendingStatus.activeRestaurantCount > 0 ? <span className="mt-2 block font-medium text-amber-800">{pendingStatus.activeRestaurantCount} restaurants are currently active.{pendingStatus.liveOrderCount > 0 ? ` ${pendingStatus.liveOrderCount} live orders are in progress; confirm that operations are ready before continuing.` : ""}</span> : null}</> : "This makes the city available in public city selection. The city can be activated before it has any restaurants."}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={statusMutation.isPending}>Cancel</AlertDialogCancel><AlertDialogAction disabled={statusMutation.isPending} onClick={(event) => { event.preventDefault(); statusMutation.mutate(); }}>{statusMutation.isPending ? "Saving…" : pendingStatus?.isActive ? "Deactivate city" : "Activate city"}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
}

function Kpi({ label, value, style, Icon, iconColor }: { label: string; value: number | undefined; style: string; Icon: typeof Store; iconColor: string }) {
  return (
    <div className={`flex items-center justify-between gap-2 rounded-md border px-3 py-2.5 ${style}`}>
      <div className="flex items-center gap-2">
        <Icon className={`size-4 ${iconColor}`} />
        <span className="text-sm font-medium">{label}</span>
      </div>
      {value === undefined ? <Skeleton className="h-5 w-8" /> : <strong className="text-base font-bold tabular-nums">{value.toLocaleString()}</strong>}
    </div>
  );
}
function StatusBadge({ active }: { active: boolean }) { return <Badge variant="outline" className={active ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-zinc-300 bg-zinc-50 text-zinc-700"}>{active ? "Active" : "Inactive"}</Badge>; }
function MiniCount({ label, value }: { label: string; value: number | string }) { return <div><div className="text-xs font-semibold tabular-nums">{value}</div><div className="text-[10px] text-muted-foreground">{label}</div></div>; }

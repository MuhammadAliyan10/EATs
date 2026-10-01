"use client";

import Link from "next/link";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Building2, CheckCircle2, CircleAlert, Search, Store } from "lucide-react";
import { getRestaurantDirectory, toggleRestaurantStatus } from "@/server/actions/super-admin/restaurants";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { StatusConfirm } from "./status-confirm";

export function RestaurantsClient() {
  const client = useQueryClient();
  const searchParams = useSearchParams();
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [city, setCity] = useState(() => searchParams.get("city") || "all");
  const [status, setStatus] = useState<"all" | "active" | "inactive">("all");
  const [model, setModel] = useState<"all" | "listing" | "digital" | "commerce">("all");
  const [readiness, setReadiness] = useState<"all" | "ready" | "needs_setup" | "warning">("all");
  const [pendingStatus, setPendingStatus] = useState<{ id: string; name: string; active: boolean } | null>(null);

  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(timeout);
  }, [search]);

  const query = useQuery({
    queryKey: ["super-admin", "restaurants", page, debouncedSearch, city, status, model, readiness],
    queryFn: () => getRestaurantDirectory({ page, pageSize: 20, search: debouncedSearch, city, status, model, readiness }),
    staleTime: 30_000,
  });
  const mutation = useMutation({
    mutationFn: () => {
      if (!pendingStatus) throw new Error("Choose a restaurant first.");
      return toggleRestaurantStatus(pendingStatus.id, pendingStatus.active);
    },
    onSuccess: () => { toast.success("Restaurant status updated"); setPendingStatus(null); void client.invalidateQueries({ queryKey: ["super-admin", "restaurants"] }); },
    onError: (error: unknown) => toast.error(error instanceof Error ? error.message : "Could not update status"),
  });
  const data = query.data;

  function changeFilter<T extends string>(setter: (value: T) => void, value: T) { setter(value); setPage(1); }
  return (
    <div className="space-y-6">
      <PageHeader heading="All Restaurants" description="Review tenant setup, capabilities and launch status." />
      <div className="flex flex-col gap-3 rounded-xl border bg-card p-4 md:flex-row md:items-center">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search name, slug or city…" className="pl-9" aria-label="Search restaurants" />
        </div>
        <Select value={city} onValueChange={(value) => changeFilter(setCity, value)}><SelectTrigger className="w-full md:w-44"><SelectValue placeholder="All cities" /></SelectTrigger><SelectContent><SelectItem value="all">All cities</SelectItem>{(data?.cities ?? []).map((value) => <SelectItem key={value} value={value}>{cityName(value)}</SelectItem>)}</SelectContent></Select>
        <Select value={status} onValueChange={(value) => changeFilter(setStatus, value as typeof status)}><SelectTrigger className="w-full md:w-36"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All statuses</SelectItem><SelectItem value="active">Active</SelectItem><SelectItem value="inactive">Draft / paused</SelectItem></SelectContent></Select>
        <Select value={model} onValueChange={(value) => changeFilter(setModel, value as typeof model)}><SelectTrigger className="w-full md:w-44"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All models</SelectItem><SelectItem value="listing">Listing only</SelectItem><SelectItem value="digital">Digital ordering</SelectItem><SelectItem value="commerce">Full commerce</SelectItem></SelectContent></Select>
        <Select value={readiness} onValueChange={(value) => changeFilter(setReadiness, value as typeof readiness)}><SelectTrigger className="w-full md:w-40"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All readiness</SelectItem><SelectItem value="ready">Ready</SelectItem><SelectItem value="warning">Warnings</SelectItem><SelectItem value="needs_setup">Blocked</SelectItem></SelectContent></Select>
        <Button asChild className="shrink-0"><Link href="/super-admin/restaurants/new"><Store className="mr-2 size-4" />Add Restaurant</Link></Button>
      </div>

      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="flex items-center justify-between border-b px-4 py-3"><div className="font-medium">Restaurant directory</div><div className="text-sm text-muted-foreground">{data ? `${data.total} total` : "Loading…"}</div></div>
        {query.isLoading ? <div className="space-y-3 p-4">{Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-16 w-full" />)}</div> : query.isError ? <div className="p-8 text-center text-sm text-destructive">Could not load restaurants. Refresh to retry.</div> : data?.items.length ? <>
          <div className="hidden overflow-x-auto md:block"><table className="w-full text-sm"><thead className="bg-muted/50 text-left text-xs uppercase text-muted-foreground"><tr><th className="px-4 py-3">Restaurant</th><th className="px-4 py-3">Model / Plan</th><th className="px-4 py-3">Capabilities</th><th className="px-4 py-3">Commercial</th><th className="px-4 py-3">Readiness</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Created</th><th className="px-4 py-3 text-right">Action</th></tr></thead>
            <tbody className="divide-y">{data.items.map((restaurant) => <tr key={restaurant.id} className="align-middle hover:bg-muted/20">
              <td className="px-4 py-3"><div className="flex items-center gap-3"><RestaurantLogo name={restaurant.name} logoUrl={restaurant.logoUrl} /><div className="min-w-0"><Link className="block max-w-56 truncate font-medium hover:underline" href={`/super-admin/restaurants/${restaurant.id}`}>{restaurant.name}</Link><div className="text-xs text-muted-foreground">{cityName(restaurant.citySlug)} · /{restaurant.slug}</div></div></div></td>
              <td className="px-4 py-3"><Badge variant="secondary">{modelName(restaurant.model)}</Badge><div className="mt-1 text-xs capitalize text-muted-foreground">{restaurant.subscriptionTier}</div></td>
              <td className="max-w-52 px-4 py-3"><div className="flex flex-wrap gap-1">{capabilities(restaurant.features).map((label) => <Badge key={label} variant="outline" className="font-normal">{label}</Badge>)}</div></td>
              <td className="px-4 py-3 text-xs text-muted-foreground"><div>{restaurant.commissionRate}% commission</div><div>Rs. {restaurant.fixedFeePerOrder}/order</div></td>
              <td className="px-4 py-3"><ReadinessBadge status={restaurant.readiness} /></td>
              <td className="px-4 py-3"><Badge variant={restaurant.isActive ? "default" : "outline"} className={restaurant.isActive ? "bg-emerald-600 text-white hover:bg-emerald-600" : ""}>{restaurant.isActive ? "Active" : "Draft / paused"}</Badge></td>
              <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">{new Date(restaurant.createdAt).toLocaleDateString()}</td>
              <td className="px-4 py-3 text-right"><div className="inline-flex items-center gap-2"><StatusConfirm name={restaurant.name} active={restaurant.isActive} onConfirm={(active) => setPendingStatus({ id: restaurant.id, name: restaurant.name, active })} /><Button asChild size="sm" variant="outline"><Link href={`/super-admin/restaurants/${restaurant.id}`}>Manage</Link></Button></div></td>
            </tr>)}</tbody></table></div>
          <div className="divide-y md:hidden">{data.items.map((restaurant) => <article key={restaurant.id} className="space-y-3 p-4"><div className="flex items-start gap-3"><RestaurantLogo name={restaurant.name} logoUrl={restaurant.logoUrl} /><div className="min-w-0 flex-1"><Link href={`/super-admin/restaurants/${restaurant.id}`} className="block truncate font-semibold">{restaurant.name}</Link><p className="truncate text-xs text-muted-foreground">{cityName(restaurant.citySlug)} · /{restaurant.slug}</p><p className="text-xs text-muted-foreground">Added {new Date(restaurant.createdAt).toLocaleDateString()}</p></div><Badge variant={restaurant.isActive ? "default" : "outline"} className={restaurant.isActive ? "bg-emerald-600 text-white" : ""}>{restaurant.isActive ? "Active" : "Draft"}</Badge></div><div className="flex flex-wrap gap-1"><Badge variant="secondary">{modelName(restaurant.model)}</Badge><Badge variant="outline">{restaurant.subscriptionTier}</Badge><ReadinessBadge status={restaurant.readiness} />{capabilities(restaurant.features).map((label) => <Badge key={label} variant="outline" className="font-normal">{label}</Badge>)}</div><div className="flex items-center justify-between border-t pt-3"><span className="text-xs text-muted-foreground">{restaurant.commissionRate}% commission · Rs. {restaurant.fixedFeePerOrder}/order</span><div className="flex gap-2"><StatusConfirm name={restaurant.name} active={restaurant.isActive} onConfirm={(active) => setPendingStatus({ id: restaurant.id, name: restaurant.name, active })} /><Button asChild size="sm" variant="outline"><Link href={`/super-admin/restaurants/${restaurant.id}`}>Manage</Link></Button></div></div></article>)}</div>
          <div className="flex items-center justify-between border-t px-4 py-3"><p className="text-xs text-muted-foreground">Page {data.page} of {Math.max(1, data.pageCount)}</p><div className="flex gap-2"><Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}><ArrowLeft className="mr-1 size-4" />Previous</Button><Button variant="outline" size="sm" disabled={page >= data.pageCount} onClick={() => setPage((value) => Math.min(data.pageCount, value + 1))}>Next<ArrowRight className="ml-1 size-4" /></Button></div></div>
        </> : <div className="px-4 py-14 text-center"><Building2 className="mx-auto mb-3 size-9 text-muted-foreground/60" /><p className="font-medium">No restaurants found</p><p className="mt-1 text-sm text-muted-foreground">Adjust the filters or add a restaurant.</p></div>}
      </div>
      <StatusConfirmDialog pending={pendingStatus} busy={mutation.isPending} onOpenChange={(open) => { if (!open) setPendingStatus(null); }} onConfirm={() => mutation.mutate()} />
    </div>
  );
}

import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
function StatusConfirmDialog({ pending, busy, onOpenChange, onConfirm }: { pending: { name: string; active: boolean } | null; busy: boolean; onOpenChange: (open: boolean) => void; onConfirm: () => void }) {
  return <AlertDialog open={!!pending} onOpenChange={onOpenChange}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{pending?.active ? "Launch this restaurant?" : "Pause this restaurant?"}</AlertDialogTitle><AlertDialogDescription>{pending?.active ? `Activating ${pending.name} makes its configured storefront available to customers.` : `Pausing ${pending?.name} hides its storefront and stops new customer orders. Existing records are kept.`}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel><AlertDialogAction disabled={busy} onClick={(event) => { event.preventDefault(); onConfirm(); }}>{busy ? "Saving…" : pending?.active ? "Activate restaurant" : "Pause restaurant"}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>;
}
function RestaurantLogo({ name, logoUrl }: { name: string; logoUrl: string | null }) {
  return <Avatar className="size-10 rounded-lg border"><AvatarFallback className="rounded-lg bg-muted text-xs">{name.slice(0, 2).toUpperCase()}</AvatarFallback>{logoUrl ? <Image src={logoUrl} alt="" fill unoptimized className="rounded-lg object-cover" /> : null}</Avatar>;
}
function ReadinessBadge({ status }: { status: "ready" | "warning" | "needs_setup" }) { const blocked = status === "needs_setup"; const warning = status === "warning"; return <Badge variant="outline" className={blocked ? "gap-1 border-red-300 bg-red-50 text-red-800" : warning ? "gap-1 border-amber-300 bg-amber-50 text-amber-900" : "gap-1 border-emerald-300 bg-emerald-50 text-emerald-800"}>{blocked || warning ? <CircleAlert className="size-3" /> : <CheckCircle2 className="size-3" />}{blocked ? "Blocked" : warning ? "Warning" : "Ready"}</Badge>; }
function cityName(value: string) { return value.split("-").map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(" "); }
function modelName(model: string) { return model === "listing" ? "Listing only" : model === "digital" ? "Digital ordering" : "Full commerce"; }
function capabilities(features: { onlineStore: boolean; dineIn: boolean; pickup: boolean; delivery: boolean; qr: boolean; whatsapp: boolean }) {
  return [features.onlineStore && "Storefront", features.dineIn && "Dine-in", features.pickup && "Pickup", features.delivery && "Delivery", features.qr && "QR", features.whatsapp && "WhatsApp"].filter((value): value is string => typeof value === "string");
}

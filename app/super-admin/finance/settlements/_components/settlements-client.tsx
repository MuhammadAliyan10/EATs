"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, ArrowRight, Search } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency } from "@/lib/utils";
import { getTenantBalances, recordTenantFeeCollection } from "@/server/actions/super-admin/settlements";

const key = ["super-admin", "finance", "settlements"] as const;

export function SettlementsClient() {
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [city, setCity] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<{ id: string; name: string; balance: number } | null>(null);
  const [amount, setAmount] = useState("");
  const [notes, setNotes] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const client = useQueryClient();

  useEffect(() => {
    const timer = setTimeout(() => { setSearch(searchInput.trim()); setPage(1); }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const query = useQuery({
    queryKey: [...key, { page, search, city }],
    queryFn: () => getTenantBalances({ page, pageSize: 25, search, city }),
    staleTime: 2 * 60_000,
  });
  const mutation = useMutation({
    mutationFn: () => {
      if (!selected) throw new Error("Select a restaurant.");
      const parsedAmount = Number(amount);
      if (!Number.isSafeInteger(parsedAmount) || parsedAmount <= 0) throw new Error("Enter a whole PKR amount.");
      if (!idempotencyKey) throw new Error("Collection confirmation is not ready. Close and reopen the dialog.");
      return recordTenantFeeCollection({ restaurantId: selected.id, amount: parsedAmount, notes, idempotencyKey });
    },
    onSuccess: (result) => {
      toast.success(result.replayed ? "This collection was already recorded." : "Platform fee collection recorded.");
      setSelected(null); setAmount(""); setNotes(""); setIdempotencyKey("");
      void client.invalidateQueries({ queryKey: key });
      void client.invalidateQueries({ queryKey: ["super-admin", "finance", "history"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not record collection."),
  });

  const data = query.data;
  if (query.isLoading) return <SettlementsSkeleton />;

  return <div className="space-y-6">
    <PageHeader heading="Restaurant fee balances" description="Review tenant platform-fee balances and record collections received. This ledger does not represent restaurant payouts." />
    <Card className="border-amber-200 bg-amber-50/70"><CardContent className="flex gap-3 p-4 text-sm text-amber-950">
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
      <p>Period-based restaurant settlements, payout statuses, and payout statements are not supported by the current database schema. Do not use this screen to record money paid out to a restaurant.</p>
    </CardContent></Card>
    {data && <div className="grid gap-3 sm:grid-cols-2"><Card><CardContent className="p-4"><p className="text-sm text-muted-foreground">Outstanding platform fees</p><p className="mt-1 text-2xl font-semibold tabular-nums">{formatCurrency(data.summary.outstandingAmount)}</p><p className="text-xs text-muted-foreground">Sum of signed immutable tenant ledger entries</p></CardContent></Card><Card><CardContent className="p-4"><p className="text-sm text-muted-foreground">Restaurants with outstanding balance</p><p className="mt-1 text-2xl font-semibold tabular-nums">{data.summary.restaurantsOwing}</p><p className="text-xs text-muted-foreground">Ledger balance below zero</p></CardContent></Card></div>}
    {!!data?.summary.mismatchedRestaurants && <Card className="border-rose-300 bg-rose-50"><CardContent className="p-4 text-sm text-rose-950">{data.summary.mismatchedRestaurants} restaurant balance snapshot(s) do not match their immutable ledger total. Collections are blocked for mismatched tenants until reconciled.</CardContent></Card>}
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="w-full sm:w-auto shrink-0">
        <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input className="h-9 w-full pl-9 sm:w-[300px]" placeholder="Search restaurants (debounced)…" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} /></div>
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
        <Select value={city || "all"} onValueChange={(value) => { setCity(value === "all" ? "" : value); setPage(1); }}><SelectTrigger aria-label="Filter by city" className="h-9 data-[size=default]:h-9 w-full sm:w-auto sm:min-w-36 px-3 pr-3 text-sm"><SelectValue placeholder="All cities" /></SelectTrigger><SelectContent><SelectItem value="all">All cities</SelectItem>{data?.cities.map((item) => <SelectItem key={item.slug} value={item.slug}>{item.name}</SelectItem>)}</SelectContent></Select>
      </div>
    </div>
    {query.isError ? <Card><CardContent className="p-8 text-center"><p className="font-medium">Unable to load restaurant finance balances.</p><Button className="mt-3" variant="outline" onClick={() => void query.refetch()}>Retry</Button></CardContent></Card> : <>
      <Card><CardContent className="p-0"><div className="overflow-x-auto"><table className="w-full min-w-[760px] text-sm">
        <thead className="border-b bg-muted/50 text-left text-xs uppercase text-muted-foreground"><tr><th className="p-3">Restaurant</th><th className="p-3">City</th><th className="p-3">Status</th><th className="p-3 text-right">Tenant balance</th><th className="p-3 text-right">Recorded fee collections</th><th className="p-3 text-right">Action</th></tr></thead>
        <tbody className="divide-y">{data?.rows.map((row) => <tr key={row.id}>
          <td className="p-3"><span className="font-medium">{row.name}</span><span className="mt-0.5 block text-xs text-muted-foreground">{row.slug}</span></td>
          <td className="p-3">{row.cityName}<span className="block text-xs text-muted-foreground">{row.isActive ? "Active" : "Inactive"}{!row.reconciles ? " · Balance mismatch" : ""}</span></td>
          <td className={`p-3 text-right font-semibold tabular-nums ${row.ledgerBalance < 0 ? "text-rose-600" : row.ledgerBalance > 0 ? "text-emerald-700" : "text-muted-foreground"}`}>
            {row.ledgerBalance < 0 ? `Owes Eats ${formatCurrency(-row.ledgerBalance)}` : row.ledgerBalance > 0 ? `Credit ${formatCurrency(row.ledgerBalance)}` : formatCurrency(0)}
          </td>
          <td className="p-3 text-right">{row.collectionCount}</td>
          <td className="p-3 text-right"><Button size="sm" variant="outline" disabled={row.ledgerBalance >= 0 || !row.reconciles} onClick={() => { setSelected({ id: row.id, name: row.name, balance: row.ledgerBalance }); setAmount(String(-row.ledgerBalance)); setIdempotencyKey(crypto.randomUUID()); }}>Record collection</Button></td>
        </tr>)}
        {!data?.rows.length && <tr><td colSpan={6} className="p-10 text-center text-muted-foreground">No restaurants match these filters.</td></tr>}</tbody>
      </table></div>
      <div className="flex items-center justify-between border-t p-3 text-sm"><span className="text-muted-foreground">{data?.total ?? 0} restaurants · page {data?.page ?? 1} of {data?.pageCount ?? 1}</span><div className="flex gap-2"><Button aria-label="Previous page" size="icon" variant="outline" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}><ArrowLeft className="h-4 w-4" /></Button><Button aria-label="Next page" size="icon" variant="outline" disabled={page >= (data?.pageCount ?? 1)} onClick={() => setPage((value) => value + 1)}><ArrowRight className="h-4 w-4" /></Button></div></div>
      </CardContent></Card>
    </>}

    {selected && <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !mutation.isPending) { setSelected(null); setIdempotencyKey(""); } }}>
      <section role="dialog" aria-modal="true" aria-labelledby="collection-title" className="w-full max-w-lg space-y-4 rounded-xl border bg-background p-5 shadow-xl">
        <div><h2 id="collection-title" className="text-lg font-semibold">Record platform-fee collection</h2><p className="text-sm text-muted-foreground">{selected.name}. Current balance indicates Eats is owed {formatCurrency(-selected.balance)}.</p></div>
        <label className="block space-y-1.5 text-sm font-medium">Amount received (whole PKR)<Input type="number" min={1} max={-selected.balance} step={1} value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
        <label className="block space-y-1.5 text-sm font-medium">Reference or note (optional)<Input maxLength={255} value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
        <div className="flex justify-end gap-2"><Button variant="outline" disabled={mutation.isPending} onClick={() => { setSelected(null); setIdempotencyKey(""); }}>Cancel</Button><Button disabled={mutation.isPending || !amount} onClick={() => mutation.mutate()}>{mutation.isPending ? "Recording…" : "Confirm collection"}</Button></div>
      </section>
    </div>}
  </div>;
}

function SettlementsSkeleton() { return <div className="space-y-5"><Skeleton className="h-12 w-72" /><Skeleton className="h-16 w-full" /><Skeleton className="h-10 w-full" /><Skeleton className="h-96 w-full" /></div>; }

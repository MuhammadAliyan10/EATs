"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Armchair, Loader2, Plus, Users } from "lucide-react";
import { toast } from "sonner";
import { saveRestaurantTable } from "@/server/actions/tables";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { getRestaurantTables } from "@/server/actions/tables";

type RestaurantTable = Pick<Extract<Awaited<ReturnType<typeof getRestaurantTables>>, { success: true }>['data'][number], "id" | "name" | "capacity" | "isActive" | "hallType" | "tableZone" | "activeOrderCount">;
type TableForm = { name: string; capacity: string; hallType: "general" | "family"; tableZone: "general" | "outdoor" | "family"; isActive: boolean };
const emptyForm: TableForm = { name: "", capacity: "4", hallType: "general", tableZone: "general", isActive: true };

export function RestaurantTablesManager({ initialTables, initialError }: { initialTables: RestaurantTable[]; initialError: string | null }) {
  const router = useRouter();
  const [tables, setTables] = useState(initialTables);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<RestaurantTable | null>(null);
  const [form, setForm] = useState<TableForm>(emptyForm);
  const [pending, startTransition] = useTransition();

  const openCreate = () => { setEditing(null); setForm(emptyForm); setOpen(true); };
  const openEdit = (table: RestaurantTable) => {
    setEditing(table);
    setForm({ name: table.name, capacity: String(table.capacity), hallType: table.hallType, tableZone: table.tableZone, isActive: table.isActive });
    setOpen(true);
  };

  const save = () => startTransition(async () => {
    const capacity = Number(form.capacity);
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 50) { toast.error("Capacity must be between 1 and 50."); return; }
    const result = await saveRestaurantTable({ ...form, capacity }, editing?.id);
    if (!result.success) { toast.error(result.error); return; }
    toast.success(editing ? "Table updated." : "Table added.");
    setTables((current) => {
      const next: RestaurantTable = { id: result.tableId, ...form, capacity, activeOrderCount: editing?.activeOrderCount ?? 0 };
      return editing ? current.map((table) => table.id === editing.id ? next : table).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" })) : [...current, next].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
    });
    setOpen(false);
    router.refresh();
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm text-muted-foreground">{tables.length} table{tables.length === 1 ? "" : "s"} configured</div>
        <Button onClick={openCreate}><Plus className="mr-2 h-4 w-4" />Add table</Button>
      </div>
      {initialError && <div role="alert" className="border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">{initialError}</div>}
      {tables.length === 0 ? (
        <Card><CardContent className="flex min-h-56 flex-col items-center justify-center gap-3 text-center">
          <Armchair className="h-9 w-9 text-muted-foreground" />
          <div><h2 className="font-semibold">No tables yet</h2><p className="mt-1 text-sm text-muted-foreground">Add your dine-in tables to make them available when creating orders.</p></div>
          <Button variant="outline" onClick={openCreate}><Plus className="mr-2 h-4 w-4" />Add your first table</Button>
        </CardContent></Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {tables.map((table) => <Card key={table.id} className={!table.isActive ? "opacity-70" : undefined}>
            <CardContent className="flex items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2"><Armchair className="h-4 w-4 text-primary" /><h2 className="truncate font-semibold">{table.name}</h2><Badge variant={table.isActive ? "default" : "secondary"}>{table.isActive ? "Active" : "Inactive"}</Badge></div>
                <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground"><span className="inline-flex items-center gap-1"><Users className="h-3 w-3" />{table.capacity} seats</span><span className="capitalize">{table.hallType} hall</span><span className="capitalize">{table.tableZone} zone</span>{table.activeOrderCount > 0 && <span className="text-amber-700 dark:text-amber-400">{table.activeOrderCount} active order</span>}</div>
              </div>
              <Button variant="outline" size="sm" onClick={() => openEdit(table)}>Manage</Button>
            </CardContent>
          </Card>)}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editing ? "Manage table" : "Add a table"}</DialogTitle><DialogDescription>Choose a clear name and where this table is located. Active orders prevent changes that could disrupt service.</DialogDescription></DialogHeader>
          <div className="grid gap-4 py-2">
            <div className="grid gap-2"><Label htmlFor="table-name">Table name</Label><Input id="table-name" autoComplete="off" maxLength={50} value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} placeholder="e.g. Table 1" /></div>
            <div className="grid gap-2"><Label htmlFor="table-capacity">Seats</Label><Input id="table-capacity" type="number" min={1} max={50} step={1} value={form.capacity} onChange={(event) => setForm((current) => ({ ...current, capacity: event.target.value }))} /></div>
            <div className="grid gap-2"><Label>Hall</Label><Select value={form.hallType} onValueChange={(value: "general" | "family") => setForm((current) => ({ ...current, hallType: value, tableZone: value === "family" ? "family" : current.tableZone === "family" ? "general" : current.tableZone }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="general">General hall</SelectItem><SelectItem value="family">Family hall</SelectItem></SelectContent></Select></div>
            <div className="grid gap-2"><Label>Area</Label><Select value={form.tableZone} onValueChange={(value: "general" | "outdoor" | "family") => setForm((current) => ({ ...current, tableZone: value, hallType: value === "family" ? "family" : "general" }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="general">Indoor / general</SelectItem><SelectItem value="outdoor">Outdoor</SelectItem><SelectItem value="family">Family area</SelectItem></SelectContent></Select></div>
            {editing && <div className="flex items-center justify-between rounded-md border p-3"><div><Label htmlFor="table-active">Available for new orders</Label><p className="text-xs text-muted-foreground">Inactive tables stay in records but are hidden from order entry.</p></div><Switch id="table-active" checked={form.isActive} onCheckedChange={(isActive) => setForm((current) => ({ ...current, isActive }))} /></div>}
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button><Button onClick={save} disabled={pending || !form.name.trim()}>{pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{editing ? "Save changes" : "Add table"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { DoorOpen, Loader2, MapPin, Pencil, Plus, QrCode, RotateCcw, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { closeDineInTableSession, createRestaurantTableCategory, deleteRestaurantTable, deleteRestaurantTableCategory, getOrCreateTableQrLink, regenerateTableQrLink, saveRestaurantTable, updateRestaurantTableCategory } from "@/server/actions/tables";
import type { RestaurantTableCategory, getRestaurantTables } from "@/server/actions/tables";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

type RestaurantTable = Pick<Extract<Awaited<ReturnType<typeof getRestaurantTables>>, { success: true }>['data'][number], "id" | "name" | "capacity" | "isActive" | "categoryId" | "categoryName" | "activeOrderCount" | "activeSessionId" | "isOccupied">;
type TableForm = { name: string; capacity: string; categoryId: string; isActive: boolean };
const emptyForm: TableForm = { name: "", capacity: "4", categoryId: "", isActive: true };

export function RestaurantTablesManager({
  initialTables,
  initialCategories,
  initialError,
}: {
  initialTables: RestaurantTable[];
  initialCategories: RestaurantTableCategory[];
  initialError: string | null;
}) {
  const router = useRouter();
  const [tables, setTables] = useState(initialTables);
  const [categories, setCategories] = useState(initialCategories);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<RestaurantTable | null>(null);
  const [form, setForm] = useState<TableForm>(emptyForm);
  const [editingPlace, setEditingPlace] = useState<RestaurantTableCategory | null>(null);
  const [placeDialogOpen, setPlaceDialogOpen] = useState(false);
  const [placeDraft, setPlaceDraft] = useState("");
  const [tableSearch, setTableSearch] = useState("");
  const [tablePage, setTablePage] = useState(1);
  const [tablePageSize, setTablePageSize] = useState(10);
  const [deleteTarget, setDeleteTarget] = useState<{ type: "table"; table: RestaurantTable } | { type: "place"; category: RestaurantTableCategory } | null>(null);
  const [qrRegenerationTarget, setQrRegenerationTarget] = useState<RestaurantTable | null>(null);
  const [sessionCloseTarget, setSessionCloseTarget] = useState<RestaurantTable | null>(null);
  const [pending, startTransition] = useTransition();
  const defaultCategory = categories.find((category) => category.name.toLowerCase() === "general");
  const filteredTables = tables.filter((table) => `${table.name} ${table.categoryName} ${table.isActive ? "active" : "inactive"}`.toLowerCase().includes(tableSearch.trim().toLowerCase()));
  const tablePageCount = Math.max(1, Math.ceil(filteredTables.length / tablePageSize));
  const visibleTablePage = Math.min(tablePage, tablePageCount);
  const visibleTables = filteredTables.slice((visibleTablePage - 1) * tablePageSize, visibleTablePage * tablePageSize);
  const placeBadgeColors = ["border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900 dark:bg-sky-950 dark:text-sky-300", "border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-900 dark:bg-violet-950 dark:text-violet-300", "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300", "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300", "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-300"];

  const openCreate = () => {
    setEditing(null);
    setForm({ ...emptyForm, categoryId: defaultCategory?.id ?? "" });
    setOpen(true);
  };

  const openEdit = (table: RestaurantTable) => {
    setEditing(table);
    setForm({ name: table.name, capacity: String(table.capacity), categoryId: table.categoryId, isActive: table.isActive });
    setOpen(true);
  };

  const savePlace = () => startTransition(async () => {
    if (editingPlace) {
      const result = await updateRestaurantTableCategory(editingPlace.id, placeDraft);
      if (!result.success) { toast.error(result.error); return; }
      setCategories((current) => current.map((category) => category.id === editingPlace.id ? { ...category, name: result.name } : category));
      setTables((current) => current.map((table) => table.categoryId === editingPlace.id ? { ...table, categoryName: result.name } : table));
      toast.success("Place updated.");
    } else {
      const result = await createRestaurantTableCategory(placeDraft);
      if (!result.success) { toast.error(result.error); return; }
      setCategories((current) => [...current, { ...result.category, tableCount: 0 }].sort((a, b) => a.name.localeCompare(b.name)));
      toast.success(`${result.category.name} place added.`);
    }
    setPlaceDialogOpen(false);
    router.refresh();
  });

  const confirmDelete = () => startTransition(async () => {
    if (!deleteTarget) return;
    const result = deleteTarget.type === "table"
      ? await deleteRestaurantTable(deleteTarget.table.id)
      : await deleteRestaurantTableCategory(deleteTarget.category.id);
    if (!result.success) { toast.error(result.error); return; }
    if (deleteTarget.type === "table") {
      setTables((current) => current.filter((table) => table.id !== deleteTarget.table.id));
      setCategories((current) => current.map((category) => ({ ...category, tableCount: category.id === deleteTarget.table.categoryId ? Math.max(0, category.tableCount - 1) : category.tableCount })));
      if (editing?.id === deleteTarget.table.id) { setOpen(false); setEditing(null); }
      toast.success("Table deleted.");
    } else {
      const category = deleteTarget.category;
      const general = categories.find((item) => item.name.toLowerCase() === "general");
      setCategories((current) => current.filter((item) => item.id !== category.id).map((item) => item.id === general?.id ? { ...item, tableCount: item.tableCount + category.tableCount } : item));
      setTables((current) => current.map((table) => table.categoryId === category.id ? { ...table, categoryId: general?.id ?? table.categoryId, categoryName: general?.name ?? "General" } : table));
      toast.success("Place deleted. Its tables were moved to General.");
    }
    setDeleteTarget(null);
    router.refresh();
  });

  const save = () => startTransition(async () => {
    const capacity = Number(form.capacity);
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 50) { toast.error("Capacity must be between 1 and 50."); return; }
    if (!form.categoryId) { toast.error("Choose a place for this table."); return; }
    const result = await saveRestaurantTable({ ...form, capacity }, editing?.id);
    if (!result.success) { toast.error(result.error); return; }
    toast.success(editing ? "Table updated." : "Table added.");
    const categoryName = categories.find((category) => category.id === form.categoryId)?.name ?? "General";
    setTables((current) => {
      const next: RestaurantTable = {
        id: result.tableId, ...form, capacity, categoryName,
        activeOrderCount: editing?.activeOrderCount ?? 0,
        activeSessionId: editing?.activeSessionId ?? null,
        isOccupied: editing?.isOccupied ?? false,
      };
      return editing ? current.map((table) => table.id === editing.id ? next : table).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" })) : [...current, next].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
    });
    setCategories((current) => current.map((category) => ({
      ...category,
      tableCount: category.tableCount + (category.id === form.categoryId ? 1 : 0) - (editing?.categoryId === category.id ? 1 : 0),
    })));
    setOpen(false);
    router.refresh();
  });

  const copyQrLink = (table: RestaurantTable, regenerate = false) => startTransition(async () => {
    const result = regenerate
      ? await regenerateTableQrLink(table.id)
      : await getOrCreateTableQrLink(table.id);
    if (!result.success) { toast.error(result.error); return; }
    if (regenerate) setQrRegenerationTarget(null);
    try {
      await navigator.clipboard.writeText(new URL(result.path, window.location.origin).toString());
      toast.success(regenerate ? "QR link regenerated and copied. The previous link is now invalid." : "Table QR link copied.");
    } catch {
      toast.error(regenerate ? "The new QR link is active, but this browser could not copy it. Use Copy QR link to copy it." : "The QR link is ready, but this browser could not copy it.");
    }
  });

  const closeSession = () => startTransition(async () => {
    if (!sessionCloseTarget?.activeSessionId) return;
    const result = await closeDineInTableSession(sessionCloseTarget.activeSessionId);
    if (!result.success) { toast.error(result.error); return; }
    setTables((current) => current.map((table) => table.id === sessionCloseTarget.id
      ? { ...table, activeSessionId: null, isOccupied: false, activeOrderCount: 0 }
      : table));
    toast.success(`${sessionCloseTarget.name} is available for a new dine-in session.`);
    setSessionCloseTarget(null);
    router.refresh();
  });

  return (
    <div className="space-y-4">
      {initialError && <div role="alert" className="border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">{initialError}</div>}
      <div className="grid items-start gap-4 lg:grid-cols-10">
        <section className="min-w-0 space-y-4 lg:col-span-7">
          <Card>
            <CardContent className="space-y-4 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div><h2 className="text-xl font-semibold tracking-tight">Tables</h2><p className="mt-1 text-sm text-muted-foreground">Search and manage your restaurant tables.</p></div>
                <Button onClick={openCreate}><Plus className="mr-2 h-4 w-4" />Add table</Button>
              </div>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input aria-label="Search tables" placeholder="Search by table, place, or status..." value={tableSearch} onChange={(event) => { setTableSearch(event.target.value); setTablePage(1); }} className="pl-9" />
              </div>
              <div className="overflow-hidden rounded-md border">
                <Table>
                  <TableHeader><TableRow><TableHead className="w-[38%] min-w-[200px]">Table name</TableHead><TableHead className="w-[22%]">Place</TableHead><TableHead className="w-[12%]">Seats</TableHead><TableHead className="w-[14%]">Status</TableHead><TableHead className="w-[14%] text-right">Actions</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {visibleTables.map((table) => <TableRow key={table.id}>
                      <TableCell className="font-medium">{table.name}{table.isOccupied && <span className="ml-2 text-xs text-amber-700 dark:text-amber-400">Open session{table.activeOrderCount > 0 ? ` · ${table.activeOrderCount} active orders` : ""}</span>}</TableCell>
                      <TableCell><Badge variant="outline" className={placeBadgeColors[categories.findIndex((category) => category.id === table.categoryId) % placeBadgeColors.length]}>{table.categoryName}</Badge></TableCell>
                      <TableCell>{table.capacity}</TableCell>
                      <TableCell><Badge variant={table.isActive ? "default" : "secondary"}>{table.isActive ? "Active" : "Inactive"}</Badge></TableCell>
                      <TableCell className="text-right"><div className="flex justify-end gap-2">{table.activeSessionId && <Button type="button" variant="outline" size="sm" disabled={pending || table.activeOrderCount > 0} onClick={() => setSessionCloseTarget(table)} title={table.activeOrderCount ? "Complete or cancel session orders first" : "Close table session"}><DoorOpen className="mr-1.5 h-4 w-4" />Close session</Button>}<Button type="button" variant="outline" size="icon" aria-label={`Copy ${table.name} QR link`} title="Copy QR link" disabled={!table.isActive || pending} onClick={() => copyQrLink(table)}><QrCode className="h-4 w-4" /></Button><Button variant="outline" size="sm" onClick={() => openEdit(table)}>Manage</Button></div></TableCell>
                    </TableRow>)}
                    {filteredTables.length === 0 && <TableRow><TableCell colSpan={5} className="h-28 text-center text-sm text-muted-foreground">{tables.length === 0 ? "No tables yet. Add your first table to get started." : "No tables match your search."}</TableCell></TableRow>}
                  </TableBody>
                </Table>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
                <div className="flex items-center gap-2">
                <span>{filteredTables.length ? `Showing ${(visibleTablePage - 1) * tablePageSize + 1}–${Math.min(visibleTablePage * tablePageSize, filteredTables.length)} of ${filteredTables.length} tables` : "Showing 0 tables"}</span>
                  <Select value={String(tablePageSize)} onValueChange={(value) => { setTablePageSize(Number(value)); setTablePage(1); }}>
                    <SelectTrigger aria-label="Tables per page" className="h-8 w-[82px]"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="10">10</SelectItem><SelectItem value="25">25</SelectItem><SelectItem value="50">50</SelectItem></SelectContent>
                  </Select>
                  <span>per page</span>
                </div>
                <div className="flex items-center gap-2">
                  <span>Page {visibleTablePage} of {tablePageCount}</span>
                  <Button type="button" variant="outline" size="sm" disabled={tablePage <= 1} onClick={() => setTablePage((page) => Math.max(1, page - 1))}>Previous</Button>
                  <Button type="button" variant="outline" size="sm" disabled={tablePage >= tablePageCount} onClick={() => setTablePage((page) => Math.min(tablePageCount, page + 1))}>Next</Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </section>

        <aside className="min-w-0 lg:col-span-3">
          <Card>
            <CardContent className="space-y-4 p-4 sm:p-5">
              <div className="flex items-center justify-between gap-3"><div><h2 className="text-xl font-semibold tracking-tight">Places</h2><p className="mt-1 text-sm text-muted-foreground">Group tables by area.</p></div><Button size="sm" onClick={() => { setPlaceDraft(""); setPlaceDialogOpen(true); setEditingPlace(null); }}><Plus className="mr-1.5 h-4 w-4" />Add place</Button></div>
              <div className="space-y-2">
                {categories.map((category, index) => <div key={category.id} className="flex items-center justify-between gap-2 rounded-lg border p-3">
                  <div className="min-w-0 space-y-1"><Badge variant="outline" className={placeBadgeColors[index % placeBadgeColors.length]}><MapPin className="mr-1 h-3 w-3" />{category.name}</Badge><p className="text-xs text-muted-foreground">{category.tableCount} {category.tableCount === 1 ? "table" : "tables"}{category.name.toLowerCase() === "general" ? " · Default" : ""}</p></div>
                  {category.name.toLowerCase() !== "general" && <div className="flex shrink-0"><Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Edit ${category.name}`} onClick={() => { setEditingPlace(category); setPlaceDraft(category.name); setPlaceDialogOpen(true); }}><Pencil className="h-4 w-4" /></Button><Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive" aria-label={`Delete ${category.name}`} onClick={() => setDeleteTarget({ type: "place", category })}><Trash2 className="h-4 w-4" /></Button></div>}
                </div>)}
                {categories.length === 0 && <p className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">General place will appear here.</p>}
              </div>
            </CardContent>
          </Card>
        </aside>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editing ? "Manage table" : "Add a table"}</DialogTitle><DialogDescription>Choose a table name, seating capacity, and one place. Tables with active orders cannot be changed.</DialogDescription></DialogHeader>
          <div className="grid gap-4 py-2">
            <div className="grid gap-2"><Label htmlFor="table-name">Table name</Label><Input id="table-name" autoComplete="off" maxLength={20} value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} placeholder="e.g. Table 1" /></div>
            <div className="grid gap-2"><Label htmlFor="table-capacity">Seats</Label><Input id="table-capacity" type="number" min={1} max={50} step={1} value={form.capacity} onChange={(event) => setForm((current) => ({ ...current, capacity: event.target.value }))} /></div>
            <div className="grid gap-2"><Label htmlFor="table-place">Place <span className="text-destructive">*</span></Label><Select value={form.categoryId} onValueChange={(categoryId) => setForm((current) => ({ ...current, categoryId }))}><SelectTrigger id="table-place"><SelectValue placeholder="Choose a place" /></SelectTrigger><SelectContent>{categories.map((category) => <SelectItem key={category.id} value={category.id}>{category.name}</SelectItem>)}</SelectContent></Select></div>
            {editing && <div className="flex items-center justify-between rounded-md border p-3"><div><Label htmlFor="table-active">Available for new orders</Label><p className="text-xs text-muted-foreground">Inactive tables stay in records but are hidden from order entry.</p></div><Switch id="table-active" checked={form.isActive} onCheckedChange={(isActive) => setForm((current) => ({ ...current, isActive }))} /></div>}
          </div>
          <DialogFooter className="flex-col-reverse sm:flex-row sm:justify-between">
            <div className="flex flex-wrap gap-2">{editing && <><Button type="button" variant="outline" disabled={pending || !editing.isActive} onClick={() => setQrRegenerationTarget(editing)}><RotateCcw className="mr-2 h-4 w-4" />Regenerate QR link</Button><Button type="button" variant="ghost" className="text-destructive hover:text-destructive" disabled={pending || editing.activeOrderCount > 0} onClick={() => setDeleteTarget({ type: "table", table: editing })}><Trash2 className="mr-2 h-4 w-4" />Delete table</Button></>}</div>
            <div className="flex gap-2"><Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button><Button onClick={save} disabled={pending || !form.name.trim() || !form.categoryId}>{pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{editing ? "Save changes" : "Add table"}</Button></div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={placeDialogOpen} onOpenChange={setPlaceDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{editingPlace ? "Edit place" : "Add a place"}</DialogTitle><DialogDescription>{editingPlace ? "Update the place name. Tables and order history stay connected." : "Create a place for grouping restaurant tables."}</DialogDescription></DialogHeader>
          <div className="grid gap-2 py-2"><Label htmlFor="edit-place-name">Place name</Label><Input id="edit-place-name" maxLength={40} value={placeDraft} onChange={(event) => setPlaceDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); savePlace(); } }} placeholder="e.g. Patio" /></div>
          <DialogFooter><Button variant="outline" onClick={() => setPlaceDialogOpen(false)} disabled={pending}>Cancel</Button><Button onClick={savePlace} disabled={pending || !placeDraft.trim()}>{pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{editingPlace ? "Save place" : "Add place"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <AlertDialog open={deleteTarget !== null} onOpenChange={(value) => { if (!value && !pending) setDeleteTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{deleteTarget?.type === "table" ? `Delete ${deleteTarget.table.name}?` : `Delete ${deleteTarget?.type === "place" ? deleteTarget.category.name : "place"}?`}</AlertDialogTitle>
            <AlertDialogDescription>{deleteTarget?.type === "table" ? "The table will be removed from setup. Past orders keep their recorded table name. Tables with active orders cannot be deleted." : "Any tables in this place will move to General. Past orders are preserved. This place cannot be deleted while one of its tables has an active order."}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel disabled={pending}>Keep it</AlertDialogCancel><AlertDialogAction disabled={pending} onClick={(event) => { event.preventDefault(); confirmDelete(); }} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">{pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Delete {deleteTarget?.type === "table" ? "table" : "place"}</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={qrRegenerationTarget !== null} onOpenChange={(value) => { if (!value && !pending) setQrRegenerationTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Regenerate {qrRegenerationTarget?.name} QR link?</AlertDialogTitle>
            <AlertDialogDescription>The old QR link will stop working immediately. The new link will be copied after regeneration.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={pending || !qrRegenerationTarget} onClick={(event) => { event.preventDefault(); if (qrRegenerationTarget) copyQrLink(qrRegenerationTarget, true); }}>
              {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Regenerate link
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={sessionCloseTarget !== null} onOpenChange={(value) => { if (!value && !pending) setSessionCloseTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Close the session at {sessionCloseTarget?.name}?</AlertDialogTitle>
            <AlertDialogDescription>Closing releases this table for new guests. All orders in this dine-in session must be completed or cancelled first. Order history remains linked to this session.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Keep session open</AlertDialogCancel>
            <AlertDialogAction disabled={pending || !sessionCloseTarget?.activeSessionId} onClick={(event) => { event.preventDefault(); closeSession(); }}>
              {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Close session
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

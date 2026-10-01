"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { Plus, Trash2, Ticket, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { createCoupon, updateCoupon, deleteCoupon, getCouponMenuItems } from "@/server/actions/coupons";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";

type CouponFormValues = { code: string; description: string; discountType: "flat" | "percent"; discountValue: string; minOrderAmount: string; maxUses: string; isActive: boolean };

interface Coupon {
  id: string; code: string; description?: string | null;
  discountType: "flat" | "percent"; discountValue: number;
  applicableItemIds?: string[] | null;
  minOrderAmount?: number | null; maxUses?: number | null; usedCount: number;
  validUntil?: Date | null; isActive: boolean;
}

export function CouponsAdmin({ initialCoupons, menuItems, totalCount, page, search }: { initialCoupons: Coupon[]; menuItems: { id: string; name: string }[]; totalCount: number; page: number; search: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const [coupons, setCoupons] = useState<Coupon[]>(initialCoupons);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingCoupon, setEditingCoupon] = useState<Coupon | null>(null);
  const [isSaving, startSaving] = useTransition();
  const [isNavigating, startNavigation] = useTransition();
  const [searchValue, setSearchValue] = useState(search);
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [itemSearch, setItemSearch] = useState("");
  const [itemPage, setItemPage] = useState(1);
  const [itemResults, setItemResults] = useState(menuItems);
  const [itemTotal, setItemTotal] = useState(0);
  const [itemsLoading, setItemsLoading] = useState(false);
  const [itemsError, setItemsError] = useState(false);
  const [itemReload, setItemReload] = useState(0);
  const requestVersion = useRef(0);

  useEffect(() => {
    if (!dialogOpen) return;
    const version = ++requestVersion.current;
    const timer = window.setTimeout(() => {
      setItemsLoading(true);
      setItemsError(false);
      void getCouponMenuItems(itemSearch, itemPage).then((result) => {
        if (requestVersion.current !== version) return;
        setItemResults(result.items);
        setItemTotal(result.total);
        if (result.page !== itemPage) setItemPage(result.page);
      }).catch(() => {
        if (requestVersion.current === version) setItemsError(true);
      }).finally(() => {
        if (requestVersion.current === version) setItemsLoading(false);
      });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [dialogOpen, itemSearch, itemPage, itemReload]);

  const form = useForm<CouponFormValues>({ defaultValues: { code: "", description: "", discountType: "flat", discountValue: "", minOrderAmount: "", maxUses: "", isActive: true } });
  const watchedType = useWatch({ control: form.control, name: "discountType" });
  const isActive = useWatch({ control: form.control, name: "isActive" });

  const openCreate = () => { form.reset({ code: "", description: "", discountType: "flat", discountValue: "", minOrderAmount: "", maxUses: "", isActive: true }); setSelectedItemIds([]); setItemSearch(""); setItemPage(1); setEditingCoupon(null); setDialogOpen(true); };
  const openEdit = (c: Coupon) => { form.reset({ code: c.code, description: c.description ?? "", discountType: c.discountType, discountValue: String(c.discountValue), minOrderAmount: String(c.minOrderAmount ?? ""), maxUses: String(c.maxUses ?? ""), isActive: c.isActive }); setSelectedItemIds(c.applicableItemIds ?? []); setItemSearch(""); setItemPage(1); setEditingCoupon(c); setDialogOpen(true); };

  const handleSave = (data: CouponFormValues) => {
    startSaving(async () => {
      const payload = {
        ...data,
        discountValue: Number(data.discountValue),
        minOrderAmount: data.minOrderAmount ? Number(data.minOrderAmount) : undefined,
        maxUses: data.maxUses ? Number(data.maxUses) : undefined,
        applicableItemIds: selectedItemIds.length > 0 ? selectedItemIds : undefined,
      };
      const res = editingCoupon ? await updateCoupon(editingCoupon.id, payload) : await createCoupon(payload);
      if (res.success && res.data) {
        toast.success(editingCoupon ? "Coupon updated" : "Coupon created");
        setCoupons(prev => editingCoupon ? prev.map(c => c.id === editingCoupon.id ? res.data : c) : [res.data, ...prev].slice(0, 25));
        setDialogOpen(false);
        router.refresh();
      } else { toast.error(res.success ? "Coupon was not returned. Refresh and check the list." : res.error); }
    });
  };

  const handleToggle = async (c: Coupon) => {
    const res = await updateCoupon(c.id, { isActive: !c.isActive });
    if (res.success) setCoupons(prev => prev.map(x => x.id === c.id ? { ...x, isActive: !x.isActive } : x));
    else toast.error(res.error);
  };

  const handleDelete = async (id: string) => {
    const res = await deleteCoupon(id);
    if (res.success) { setCoupons(prev => prev.filter(c => c.id !== id)); toast.success("Deleted"); router.refresh(); }
    else toast.error(res.error);
  };

  const submitSearch = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const params = new URLSearchParams();
    if (searchValue.trim()) params.set("search", searchValue.trim().slice(0, 80));
    startNavigation(() => router.push(`${pathname}${params.size ? `?${params}` : ""}`));
  };
  const totalPages = Math.max(1, Math.ceil(totalCount / 25));
  const changePage = (nextPage: number) => {
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    if (nextPage > 1) params.set("page", String(nextPage));
    startNavigation(() => router.push(`${pathname}${params.size ? `?${params}` : ""}`));
  };

  const toggleItem = (id: string) => setSelectedItemIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <form onSubmit={submitSearch} className="relative w-full sm:max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label="Search coupon codes" value={searchValue} onChange={(event) => setSearchValue(event.target.value)} placeholder="Search coupon codes" className="pl-9" />
        </form>
        <Button onClick={openCreate} className="gap-2"><Plus className="w-4 h-4" /> New Coupon</Button>
      </div>

      {coupons.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground border border-dashed">
          <Ticket className="w-10 h-10 mx-auto mb-3 opacity-20" />
          <p className="font-medium">No coupons created yet</p>
        </div>
      ) : (
        <div className="space-y-2">
          {coupons.map(c => (
            <div key={c.id} className="bg-white border border-border/50 p-4 flex items-center gap-4">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                  <span className="font-mono font-black text-sm">{c.code}</span>
                  <Badge variant="outline" className="text-[10px] uppercase">
                    {c.discountType === "flat" ? `Rs. ${c.discountValue} OFF` : `${c.discountValue}% OFF`}
                  </Badge>
                  {(c.applicableItemIds as string[] | null)?.length ? (
                    <Badge variant="secondary" className="text-[10px]">Per-Item</Badge>
                  ) : (
                    <Badge variant="secondary" className="text-[10px]">All Items</Badge>
                  )}
                  {!c.isActive && <Badge variant="destructive" className="text-[10px]">Inactive</Badge>}
                </div>
                <p className="text-xs text-muted-foreground">
                  Used: {c.usedCount}{c.maxUses ? `/${c.maxUses}` : ""}{c.validUntil ? ` · Expires ${new Date(c.validUntil).toLocaleDateString()}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Switch checked={c.isActive} onCheckedChange={() => handleToggle(c)} />
                <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => openEdit(c)}><Pencil className="w-4 h-4" /></Button>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button size="icon" variant="ghost" className="h-8 w-8 text-destructive"><Trash2 className="w-4 h-4" /></Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Delete Coupon?</AlertDialogTitle>
                      <AlertDialogDescription>Are you sure you want to delete this coupon? This action cannot be undone.</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction onClick={() => handleDelete(c.id)} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Delete</AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            </div>
          ))}
        </div>
      )}
      {totalCount > 0 && <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>Showing {Math.min((page - 1) * 25 + 1, totalCount)}–{Math.min(page * 25, totalCount)} of {totalCount} coupons</span>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" disabled={page <= 1 || isNavigating} onClick={() => changePage(page - 1)}><ChevronLeft className="mr-1 h-4 w-4" />Previous</Button>
          <span>Page {page} of {totalPages}</span>
          <Button variant="outline" size="sm" disabled={page >= totalPages || isNavigating} onClick={() => changePage(page + 1)}>Next<ChevronRight className="ml-1 h-4 w-4" /></Button>
        </div>
      </div>}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="w-[min(95vw,58rem)] max-w-none max-h-[88dvh] overflow-y-auto p-6 sm:p-7">
          <DialogHeader><DialogTitle>{editingCoupon ? "Edit Coupon" : "New Coupon"}</DialogTitle></DialogHeader>
          <form onSubmit={form.handleSubmit(handleSave)} className="space-y-4">
            <div>
              <Label>Code</Label>
              <Input {...form.register("code", { required: true })} placeholder="EID2025" className="mt-1 uppercase font-mono" onChange={e => form.setValue("code", e.target.value.toUpperCase())} />
            </div>
            <div><Label>Description (Optional)</Label><Input {...form.register("description")} className="mt-1" /></div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Discount Type</Label>
                <Select value={watchedType} onValueChange={v => { if (v === "flat" || v === "percent") form.setValue("discountType", v); }}>
                  <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="flat">Flat (Rs.)</SelectItem><SelectItem value="percent">Percent (%)</SelectItem></SelectContent>
                </Select>
              </div>
              <div><Label>{watchedType === "flat" ? "Amount (Rs.)" : "Percent (%)"}</Label>
                <Input type="number" {...form.register("discountValue", { required: true })} className="mt-1" /></div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div><Label>Min Order (Rs.)</Label><Input type="number" {...form.register("minOrderAmount")} placeholder="0 = no minimum" className="mt-1" /></div>
              <div><Label>Max Uses</Label><Input type="number" {...form.register("maxUses")} placeholder="Leave blank = unlimited" className="mt-1" /></div>
            </div>

            <div>
              <Label className="mb-2 block">Applicable Items <span className="text-muted-foreground font-normal">(leave empty = all items)</span></Label>
              <Input value={itemSearch} onChange={(event) => { setItemSearch(event.target.value); setItemPage(1); }} placeholder="Search menu items" aria-label="Search applicable menu items" className="mb-2" />
              <div className="border border-border/50 max-h-40 overflow-y-auto p-2 space-y-1">
                {itemsLoading && <p className="px-2 py-3 text-sm text-muted-foreground">Loading menu items…</p>}
                {itemsError && <div role="alert" className="flex items-center justify-between px-2 py-2 text-sm"><span>Couldn’t load menu items.</span><Button size="sm" type="button" variant="outline" onClick={() => setItemReload((count) => count + 1)}>Retry</Button></div>}
                {!itemsLoading && !itemsError && itemResults.length === 0 && <p className="px-2 py-3 text-sm text-muted-foreground">No matching menu items.</p>}
                {itemResults.map(item => (
                  <label key={item.id} className="flex items-center gap-2 cursor-pointer hover:bg-muted/30 px-2 py-1 rounded">
                    <input type="checkbox" checked={selectedItemIds.includes(item.id)} onChange={() => toggleItem(item.id)} className="rounded" />
                    <span className="text-sm">{item.name}</span>
                  </label>
                ))}
              </div>
              {itemTotal > 50 && <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground"><span>{itemTotal} matching items · Page {itemPage} of {Math.ceil(itemTotal / 50)}</span><div className="flex gap-2"><Button type="button" size="sm" variant="outline" disabled={itemPage <= 1 || itemsLoading} onClick={() => setItemPage((page) => page - 1)}>Previous</Button><Button type="button" size="sm" variant="outline" disabled={itemPage >= Math.ceil(itemTotal / 50) || itemsLoading} onClick={() => setItemPage((page) => page + 1)}>Next</Button></div></div>}
              {selectedItemIds.length > 0 && <p className="text-xs text-primary mt-1">{selectedItemIds.length} item(s) selected — per-item scope</p>}
            </div>

            <div className="flex items-center gap-2">
              <Switch checked={isActive} onCheckedChange={v => form.setValue("isActive", v)} id="isActiveCoupon" />
              <Label htmlFor="isActiveCoupon">Active</Label>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={isSaving}>{isSaving ? "Saving..." : (editingCoupon ? "Update" : "Create")}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Minus, Plus, Search, ShoppingBag, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Skeleton } from "@/components/ui/skeleton";
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { getCityDealDetail, getMoreCityDealSlotChoices } from "@/server/actions/city-deals";
import type { CityDealChoice, CityDealDetail, CityDealSlot } from "@/lib/storefront/city-deals-types";
import type { CartItemInput, DealSelection } from "@/lib/store/cart-store";
import { useCartStore } from "@/lib/store/cart-store";
import { reportCartAddResult } from "@/components/storefront/cart/cart-add-feedback";

interface SelectedChoice { itemId: string; variantId?: string; variantName?: string; itemName: string; requiresVariant?: boolean }

const DETAIL_CACHE_TTL_MS = 15_000;
const DETAIL_CACHE_MAX_ENTRIES = 20;
const dealDetailCache = new Map<string, { detail: CityDealDetail; expiresAt: number }>();

function dealDetailCacheKey(citySlug: string, restaurantSlug: string | null, dealId: string | null): string | null {
  return restaurantSlug && dealId ? JSON.stringify([citySlug, restaurantSlug, dealId]) : null;
}

function readCachedDealDetail(key: string | null): CityDealDetail | null {
  if (!key) return null;
  const cached = dealDetailCache.get(key);
  if (!cached) return null;
  if (cached.expiresAt <= Date.now()) {
    dealDetailCache.delete(key);
    return null;
  }
  dealDetailCache.delete(key);
  dealDetailCache.set(key, cached);
  return cached.detail;
}

function writeCachedDealDetail(key: string, detail: CityDealDetail): void {
  dealDetailCache.delete(key);
  dealDetailCache.set(key, { detail, expiresAt: Date.now() + DETAIL_CACHE_TTL_MS });
  while (dealDetailCache.size > DETAIL_CACHE_MAX_ENTRIES) {
    const oldestKey = dealDetailCache.keys().next().value;
    if (oldestKey === undefined) break;
    dealDetailCache.delete(oldestKey);
  }
}

function isTextSlot(slot: CityDealSlot) { return slot.isTextOnly || (!slot.menuItemId && !slot.categoryId); }

function getDefaultSelections(deal: CityDealDetail): Record<string, SelectedChoice> {
  return Object.fromEntries(deal.slots.flatMap((slot) => {
    if (!slot.menuItemId) return [];
    const choice = slot.choices.find((item) => item.id === slot.menuItemId) ?? slot.choices[0];
    if (!choice) return [];
    const preferredVariant = slot.requiredVariantName
      ? choice.variants.find((variant) => variant.name.trim().toLowerCase() === slot.requiredVariantName?.trim().toLowerCase())
      : choice.variants[0];
    return [[slot.id, {
      itemId: choice.id,
      itemName: choice.name,
      ...(preferredVariant ? { variantId: preferredVariant.id, variantName: preferredVariant.name } : {}),
      requiresVariant: choice.variants.length > 0,
    } satisfies SelectedChoice]];
  }));
}

function SlotSection({
  citySlug, deal, slot, selected, onSelect,
}: {
  citySlug: string; deal: CityDealDetail; slot: CityDealSlot;
  selected: SelectedChoice | undefined; onSelect: (choice: SelectedChoice) => void;
}) {
  const [choices, setChoices] = useState(slot.choices);
  const [moreAvailable, setMoreAvailable] = useState(slot.hasMoreChoices);
  const [search, setSearch] = useState("");
  const [loadingMore, setLoadingMore] = useState(false);
  const needsVariant = (choice: CityDealChoice) => choice.variants.length > 0;
  const canLoadMore = moreAvailable;
  const showSearch = canLoadMore;

  const loadMore = async (reset = false) => {
    if (!deal.restaurantSlug || loadingMore) return;
    setLoadingMore(true);
    try {
      const result = await getMoreCityDealSlotChoices({ citySlug, restaurantSlug: deal.restaurantSlug, dealId: deal.id, slotId: slot.id, offset: reset ? 0 : choices.length, search });
      setChoices((current) => reset ? result.items : [...current, ...result.items.filter((item) => !current.some((existing) => existing.id === item.id))]);
      setMoreAvailable(result.hasMore);
    } catch { toast.error("Couldn’t load more choices. Please try again."); }
    finally { setLoadingMore(false); }
  };

  useEffect(() => {
    if (!search.trim()) return;
    const timeout = window.setTimeout(() => { void loadMore(true); }, 250);
    return () => window.clearTimeout(timeout);
  // loadMore deliberately uses the current search and slot paging state.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  if (isTextSlot(slot)) return <section className="rounded-xl border bg-muted/30 p-4" aria-label={slot.slotName}>
    <div className="flex items-center justify-between gap-2"><h3 className="font-semibold">{slot.slotName}</h3><Badge variant="secondary">Included</Badge></div>
    <p className="mt-1 text-sm text-muted-foreground">{slot.quantity} × {slot.fallbackDisplayName ?? slot.slotName}</p>
  </section>;

  const isFixed = Boolean(slot.menuItemId);
  const fixedChoice = slot.menuItemId ? choices.find((choice) => choice.id === slot.menuItemId) : undefined;
  const list = isFixed && fixedChoice ? [fixedChoice] : choices;
  const requiredName = slot.requiredVariantName?.trim().toLowerCase();
  const groupId = `deal-${deal.id}-slot-${slot.id}`;

  return <section className="space-y-3 rounded-xl border p-3 sm:p-4" aria-labelledby={`${groupId}-heading`}>
    <div className="flex items-start justify-between gap-2"><div><h3 id={`${groupId}-heading`} className="font-bold">{slot.slotName}</h3><p className="text-xs text-muted-foreground">Choose 1 · {slot.quantity} included</p></div>{slot.requiredVariantName ? <Badge variant="outline">{slot.requiredVariantName}</Badge> : null}</div>
    {showSearch ? <label className="relative block"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" /><Input value={search} onChange={(event) => { const value = event.target.value; setSearch(value); if (!value.trim()) { setChoices(slot.choices); setMoreAvailable(slot.hasMoreChoices); } }} placeholder="Find an option" aria-label={`Search ${slot.slotName} options`} className="h-9 rounded-full pl-9" /></label> : null}
    <RadioGroup aria-label={`Choose for ${slot.slotName}`} value={selected?.itemId ?? ""} onValueChange={(id) => {
      const choice = choices.find((item) => item.id === id);
      if (choice) onSelect({ itemId: choice.id, itemName: choice.name, requiresVariant: choice.variants.length > 0 });
    }} className="space-y-2">
      {list.map((choice) => {
        const checked = selected?.itemId === choice.id;
        const variantNeeded = needsVariant(choice);
        const chosenVariant = choice.variants.find((variant) => variant.id === selected?.variantId);
        return <div key={choice.id} className={`overflow-hidden rounded-lg border transition-colors ${checked ? "border-primary bg-primary/5" : "border-border/70"}`}>
          <label htmlFor={`${groupId}-${choice.id}`} className="flex min-h-14 cursor-pointer items-center gap-3 p-2.5">
            <RadioGroupItem id={`${groupId}-${choice.id}`} value={choice.id} />
            <div className="relative size-12 shrink-0 overflow-hidden rounded-md bg-muted">{choice.imageUrl ? <Image src={choice.imageUrl} alt="" fill sizes="48px" className="object-cover" /> : null}</div>
            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{choice.name}</span><span className="block text-xs text-muted-foreground">{variantNeeded ? requiredName ? `${slot.requiredVariantName} · Included` : chosenVariant ? `${chosenVariant.name} · Included` : "Choose a size" : "Included"}</span></span>
          </label>
          {checked && variantNeeded ? <div className="border-t px-3 py-2.5"><RadioGroup aria-label={`${choice.name} size`} value={selected?.variantId ?? ""} onValueChange={(variantId) => {
            const variant = choice.variants.find((entry) => entry.id === variantId);
            if (variant) onSelect({ itemId: choice.id, itemName: choice.name, variantId: variant.id, variantName: variant.name, requiresVariant: true });
          }} className="flex flex-wrap justify-start gap-2">
            {choice.variants.map((variant) => (
              <label
                key={variant.id}
                htmlFor={`${groupId}-${choice.id}-${variant.id}`}
                className={`inline-flex w-fit cursor-pointer items-center justify-center rounded-full border px-3 py-1 text-center text-xs leading-none ${selected?.variantId === variant.id ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}
              >
                <RadioGroupItem
                  id={`${groupId}-${choice.id}-${variant.id}`}
                  value={variant.id}
                  className="sr-only"
                  style={{ position: "absolute", width: 1, height: 1, padding: 0, margin: -1, overflow: "hidden", clip: "rect(0, 0, 0, 0)", whiteSpace: "nowrap", border: 0 }}
                />
                <span className="text-center">{variant.name}</span>
              </label>
            ))}
          </RadioGroup></div> : null}
        </div>;
      })}
    </RadioGroup>
    {canLoadMore ? <Button type="button" variant="outline" size="sm" className="w-full rounded-full" disabled={loadingMore} onClick={() => void loadMore()}>{loadingMore ? "Loading choices…" : search.trim() ? "View more matching options" : "View more options"}</Button> : null}
    {search.trim().length >= 2 && !choices.length ? <p className="py-2 text-center text-sm text-muted-foreground">No matching choices.</p> : null}
  </section>;
}

function DealLoading() { return <div className="space-y-4 p-4"><Skeleton className="h-52 w-full rounded-xl" /><Skeleton className="h-7 w-3/4" /><Skeleton className="h-4 w-1/2" /><Skeleton className="h-28 w-full rounded-xl" /><Skeleton className="h-28 w-full rounded-xl" /></div>; }

export function DealConfigurationDrawer({ citySlug, dealId, restaurantSlug, restaurantName, onOpenChange }: { citySlug: string; dealId: string | null; restaurantSlug: string | null; restaurantName: string | null; onOpenChange: (open: boolean) => void }) {
  const cacheKey = dealDetailCacheKey(citySlug, restaurantSlug, dealId);
  const cachedDeal = readCachedDealDetail(cacheKey);
  const [deal, setDeal] = useState<CityDealDetail | null>(cachedDeal);
  const [loading, setLoading] = useState(cachedDeal === null);
  const [error, setError] = useState(false);
  const [selected, setSelected] = useState<Record<string, SelectedChoice>>(() => cachedDeal ? getDefaultSelections(cachedDeal) : {});
  const [quantity, setQuantity] = useState(1);
  const addItem = useCartStore((state) => state.addItem);
  const replaceCart = useCartStore((state) => state.replaceCartForRestaurant);
  const [pendingCartItem, setPendingCartItem] = useState<CartItemInput | null>(null);
  const [replaceCartOpen, setReplaceCartOpen] = useState(false);
  const isOpen = Boolean(dealId && restaurantSlug);

  useEffect(() => {
    let current = true;
    if (!isOpen || !dealId || !restaurantSlug) return;
    const key = dealDetailCacheKey(citySlug, restaurantSlug, dealId);
    const cached = readCachedDealDetail(key);
    if (cached) return () => { current = false; };
    void getCityDealDetail({ citySlug, restaurantSlug, dealId }).then((result) => {
      if (!current) return;
      if (!result) setError(true);
      if (result && key) writeCachedDealDetail(key, result);
      setDeal(result);
      if (result) setSelected(getDefaultSelections(result));
      setLoading(false);
    }).catch(() => { if (current) { setError(true); setLoading(false); } });
    return () => { current = false; };
  }, [citySlug, dealId, restaurantSlug, isOpen]);

  const completion = useMemo(() => {
    if (!deal) return { complete: false, missing: [] as string[] };
    const missing = deal.slots.flatMap((slot) => {
      if (isTextSlot(slot)) return [];
      const value = selected[slot.id];
      if (!value || (value.requiresVariant && !value.variantId)) return [slot.slotName];
      return [];
    });
    return { complete: missing.length === 0, missing };
  }, [deal, selected]);

  const addDeal = () => {
    if (!deal || !completion.complete || !deal.canOrder) return;
    const selections: DealSelection[] = deal.slots.map((slot, slotIndex) => {
      const picked = selected[slot.id];
      const fixedText = isTextSlot(slot);
      const choice = slot.choices.find((item) => item.id === picked?.itemId);
      const name = fixedText ? slot.fallbackDisplayName ?? slot.slotName : `${slot.quantity}× ${choice?.name ?? picked?.itemName ?? slot.slotName}${picked?.variantName ? ` (${picked.variantName})` : ""}`;
      return {
        slotIndex, slotId: slot.id, type: fixedText ? "fixed_text" : slot.menuItemId ? "fixed_menu" : "variable", name,
        ...(fixedText ? {} : { menuItemId: picked?.itemId }), ...(picked?.variantId ? { variantId: picked.variantId, variantName: picked.variantName } : {}),
        quantity: fixedText ? slot.quantity : slot.quantity,
      };
    });
    const summary = `[DEAL: ${deal.name}] ${selections.map((item) => item.name).join(", ")}`;
    const item: CartItemInput = {
      menuItemId: deal.id, dealId: deal.id, restaurantId: deal.restaurantId, restaurantName: deal.restaurantName,
      restaurantSlug: deal.restaurantSlug, citySlug: deal.citySlug, name: `[DEAL] ${deal.name}`,
      unitPrice: deal.dealPrice, quantity, variantName: deal.eventLabel ?? "Combo Offer", imageUrl: deal.imageUrl,
      specialInstructions: summary, dealSelections: selections,
    };
    const result = addItem(item);
    if (result.status === "different_restaurant_confirmation_required") {
      setPendingCartItem(item);
      setReplaceCartOpen(true);
      return;
    }
    if (reportCartAddResult(result, `${quantity}× ${deal.name} added to your bucket.`)) onOpenChange(false);
  };

  const confirmCartReplacement = () => {
    if (!pendingCartItem) return;
    const result = replaceCart(pendingCartItem);
    setPendingCartItem(null);
    setReplaceCartOpen(false);
    if (reportCartAddResult(result, `${pendingCartItem.quantity}× ${pendingCartItem.name} added to your bucket.`)) onOpenChange(false);
  };

  return <Drawer open={isOpen} onOpenChange={onOpenChange} repositionInputs={false}>
    <DrawerContent className="!mt-[10dvh] !h-[90dvh] !max-h-[90dvh] !rounded-t-2xl !border-x !border-t p-0">
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b bg-background px-4 py-3"><DrawerTitle asChild><Link href={`/${deal?.citySlug ?? citySlug}/${deal?.restaurantSlug ?? restaurantSlug ?? ""}`} className="min-w-0 truncate text-base font-bold underline decoration-muted-foreground/40 underline-offset-4 hover:text-primary">{deal?.restaurantName ?? restaurantName ?? "Restaurant"}</Link></DrawerTitle><Button type="button" variant="ghost" size="icon" aria-label="Close deal details" onClick={() => onOpenChange(false)}><X className="size-5" /></Button></div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-5">
          {loading ? <DealLoading /> : error || !deal ? <div role="alert" className="p-8 text-center"><h2 className="font-semibold">This deal is no longer available.</h2><p className="mt-1 text-sm text-muted-foreground">Refresh the deals list and try another offer.</p><Button className="mt-4 rounded-full" onClick={() => onOpenChange(false)}>Close</Button></div> : <div className="mx-auto max-w-3xl space-y-5 pb-6">
            <div className="relative aspect-[16/8] w-full overflow-hidden bg-muted">{deal.imageUrl ? <Image src={deal.imageUrl} alt="" fill priority sizes="(max-width: 768px) 100vw, 768px" className="object-cover" /> : null}<Badge className="absolute left-3 top-3 bg-primary text-white">{deal.dealType === "event" ? deal.eventLabel || "Special offer" : "Combo deal"}</Badge></div>
            <div className="space-y-5 px-4 sm:px-6"><div><h2 className="text-xl font-extrabold leading-tight">{deal.name}</h2><div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1"><span className="text-xl font-extrabold">Rs. {deal.dealPrice.toLocaleString()}</span>{deal.savings !== null ? <Badge className="bg-emerald-600 text-white">Save Rs. {deal.savings.toLocaleString()}</Badge> : null}{deal.savings !== null ? <span className="text-sm text-muted-foreground line-through">Rs. {deal.originalPrice.toLocaleString()}</span> : null}</div>{deal.validUntil ? <p className="mt-1 text-xs text-muted-foreground">Offer valid until {new Date(deal.validUntil).toLocaleDateString()}</p> : null}{deal.description ? <p className="mt-3 whitespace-pre-line text-sm leading-6 text-muted-foreground">{deal.description}</p> : null}</div>
            {!deal.canOrder ? <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" role="status">This restaurant is currently closed or cannot accept online orders. You can still review the deal.</div> : null}
            {deal.slots.map((slot) => <SlotSection key={slot.id} citySlug={citySlug} deal={deal} slot={slot} selected={selected[slot.id]} onSelect={(value) => setSelected((current) => ({ ...current, [slot.id]: value }))} />)}
            </div>
          </div>}
        </div>
        {!loading && deal && !error ? <div className="shrink-0 border-t bg-background px-4 py-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] shadow-[0_-8px_24px_-20px_rgba(15,23,42,0.5)]"><div className="mx-auto flex max-w-3xl items-center gap-3"><div className="flex h-10 shrink-0 items-center gap-2 rounded-full border px-2"><Button type="button" variant="ghost" size="icon" aria-label="Decrease deal quantity" className="size-8 rounded-full" disabled={quantity <= 1} onClick={() => setQuantity((value) => Math.max(1, value - 1))}><Minus className="size-4" /></Button><span className="w-5 text-center font-semibold tabular-nums">{quantity}</span><Button type="button" variant="ghost" size="icon" aria-label="Increase deal quantity" className="size-8 rounded-full" disabled={quantity >= 20} onClick={() => setQuantity((value) => Math.min(20, value + 1))}><Plus className="size-4" /></Button></div><div className="min-w-0 flex-1"><p className="truncate text-xs text-muted-foreground">{completion.complete ? "Ready to add" : completion.missing.length ? `Choose: ${completion.missing[0]}` : "Deal configuration"}</p><p className="font-bold tabular-nums">Rs. {(deal.dealPrice * quantity).toLocaleString()}</p></div><Button type="button" className="h-10 shrink-0 rounded-full px-4 text-white" disabled={!completion.complete || !deal.canOrder} onClick={addDeal}><ShoppingBag className="mr-2 size-4" />Add deal</Button></div></div> : null}
      </div>
    </DrawerContent>
    <AlertDialog open={replaceCartOpen} onOpenChange={setReplaceCartOpen}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Replace your current bucket?</AlertDialogTitle>
          <AlertDialogDescription>Your bucket contains items from another restaurant. Replacing it will remove those items and add this deal from {deal?.restaurantName ?? "this restaurant"}.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => setPendingCartItem(null)}>Keep current bucket</AlertDialogCancel>
          <AlertDialogAction onClick={confirmCartReplacement}>Replace bucket</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </Drawer>;
}

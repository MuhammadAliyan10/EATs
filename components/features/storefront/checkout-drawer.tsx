"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { AppDrawer } from "@/components/ui/app-drawer";
import { Button } from "@/components/ui/button";
import { useCartStore, type CartItem } from "@/lib/store/cart-store";
import { ItemCustomizationDrawer, type CustomizationProduct } from "@/components/storefront/menu/ItemCustomizationDrawer";

interface CheckoutDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function itemOptions(item: CartItem): string[] {
  if (item.dealSelections?.length) return item.dealSelections.map((selection) => selection.name);
  return [
    item.variantName,
    ...(item.addOns ?? []).map((addOn) => `+ ${addOn.name}`),
    ...(item.drinkAddons ?? []).map((drink) => `Drink: ${drink.name}${drink.variantName ? ` · ${drink.variantName}` : ""} × ${drink.quantity} · Rs. ${(drink.unitPrice * drink.quantity).toLocaleString()}`),
  ].filter((value): value is string => Boolean(value));
}

export function CheckoutDrawer({ open, onOpenChange }: CheckoutDrawerProps) {
  const router = useRouter();
  const [editingItem, setEditingItem] = useState<CartItem | null>(null);
  const items = useCartStore((state) => state.items);
  const restaurant = useCartStore((state) => state.restaurant);
  const updateQuantity = useCartStore((state) => state.updateQuantity);
  const removeItem = useCartStore((state) => state.removeItem);
  const total = items.reduce((sum, item) => sum + item.subtotal, 0);
  const itemCount = items.reduce((sum, item) => sum + item.quantity + (item.drinkAddons ?? []).reduce((drinkSum, drink) => drinkSum + drink.quantity, 0), 0);
  const checkoutHref = restaurant ? `/${restaurant.citySlug}/checkout` : "/";

  const editProduct: CustomizationProduct | null = editingItem && !editingItem.dealId ? {
    id: editingItem.menuItemId, name: editingItem.name, description: "", price: editingItem.unitPrice,
    imageUrl: editingItem.imageUrl ?? "", restaurantName: editingItem.restaurantName, restaurantId: editingItem.restaurantId,
    restaurantSlug: editingItem.restaurantSlug, citySlug: editingItem.citySlug,
  } : null;

  return <><AppDrawer open={open} onOpenChange={onOpenChange} className="h-[90dvh] max-h-[90dvh]">
    <div className="flex h-full min-h-0 flex-col bg-background">
      <header className="flex items-center justify-between border-b px-4 py-3">
        <div className="min-w-0"><h2 className="font-semibold">Your order</h2><p className="text-xs text-muted-foreground">{restaurant?.restaurantName ?? "Your bucket"} · {itemCount} {itemCount === 1 ? "item" : "items"}</p></div>
        <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>Close</Button>
      </header>
      {items.length === 0 ? <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
        <ShoppingBag className="size-10 text-muted-foreground" aria-hidden="true" />
        <div><h3 className="font-semibold">Your bucket is empty</h3><p className="mt-1 text-sm text-muted-foreground">Add an item from a restaurant menu to get started.</p></div>
      </div> : <>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          <ul className="divide-y">
            {items.map((item) => <li key={item.cartItemId} className="flex gap-3 py-3 first:pt-0">
              <div className="relative size-16 shrink-0 overflow-hidden rounded-md bg-muted">
                {item.imageUrl ? <Image src={item.imageUrl} alt="" fill sizes="64px" className="object-cover" /> : <ShoppingBag className="absolute inset-0 m-auto size-5 text-muted-foreground" aria-hidden="true" />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2"><p className="min-w-0 truncate text-sm font-semibold" title={item.name}>{item.name}</p><span className="shrink-0 text-sm font-semibold">Rs. {item.subtotal.toLocaleString()}</span></div>
                {itemOptions(item).map((option, index) => <p key={`${item.cartItemId}-option-${index}`} className="truncate text-xs text-muted-foreground">{option}</p>)}
                {item.specialInstructions ? <p className="truncate text-xs text-muted-foreground">Note: {item.specialInstructions}</p> : null}
                <div className="mt-2 flex items-center justify-between">
                  <div className="inline-flex h-8 items-center rounded-full border">
                    <Button type="button" variant="ghost" size="icon" className="size-8 rounded-full" aria-label={`Remove one ${item.name}`} onClick={() => updateQuantity(item.cartItemId, item.quantity - 1)}><Minus className="size-3.5" /></Button>
                    <span className="min-w-7 text-center text-sm font-medium tabular-nums">{item.quantity}</span>
                    <Button type="button" variant="ghost" size="icon" className="size-8 rounded-full" aria-label={`Add one ${item.name}`} onClick={() => updateQuantity(item.cartItemId, item.quantity + 1)}><Plus className="size-3.5" /></Button>
                  </div>
                  <div className="flex items-center gap-1">{!item.dealId ? <Button type="button" variant="ghost" size="sm" className="h-8 px-2 text-xs" onClick={() => setEditingItem(item)}>Edit</Button> : null}<Button type="button" variant="ghost" size="icon" className="size-8 text-muted-foreground hover:text-destructive" aria-label={`Remove ${item.name} from order`} onClick={() => removeItem(item.cartItemId)}><Trash2 className="size-4" /></Button></div>
                </div>
              </div>
            </li>)}
          </ul>
        </div>
        <footer className="space-y-3 border-t bg-background p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <div className="flex items-center justify-between text-sm"><span className="text-muted-foreground">Items subtotal</span><span className="font-semibold">Rs. {total.toLocaleString()}</span></div>
          <Button type="button" className="h-11 w-full" onClick={() => {
            const tableToken = new URLSearchParams(window.location.search).get("table");
            onOpenChange(false);
            router.push(`${checkoutHref}${tableToken ? `?table=${encodeURIComponent(tableToken)}` : ""}`);
          }}>Proceed to checkout</Button>
        </footer>
      </>}
    </div>
  </AppDrawer>{editProduct && editingItem ? <ItemCustomizationDrawer product={editProduct} editingCartItem={editingItem} open onOpenChange={(nextOpen) => { if (!nextOpen) setEditingItem(null); }} /> : null}</>;
}

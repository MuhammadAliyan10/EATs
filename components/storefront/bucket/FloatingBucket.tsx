"use client";

import React, { useEffect, useState, useSyncExternalStore } from "react";
import { IconBucket } from "@tabler/icons-react";
import { 
  Sheet, 
  SheetContent, 
  SheetHeader, 
  SheetTitle, 
  SheetTrigger,
  SheetFooter
} from "@/components/ui/sheet";
import { useCartStore } from "@/lib/store/cart-store";
import { Minus, Plus, Trash2 } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { usePathname } from "next/navigation";
import { isRestaurantStorefrontPath } from "@/lib/storefront/is-restaurant-storefront-path";

const subscribeToNothing = () => () => {};

export function FloatingBucket({ suppressOnRestaurantRoute = false, liftOnRestaurantRoute = false }: { suppressOnRestaurantRoute?: boolean; liftOnRestaurantRoute?: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const mounted = useSyncExternalStore(subscribeToNothing, () => true, () => false);
  const [hasOpenOverlay, setHasOpenOverlay] = useState(false);
  const items = useCartStore((state) => state.items);
  const getTotals = useCartStore((state) => state.getTotals);
  const updateQuantity = useCartStore((state) => state.updateQuantity);
  const removeItem = useCartStore((state) => state.removeItem);
  const isCartOpen = useCartStore((state) => state.isCartOpen);
  const setCartOpen = useCartStore((state) => state.setCartOpen);
  const migrationNotice = useCartStore((state) => state.migrationNotice);
  const dismissMigrationNotice = useCartStore((state) => state.dismissMigrationNotice);
  const isRestaurantRoute = pathname.split("/").filter(Boolean).length === 2
    && isRestaurantStorefrontPath(pathname, pathname.split("/").filter(Boolean)[0] ?? "");
  const pathSegments = pathname.split("/").filter(Boolean);
  const isCheckoutRoute = pathSegments.length === 2 && pathSegments[1] === "checkout";
  const isCityHomeRoute = pathSegments.length === 1 && !["admin", "super-admin", "partner"].includes(pathSegments[0] ?? "");
  const isAllowedBucketRoute = isCityHomeRoute || isRestaurantRoute || (
    pathSegments.length === 2 && ["menu", "restaurants", "deals"].includes(pathSegments[1] ?? "")
  );

  useEffect(() => {
    if (!migrationNotice) return;
    toast.warning("Your saved cart was reset because it could not be safely linked to one restaurant.");
    dismissMigrationNotice();
  }, [migrationNotice, dismissMigrationNotice]);

  useEffect(() => {
    const syncOverlayState = () => {
      setHasOpenOverlay(Boolean(document.querySelector(
        '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]',
      )));
    };
    syncOverlayState();
    const observer = new MutationObserver(syncOverlayState);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-state"],
    });
    return () => observer.disconnect();
  }, []);

  if (!mounted || !isAllowedBucketRoute || isCheckoutRoute || (suppressOnRestaurantRoute && isRestaurantRoute)) return null;

  const { itemCount, totalPrice } = getTotals();

  return (
    <Sheet open={isCartOpen} onOpenChange={setCartOpen}>
      <SheetTrigger asChild>
        {itemCount > 0 && !hasOpenOverlay ? (
          <button className={`fixed ${isRestaurantRoute ? liftOnRestaurantRoute ? "bottom-[calc(5.5rem+env(safe-area-inset-bottom))]" : "bottom-4" : "bottom-[88px]"} right-4 z-[60] bg-primary text-white w-14 h-14 rounded-full shadow-[0_4px_20px_rgb(0,0,0,0.2)] hover:scale-105 active:scale-95 transition-all flex items-center justify-center`} aria-label={`Open cart with ${itemCount} ${itemCount === 1 ? "item" : "items"}`}>
            <IconBucket size={24} strokeWidth={2.2} className="text-white" />
            <span className="absolute -top-1 -right-1 bg-white text-primary text-[10px] font-black min-w-[20px] h-[20px] flex items-center justify-center rounded-full shadow-sm border border-primary">
              {itemCount}
            </span>
          </button>
        ) : (
          <div className="hidden" />
        )}
      </SheetTrigger>
      
      <SheetContent className="w-full sm:max-w-md flex flex-col h-full bg-background p-0 border-l border-border/40">
        <SheetHeader className="p-4 py-3.5 border-b border-border/50 text-left flex flex-row items-center pr-12">
          <SheetTitle className="flex items-center gap-2 text-lg font-black text-foreground m-0">
            <IconBucket size={20} className="text-primary" />
            Your Bucket
          </SheetTitle>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto p-6 scrollbar-hide">
          {items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-muted-foreground">
              <IconBucket size={48} className="opacity-20 mb-4" />
              <p className="font-medium">Your bucket is empty.</p>
              <p className="text-sm opacity-70">Looks like you haven&apos;t added anything yet.</p>
            </div>
          ) : (
            <div className="flex flex-col gap-6">
              {items.map((item) => (
                <div key={item.cartItemId} className="flex gap-3">
                  {/* Item Image */}
                  <div className="relative w-14 h-14 rounded-xl overflow-hidden bg-muted shrink-0 border border-border/50 shadow-sm mt-0.5">
                    {item.imageUrl ? (
                      <Image src={item.imageUrl} alt={item.name} fill className="object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-primary/5 text-primary/50">
                        <IconBucket size={18} />
                      </div>
                    )}
                  </div>
                  
                  {/* Item Details */}
                  <div className="flex flex-col flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <h4 className="font-bold text-foreground text-sm leading-tight line-clamp-2">{item.name}</h4>
                        {item.variantName && (
                          <p className="text-xs font-semibold text-primary mt-1">{item.variantName}</p>
                        )}
                        {item.addOns && item.addOns.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1.5">
                            {item.addOns.map(a => (
                              <span key={a.name} className="text-[10px] font-medium bg-muted text-muted-foreground px-1.5 py-0.5 rounded">
                                + {a.name}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      <p className="font-bold text-sm text-foreground shrink-0 mt-[1px]">
                        Rs. {item.subtotal}
                      </p>
                    </div>

                    <div className="flex items-center justify-between mt-3">
                      {/* Quantity Controls */}
                      <div className="inline-flex items-center gap-1.5 rounded-lg border border-primary/20 bg-primary/5 p-1 shadow-sm">
                        <button 
                          type="button"
                          aria-label={`Remove one ${item.name}`}
                          onClick={() => updateQuantity(item.cartItemId, item.quantity - 1)}
                          className="flex size-6 items-center justify-center rounded-md bg-background text-primary shadow-sm transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-95"
                        >
                          <Minus className="size-3" aria-hidden="true" />
                        </button>
                        <span aria-live="polite" aria-atomic="true" className="min-w-[1.25rem] text-center text-xs font-bold tabular-nums">{item.quantity}</span>
                        <button 
                          type="button"
                          aria-label={`Add one ${item.name}`}
                          onClick={() => updateQuantity(item.cartItemId, item.quantity + 1)}
                          className="flex size-6 items-center justify-center rounded-md bg-primary text-white shadow-sm transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-95"
                        >
                          <Plus className="size-3" aria-hidden="true" />
                        </button>
                      </div>

                      {/* Remove Button */}
                      <button 
                        onClick={() => removeItem(item.cartItemId)}
                        className="text-red-500 hover:bg-red-500/10 p-1.5 rounded-md active:scale-95 transition-all"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {items.length > 0 && (
          <SheetFooter className="p-6 border-t border-border/50 bg-background/80 backdrop-blur-md">
            <div className="w-full flex flex-col gap-4">
              <div className="flex justify-between items-center text-lg">
                <span className="font-bold text-muted-foreground">Total</span>
                <span className="font-black text-foreground">Rs. {totalPrice}</span>
              </div>
              <button type="button" onClick={() => {
                const city = items[0]?.citySlug;
                if (!city) return;
                const tableToken = new URLSearchParams(window.location.search).get("table");
                const checkoutHref = `/${city}/checkout${tableToken ? `?table=${encodeURIComponent(tableToken)}` : ""}`;
                setCartOpen(false);
                window.dispatchEvent(new Event('start-route-transition'));
                router.push(checkoutHref);
              }} className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3 text-base font-bold text-white shadow-md transition-transform active:scale-[0.98]">
                  <IconBucket size={18} strokeWidth={2.5} />
                  Proceed to Checkout
              </button>
            </div>
          </SheetFooter>
        )}
      </SheetContent>
    </Sheet>
  );
}

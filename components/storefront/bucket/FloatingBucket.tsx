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
import Link from "next/link";
import { toast } from "sonner";
import { usePathname } from "next/navigation";
import { isRestaurantStorefrontPath } from "@/lib/storefront/is-restaurant-storefront-path";

const subscribeToNothing = () => () => {};

export function FloatingBucket({ suppressOnRestaurantRoute = false }: { suppressOnRestaurantRoute?: boolean }) {
  const pathname = usePathname();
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
  const isCityHomeRoute = pathSegments.length === 1 && !["admin", "super-admin", "partner"].includes(pathSegments[0] ?? "");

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

  if (!mounted || (suppressOnRestaurantRoute && isRestaurantRoute)) return null;

  const { itemCount, totalPrice } = getTotals();

  return (
    <Sheet open={isCartOpen} onOpenChange={setCartOpen}>
      <SheetTrigger asChild>
        {itemCount > 0 && !hasOpenOverlay && !isCityHomeRoute ? (
          <button className={`fixed ${isRestaurantRoute ? "bottom-4" : "bottom-[88px]"} right-4 z-[60] bg-primary text-primary-foreground w-14 h-14 rounded-full shadow-[0_4px_20px_rgb(0,0,0,0.2)] hover:scale-105 active:scale-95 transition-all flex items-center justify-center`} aria-label={`Open cart with ${itemCount} ${itemCount === 1 ? "item" : "items"}`}>
            <IconBucket size={24} strokeWidth={2.2} />
            <span className="absolute -top-1 -right-1 bg-white text-primary text-[10px] font-black min-w-[20px] h-[20px] flex items-center justify-center rounded-full shadow-sm border border-primary">
              {itemCount}
            </span>
          </button>
        ) : (
          <div className="hidden" />
        )}
      </SheetTrigger>
      
      <SheetContent className="w-full sm:max-w-md flex flex-col h-full bg-background p-0 border-l border-border/40">
        <SheetHeader className="p-6 border-b border-border/50 text-left">
          <SheetTitle className="flex items-center gap-2 text-2xl font-black text-foreground">
            <IconBucket size={24} className="text-primary" />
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
                <div key={item.cartItemId} className="flex gap-4">
                  {/* Item Image */}
                  <div className="relative w-16 h-16 rounded-xl overflow-hidden bg-muted shrink-0 border border-border/50 shadow-sm">
                    {item.imageUrl ? (
                      <Image src={item.imageUrl} alt={item.name} fill className="object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-primary/5 text-primary/50">
                        <IconBucket size={20} />
                      </div>
                    )}
                  </div>
                  
                  {/* Item Details */}
                  <div className="flex flex-col flex-1">
                    <div className="flex justify-between items-start gap-2">
                      <div>
                        <h4 className="font-bold text-foreground text-sm leading-tight">{item.name}</h4>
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
                      <p className="font-bold text-sm text-foreground shrink-0">
                        Rs. {item.subtotal}
                      </p>
                    </div>

                    <div className="flex items-center justify-between mt-auto pt-2">
                      {/* Quantity Controls */}
                      <div className="flex items-center bg-muted rounded-full p-0.5 shadow-sm border border-border/40">
                        <button 
                          onClick={() => updateQuantity(item.cartItemId, item.quantity - 1)}
                          className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/10 text-primary shadow-sm transition-transform active:scale-95"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-8 text-center font-bold text-xs">{item.quantity}</span>
                        <button 
                          onClick={() => updateQuantity(item.cartItemId, item.quantity + 1)}
                          className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/10 text-primary shadow-sm transition-transform active:scale-95"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>

                      {/* Remove Button */}
                      <button 
                        onClick={() => removeItem(item.cartItemId)}
                        className="text-muted-foreground hover:text-destructive active:scale-95 transition-transform p-1"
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
              <Link href={`/${items[0]?.citySlug || 'city'}/checkout`} className="w-full">
                <button className="w-full bg-primary text-primary-foreground font-black py-4 rounded-xl shadow-lg active:scale-[0.98] transition-transform text-lg flex items-center justify-center gap-2">
                  <IconBucket size={22} strokeWidth={2.5} />
                  Proceed to Checkout
                </button>
              </Link>
            </div>
          </SheetFooter>
        )}
      </SheetContent>
    </Sheet>
  );
}

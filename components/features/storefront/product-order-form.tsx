"use client";

import React, { useState } from "react";
import { Minus, Plus, Flame, Leaf } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCartStore } from "@/lib/store/cart-store";
import { toast } from "sonner";
import { STORE_CONSTANTS } from "@/lib/constants";
import { reportCartAddResult } from "@/components/storefront/cart/cart-add-feedback";

interface ProductVariant {
  id: string;
  name: string;
  price: number;
}

interface ProductAddOn {
  id: string;
  name: string;
  price: number;
}

interface ProductOrderItem {
  id: string;
  name: string;
  basePrice: number;
  price?: number;
  imageUrl?: string | null;
  restaurantId: string;
  restaurantName: string;
  restaurantSlug: string;
  citySlug: string;
  variants?: ProductVariant[];
  addOns?: ProductAddOn[];
  tags?: { isSpicy?: boolean; isVeg?: boolean };
}

interface GlobalAddonItem {
  id: string;
  name: string;
  basePrice: number;
  imageUrl?: string | null;
  variants: ProductVariant[];
}

interface ProductOrderFormProps {
  item: ProductOrderItem;
  globalAddons?: { categoryId: string; categoryName: string; items: GlobalAddonItem[] }[];
}

export function ProductOrderForm({ item, globalAddons = [] }: ProductOrderFormProps) {
  const addItemStore = useCartStore((state) => state.addItem);
  
  // Main Item State
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(item.variants?.[0]?.id ?? null);
  const [selectedAddOns, setSelectedAddOns] = useState<string[]>([]); // internal itemAddOns
  const [specialInstructions, setSpecialInstructions] = useState("");
  const [quantity, setQuantity] = useState(1);

  // Global Add-ons State (Independent line items)
  // Track selected variants for cross-sells
  const [crossSellVariantSelections, setCrossSellVariantSelections] = useState<Record<string, string>>({});
  // Track quantities for cross-sells
  const [crossSellQuantities, setCrossSellQuantities] = useState<Record<string, number>>({});

  const variants = item.variants || [];
  const addOns = item.addOns || [];

  const selectedVariant = variants.find((variant) => variant.id === selectedVariantId) ?? variants[0] ?? null;

  // Handle Internal Customizations
  const handleAddOnToggle = (addOnId: string) => {
    setSelectedAddOns((prev) => 
      prev.includes(addOnId) 
        ? prev.filter(id => id !== addOnId)
        : [...prev, addOnId]
    );
  };

  // Cross-sell Helpers
  const updateCrossSellQuantity = (menuItemId: string, delta: number) => {
    setCrossSellQuantities(prev => {
      const current = prev[menuItemId] || 0;
      const next = Math.max(0, current + delta);
      const updated = { ...prev };
      if (next === 0) {
        delete updated[menuItemId];
      } else {
        updated[menuItemId] = next;
      }
      return updated;
    });
  };

  const setCrossSellVariant = (menuItemId: string, variantId: string) => {
    setCrossSellVariantSelections(prev => ({
      ...prev,
      [menuItemId]: variantId
    }));
  };

  // ── Pricing calculations ────────────────────────────────────────────────
  // All prices are coerced through Number() with a 0 fallback to prevent NaN
  // from propagating into the cart total if a menu item has a null/undefined price.
  const basePrice = Number(selectedVariant ? selectedVariant.price : item.basePrice) || 0;
  const mainItemPrice =
    basePrice +
    selectedAddOns.reduce((sum, id) => {
      const addon = addOns.find((a) => a.id === id);
      return sum + (Number(addon?.price) || 0);
    }, 0);

  const mainItemTotal = mainItemPrice * quantity;

  // Calculate Cross-sell totals
  let crossSellsTotal = 0;
  globalAddons.forEach(cat => {
    cat.items.forEach(crossItem => {
      const qty = crossSellQuantities[crossItem.id] || 0;
      if (qty > 0) {
        let price = Number(crossItem.basePrice) || 0;
        if (crossItem.variants.length > 0) {
          const selectedVariantId =
            crossSellVariantSelections[crossItem.id] ?? crossItem.variants[0].id;
          const variant = crossItem.variants.find((v) => v.id === selectedVariantId);
          if (variant) price = Number(variant.price) || 0;
        }
        crossSellsTotal += price * qty;
      }
    });
  });

  const grandTotal = mainItemTotal + crossSellsTotal;

  const handleAddToCart = () => {
    // 1. Add Main Item
    const selectedAddOnsData = selectedAddOns.flatMap((id) => {
      const addon = addOns.find((candidate) => candidate.id === id);
      return addon ? [{ id: addon.id, name: addon.name, price: addon.price }] : [];
    });

    const result = addItemStore({
      menuItemId: item.id,
      restaurantId: item.restaurantId,
      restaurantName: item.restaurantName,
      restaurantSlug: item.restaurantSlug,
      citySlug: item.citySlug,
      name: item.name,
      variantId: selectedVariant?.id,
      unitPrice: mainItemPrice,
      quantity,
      variantName: selectedVariant ? selectedVariant.name : undefined,
      addOns: selectedAddOnsData.length > 0 ? selectedAddOnsData : undefined,
      specialInstructions: specialInstructions.trim() !== "" ? specialInstructions.trim() : undefined,
      imageUrl: item.imageUrl ?? null,
    });

    if (!reportCartAddResult(result, `${quantity} item(s) added to cart!`)) return;
    let addedCount = quantity;

    // 2. Add Global Cross-Sells
    globalAddons.forEach(cat => {
      cat.items.forEach(crossItem => {
        const qty = crossSellQuantities[crossItem.id] || 0;
        if (qty > 0) {
          let variantName: string | undefined = undefined;
          let variantId: string | undefined = undefined;
          let unitPrice = Number(crossItem.basePrice) || 0;

          if (crossItem.variants.length > 0) {
            const selectedVariantId =
              crossSellVariantSelections[crossItem.id] ?? crossItem.variants[0].id;
              const variant = crossItem.variants.find((v) => v.id === selectedVariantId);
            if (variant) {
              variantName = variant.name;
              variantId = variant.id;
              unitPrice = Number(variant.price) || 0;
            }
          }

          addItemStore({
            menuItemId: crossItem.id,
            restaurantId: item.restaurantId,
            restaurantName: item.restaurantName,
            restaurantSlug: item.restaurantSlug,
            citySlug: item.citySlug,
            name: crossItem.name,
            variantId,
            unitPrice,
            quantity: qty,
            variantName,
            imageUrl: crossItem.imageUrl ?? null,
          });
          
          addedCount += qty;
        }
      });
    });
    
    if (addedCount > quantity) toast.success(`${addedCount - quantity} add-on item(s) also added to cart.`);
    
    // Reset cross sells after adding
    setCrossSellQuantities({});
    setSpecialInstructions("");
    setQuantity(1);
  };

  return (
    <div className="flex flex-col w-full mt-4">
      {(item.tags?.isSpicy || item.tags?.isVeg) && (
        <div className="flex gap-2 mb-2">
          {item.tags?.isSpicy && (
            <div className="bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-500 px-2 py-1 text-[10px] font-bold flex items-center gap-1 uppercase tracking-wider">
              <Flame className="w-3 h-3" /> Spicy
            </div>
          )}
          {item.tags?.isVeg && (
            <div className="bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-500 px-2 py-1 text-[10px] font-bold flex items-center gap-1 uppercase tracking-wider">
              <Leaf className="w-3 h-3" /> Vegetarian
            </div>
          )}
        </div>
      )}

      {variants.length > 0 && (
        <div>
          <h3 className="text-sm font-bold mt-6 mb-3 uppercase tracking-wider text-muted-foreground">Choose Size</h3>
          <div className="grid grid-cols-2 gap-3">
                  {variants.map((variant) => (
              <label
                key={variant.id}
                className="relative cursor-pointer group"
              >
                <input
                  type="radio"
                  name="variant"
                  value={variant.id}
                  checked={selectedVariant?.id === variant.id}
                  onChange={() => setSelectedVariantId(variant.id)}
                  className="peer sr-only"
                />
                <div className="border border-muted bg-transparent p-3 transition-all peer-checked:border-primary peer-checked:bg-primary/5 flex flex-col justify-center items-center text-center">
                  <span className="font-medium text-sm text-foreground">{variant.name}</span>
                  <span className="text-xs text-muted-foreground mt-0.5">Rs. {variant.price}</span>
                </div>
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Internal Customizations */}
      {addOns.length > 0 && (
        <div>
          <h3 className="text-sm font-bold mt-6 mb-3 uppercase tracking-wider text-muted-foreground">Modify Your Item</h3>
          <div className="grid grid-cols-2 gap-3">
            {addOns.map((addon) => (
              <label
                key={addon.id}
                className="relative cursor-pointer group"
              >
                <input
                  type="checkbox"
                  checked={selectedAddOns.includes(addon.id)}
                  onChange={() => handleAddOnToggle(addon.id)}
                  className="peer sr-only"
                />
                <div className="border border-muted bg-transparent p-3 transition-all peer-checked:border-primary peer-checked:bg-primary/5 flex flex-col justify-center items-center text-center">
                  <span className="font-medium text-sm text-foreground leading-tight">{addon.name}</span>
                  <span className="text-xs text-muted-foreground mt-0.5">+ Rs. {addon.price}</span>
                </div>
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Special Instructions */}
      <div className="mt-6 mb-2">
        <h3 className="text-sm font-bold mb-3 uppercase tracking-wider text-muted-foreground">Special Instructions</h3>
        <textarea
          value={specialInstructions}
          onChange={(e) => setSpecialInstructions(e.target.value)}
          placeholder="e.g. No mayo, extra spicy..."
          className="w-full bg-transparent border border-muted p-3 text-sm focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary min-h-[80px] resize-none"
        />
      </div>
      
      {/* Global Add-ons / Cross-Selling */}
      {globalAddons.length > 0 && (
        <div className="mt-8 border-t pt-8 space-y-8">
          {globalAddons.map((category) => (
            <div key={category.categoryId}>
              <h3 className="text-sm font-bold mb-4 uppercase tracking-wider text-muted-foreground">
                Complete Your Meal — {category.categoryName}
              </h3>
              <div className="space-y-4">
                {category.items.map(crossItem => {
                  const qty = crossSellQuantities[crossItem.id] || 0;
                  const hasVariants = crossItem.variants.length > 0;
                  const selectedVariantId = crossSellVariantSelections[crossItem.id] ?? crossItem.variants[0]?.id ?? null;
                  
                  let displayPrice = Number(crossItem.basePrice) || 0;
                  if (hasVariants && selectedVariantId) {
                    const v = crossItem.variants.find((variant) => variant.id === selectedVariantId);
                    if (v) displayPrice = Number(v.price) || 0;
                  }

                  return (
                    <div key={crossItem.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 border bg-card">
                      <div className="flex-1">
                        <p className="font-semibold text-sm">{crossItem.name}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">Rs. {displayPrice}</p>
                      </div>
                      
                      <div className="flex items-center gap-3 w-full sm:w-auto shrink-0 justify-between sm:justify-end">
                        {hasVariants && (
                          <Select 
                            value={selectedVariantId ?? undefined}
                            onValueChange={(val) => setCrossSellVariant(crossItem.id, val)}
                          >
                            <SelectTrigger className="h-8 w-[120px] text-xs">
                              <SelectValue placeholder="Size" />
                            </SelectTrigger>
                            <SelectContent>
                      {crossItem.variants.map((v) => (
                                <SelectItem key={v.id} value={v.id} className="text-xs">
                                  {v.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                        
                        <div className="flex items-center gap-2 bg-muted/50 p-0.5 border border-border/50">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-foreground hover:bg-background"
                            onClick={() => updateCrossSellQuantity(crossItem.id, -1)}
                            disabled={qty === 0}
                          >
                            <Minus className="h-3 w-3" />
                          </Button>
                          <span className="w-4 text-center font-bold text-xs">{qty}</span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-foreground hover:bg-background"
                            onClick={() => updateCrossSellQuantity(crossItem.id, 1)}
                          >
                            <Plus className="h-3 w-3" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Spacer for mobile fixed bottom bar */}
      <div className="h-32" />

      {/* Quantity & Action Bar */}
      <div className="fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-xl border-t border-zinc-100 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] z-[100] shadow-[0_-8px_30px_rgba(0,0,0,0.08)]">
        <div className="flex flex-row items-center gap-4 max-w-7xl mx-auto w-full">
          <div className="flex items-center bg-zinc-100/80 p-1 w-auto justify-between border border-zinc-200/50">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-12 w-12 shrink-0 text-zinc-950 hover:bg-white active:scale-95 transition-all"
              onClick={() => setQuantity(Math.max(1, quantity - 1))}
              disabled={quantity <= 1}
            >
              <Minus className="h-5 w-5" />
            </Button>
            <span className="w-10 text-center font-bold text-lg text-zinc-950">{quantity}</span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-12 w-12 shrink-0 text-zinc-950 hover:bg-white active:scale-95 transition-all"
              onClick={() => setQuantity(quantity + 1)}
            >
              <Plus className="h-5 w-5" />
            </Button>
          </div>

          <Button 
            onClick={handleAddToCart} 
            className="flex-1 h-[56px] font-bold shadow-xl shadow-primary/20 text-base active:scale-[0.98] transition-transform flex items-center justify-between px-6"
          >
            <span>Add To Cart</span>
            <span className="font-black opacity-90">{STORE_CONSTANTS.CURRENCY} {grandTotal}</span>
          </Button>
        </div>
      </div>
    </div>
  );
}

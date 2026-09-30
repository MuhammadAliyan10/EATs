"use client";

import React, { useState, useMemo } from "react";
import Image from "next/image";
import { Minus, Plus, Utensils, X } from "lucide-react";
import { Drawer, DrawerContent, DrawerTrigger } from "@/components/ui/drawer";
import { useCartStore } from "@/lib/store/cart-store";
import { reportCartAddResult } from "@/components/storefront/cart/cart-add-feedback";
import { formatCurrency } from "@/lib/utils";

export interface CustomizationProduct {
  id: string;
  name: string;
  description: string;
  price: number;
  imageUrl: string;
  restaurantName: string;
  restaurantId: string;
  restaurantSlug: string;
  citySlug: string;
  categoryName?: string;
  variants?: { id: string; name: string; price: number }[];
  addOns?: { id: string; name: string; price: number }[];
  suggestedDrinks?: { id: string; name: string; price: number; imageUrl?: string }[];
  recommendedItems?: { id: string; name: string; price: number; imageUrl?: string }[];
}

const EMPTY_VARIANTS: NonNullable<CustomizationProduct["variants"]> = [];
const EMPTY_ADDONS: NonNullable<CustomizationProduct["addOns"]> = [];

interface ItemCustomizationDrawerProps {
  product: CustomizationProduct;
  trigger: React.ReactNode;
  allowOrdering?: boolean;
}

export function ItemCustomizationDrawer({ product, trigger, allowOrdering = true }: ItemCustomizationDrawerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const addItem = useCartStore((state) => state.addItem);

  const [quantity, setQuantity] = useState(1);
  const hasVariants = product.variants && product.variants.length > 0;
  const defaultVariant = hasVariants ? product.variants![0].id : "";
  const [selectedVariant, setSelectedVariant] = useState<string>(defaultVariant);
  const [selectedAddons, setSelectedAddons] = useState<string[]>([]);
  const [crossSellQuantities, setCrossSellQuantities] = useState<Record<string, number>>({});
  const [specialInstructions, setSpecialInstructions] = useState("");

  const variants = product.variants ?? EMPTY_VARIANTS;
  const addons = product.addOns ?? EMPTY_ADDONS;

  const suggestedDrinks = product.suggestedDrinks || [];
  const recommendedItems = product.recommendedItems || [];

  const handleCrossSellQuantity = (name: string, delta: number) => {
    setCrossSellQuantities((prev) => {
      const current = prev[name] || 0;
      const next = Math.max(0, current + delta);
      if (next === 0) {
        const rest = { ...prev };
        delete rest[name];
        return rest;
      }
      return { ...prev, [name]: next };
    });
  };

  const handleAddonToggle = (addonId: string) => {
    setSelectedAddons((prev) => 
      prev.includes(addonId)
        ? prev.filter((id) => id !== addonId)
        : [...prev, addonId]
    );
  };

  const calculatedPrice = useMemo(() => {
    const base = variants.length
      ? variants.find((variant) => variant.id === selectedVariant)?.price ?? product.price
      : product.price;
    
    const addonsPrice = addons
      .filter((a) => selectedAddons.includes(a.id))
      .reduce((sum, addon) => sum + addon.price, 0);
    return (base + addonsPrice) * quantity;
  }, [product.price, selectedVariant, selectedAddons, quantity, variants, addons]);

  const handleAddToCart = () => {
    const result = addItem({
      menuItemId: product.id,
      restaurantId: product.restaurantId,
      restaurantName: product.restaurantName,
      restaurantSlug: product.restaurantSlug,
      citySlug: product.citySlug,
      name: hasVariants ? `${product.name} (${variants.find((variant) => variant.id === selectedVariant)?.name ?? ""})` : product.name,
      variantId: selectedVariant || undefined,
      variantName: variants.find((variant) => variant.id === selectedVariant)?.name,
      addOns: addons.filter((addon) => selectedAddons.includes(addon.id)).map((addon) => ({ id: addon.id, name: addon.name, price: addon.price })),
      unitPrice: calculatedPrice / quantity, // Store the unit price of this specific customized combination
      quantity: quantity,
      imageUrl: product.imageUrl,
      specialInstructions: specialInstructions.trim() || undefined,
    });
    if (!reportCartAddResult(result, `${quantity}x ${product.name} added to bucket`)) return;

    for (const suggestedItem of [...suggestedDrinks, ...recommendedItems]) {
      const suggestedQuantity = crossSellQuantities[suggestedItem.name] ?? 0;
      if (suggestedQuantity < 1) continue;
      const crossSellResult = addItem({
        menuItemId: suggestedItem.id,
        restaurantId: product.restaurantId,
        restaurantName: product.restaurantName,
        restaurantSlug: product.restaurantSlug,
        citySlug: product.citySlug,
        name: suggestedItem.name,
        quantity: suggestedQuantity,
        unitPrice: suggestedItem.price,
        imageUrl: suggestedItem.imageUrl,
      });
      if (crossSellResult.status === "invalid_item") reportCartAddResult(crossSellResult, "");
    }
    setIsOpen(false);
    
    // Reset state for next open
    setTimeout(() => {
      setQuantity(1);
      setSelectedVariant(defaultVariant);
      setSelectedAddons([]);
      setCrossSellQuantities({});
      setSpecialInstructions("");
    }, 300);
  };

  return (
    <Drawer open={isOpen} onOpenChange={setIsOpen}>
      <DrawerTrigger asChild>{trigger}</DrawerTrigger>
      <DrawerContent className="h-[90vh] flex flex-col rounded-t-2xl focus:outline-none bg-background">
        
        {/* Hidden close button to trap focus if needed by Radix, but typically Vaul handles it */}
        <div className="flex-1 overflow-y-auto scrollbar-hide">
          {/* Hero Section */}
          <div className="relative w-full aspect-video bg-muted shrink-0">
            {product.imageUrl ? (
              <Image src={product.imageUrl} alt={product.name} fill className="object-cover" />
            ) : (
              <div className="flex h-full items-center justify-center text-muted-foreground" aria-hidden="true">
                <Utensils className="h-8 w-8" />
              </div>
            )}
            <button 
              onClick={() => setIsOpen(false)}
              className="absolute top-4 right-4 h-8 w-8 bg-black/50 text-white rounded-full flex items-center justify-center backdrop-blur-md active:scale-95 transition-transform"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Header */}
          <div className="px-4 mt-5 mb-6">
            <h2 className="text-2xl font-black tracking-tight text-foreground leading-tight">
              {product.name}
            </h2>
            {product.description && (
              <p className="text-sm text-muted-foreground mt-2 leading-relaxed">
                {product.description}
              </p>
            )}
            <p className="text-lg font-bold text-foreground mt-2">
              {formatCurrency(product.price)}
            </p>
          </div>

          {/* Section 1: Variants */}
          {variants.length > 0 && (
            <div className="mb-6">
              <div className="bg-muted px-4 py-2 mb-3">
                <h3 className="font-bold text-sm text-foreground">Choose Size / Variant</h3>
                <p className="text-[11px] text-muted-foreground uppercase font-semibold">Required</p>
              </div>
              <div className="px-4 flex flex-col gap-0">
                {variants.map((v) => (
                  <label key={v.id} className="flex items-center justify-between py-3 border-b border-border/40 last:border-0 cursor-pointer active:bg-muted/30 -mx-4 px-4 transition-colors">
                    <div className="flex items-center gap-3">
                      <div className="relative flex items-center justify-center w-5 h-5 rounded-full border-2 border-primary">
                        {selectedVariant === v.id && <div className="w-2.5 h-2.5 bg-primary rounded-full" />}
                        <input 
                          type="radio" 
                          name="variant" 
                          value={v.id}
                          checked={selectedVariant === v.id}
                          onChange={(e) => setSelectedVariant(e.target.value)}
                          className="sr-only" 
                        />
                      </div>
                      <span className="font-medium text-sm text-foreground">{v.name}</span>
                    </div>
                    {v.price > 0 && (
                      <span className="text-sm text-muted-foreground font-medium">{formatCurrency(v.price)}</span>
                    )}
                  </label>
                ))}
              </div>
            </div>
          )}

          {/* Section 2: Add-Ons */}
          {addons.length > 0 && (
            <div className="mb-6">
              <div className="bg-muted px-4 py-2 mb-3 flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-sm text-foreground">Add Extras</h3>
                  <p className="text-[11px] text-muted-foreground uppercase font-semibold">Optional</p>
                </div>
              </div>
              <div className="px-4 flex flex-col gap-0">
                {addons.map((a) => (
                  <label key={a.id} className="flex items-center justify-between py-3 border-b border-border/40 last:border-0 cursor-pointer active:bg-muted/30 -mx-4 px-4 transition-colors">
                    <div className="flex items-center gap-3">
                      <div className={`flex items-center justify-center w-5 h-5 rounded border ${selectedAddons.includes(a.id) ? 'bg-primary border-primary' : 'border-zinc-300'}`}>
                        {selectedAddons.includes(a.id) && (
                          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" xmlns="http://www.w3.org/2000/svg">
                            <path d="M10 3L4.5 8.5L2 6" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                          </svg>
                        )}
                        <input 
                          type="checkbox" 
                          checked={selectedAddons.includes(a.id)}
                          onChange={() => handleAddonToggle(a.id)}
                          className="sr-only" 
                        />
                      </div>
                      <span className="font-medium text-sm text-foreground">{a.name}</span>
                    </div>
                    <span className="text-sm text-muted-foreground font-medium">+ {formatCurrency(a.price)}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {/* Section 3: Special Instructions */}
          <div className="mb-2">
            <div className="bg-muted px-4 py-2 mb-3">
              <h3 className="font-bold text-sm text-foreground">Special Instructions</h3>
              <p className="text-[11px] text-muted-foreground uppercase font-semibold">Optional</p>
            </div>
            <div className="px-4">
              <textarea
                value={specialInstructions}
                onChange={(e) => setSpecialInstructions(e.target.value)}
                placeholder="E.g. No mayo, extra spicy..."
                className="w-full rounded-xl border border-border/50 bg-white p-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 resize-none h-24 shadow-sm"
              />
            </div>
          </div>

          {/* Section 4: Drinks */}
          {product.categoryName !== 'Drinks' && suggestedDrinks.length > 0 && (
            <div>
              <h3 className="text-sm font-bold text-foreground px-4 mt-6 mb-1">Add a Refreshing Drink</h3>
              <div className="flex overflow-x-auto gap-3 pb-4 snap-x snap-mandatory pt-2 px-4 scrollbar-hide">
                {suggestedDrinks.map((drink) => {
                  const qty = crossSellQuantities[drink.name] || 0;
                  const isSelected = qty > 0;
                  return (
                    <div 
                      key={drink.id}
                      className={`w-[110px] shrink-0 snap-start flex flex-col items-center gap-2 p-2 rounded-xl border ${isSelected ? 'border-primary bg-primary/5' : 'border-border/50 bg-card'} relative transition-all`}
                    >
                      <div 
                        onClick={() => qty === 0 && handleCrossSellQuantity(drink.name, 1)}
                        className={`relative w-12 h-12 rounded-md overflow-hidden bg-muted ${qty === 0 ? 'cursor-pointer active:scale-95' : ''}`}
                      >
                         {drink.imageUrl ? (
                           <Image src={drink.imageUrl} alt={drink.name} fill className="object-cover" />
                         ) : (
                           <div className="w-full h-full bg-muted" />
                         )}
                      </div>
                      <div className="flex flex-col items-center justify-center mt-1 w-full flex-grow">
                        <span className="text-[11px] font-semibold text-center leading-tight mb-1">{drink.name}</span>
                        <span className="text-[10px] text-muted-foreground">+ {formatCurrency(drink.price)}</span>
                      </div>
                      
                      {/* Counter */}
                      {isSelected ? (
                        <div className="flex items-center justify-between w-full bg-white rounded-full border border-primary/20 shadow-sm mt-auto">
                          <button 
                            onClick={(e) => { e.stopPropagation(); handleCrossSellQuantity(drink.name, -1); }}
                            className="w-7 h-7 flex items-center justify-center text-primary active:scale-90 transition-transform"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="text-xs font-bold w-4 text-center">{qty}</span>
                          <button 
                            onClick={(e) => { e.stopPropagation(); handleCrossSellQuantity(drink.name, 1); }}
                            className="w-7 h-7 flex items-center justify-center text-primary active:scale-90 transition-transform"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <button 
                          onClick={() => handleCrossSellQuantity(drink.name, 1)}
                          className="w-full py-1.5 mt-auto text-[10px] font-bold text-primary bg-primary/10 rounded-full hover:bg-primary/20 transition-colors"
                        >
                          Add
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* Section 5: Perfect Matches */}
          {recommendedItems.length > 0 && (
            <div className="pb-8">
              <h3 className="text-sm font-bold text-foreground px-4 mt-6 mb-1">Perfect Matches</h3>
              <div className="flex overflow-x-auto gap-4 pb-4 snap-x snap-mandatory pt-2 px-4 scrollbar-hide">
                {recommendedItems.map((item) => {
                  const qty = crossSellQuantities[item.name] || 0;
                  const isSelected = qty > 0;
                  return (
                    <div 
                      key={item.id}
                      className={`w-[180px] shrink-0 snap-start flex flex-col gap-2 p-3 rounded-2xl border ${isSelected ? 'border-primary bg-primary/5' : 'border-border/50 bg-card shadow-sm'} relative transition-all`}
                    >
                      <div 
                        onClick={() => qty === 0 && handleCrossSellQuantity(item.name, 1)}
                        className={`relative w-full h-28 rounded-xl overflow-hidden bg-muted ${qty === 0 ? 'cursor-pointer active:scale-95 transition-transform' : ''}`}
                      >
                         {item.imageUrl ? (
                           <Image src={item.imageUrl} alt={item.name} fill className="object-cover" />
                         ) : (
                           <div className="w-full h-full bg-muted" />
                         )}
                      </div>
                      
                      <div className="flex flex-col gap-0.5 flex-grow">
                        <span className="text-sm font-bold line-clamp-2 leading-tight">{item.name}</span>
                        <span className="text-xs text-primary font-semibold mt-auto">+ {formatCurrency(item.price)}</span>
                      </div>

                      {/* Counter */}
                      {isSelected ? (
                        <div className="flex items-center justify-between w-full bg-white rounded-full border border-primary/20 shadow-sm mt-1">
                          <button 
                            onClick={(e) => { e.stopPropagation(); handleCrossSellQuantity(item.name, -1); }}
                            className="w-8 h-8 flex items-center justify-center text-primary active:scale-90 transition-transform"
                          >
                            <Minus className="w-4 h-4" />
                          </button>
                          <span className="text-sm font-bold w-6 text-center">{qty}</span>
                          <button 
                            onClick={(e) => { e.stopPropagation(); handleCrossSellQuantity(item.name, 1); }}
                            className="w-8 h-8 flex items-center justify-center text-primary active:scale-90 transition-transform"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <button 
                          onClick={() => handleCrossSellQuantity(item.name, 1)}
                          className="w-full py-2 mt-1 text-xs font-bold text-primary bg-primary/10 rounded-full hover:bg-primary/20 transition-colors"
                        >
                          Add
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>

        {/* Keep the details surface useful when ordering is unavailable or this is a digital menu. */}
        {allowOrdering ? <div className="shrink-0 bg-background border-t border-border/50 p-4 pb-safe flex items-center justify-between shadow-[0_-10px_40px_-15px_rgba(0,0,0,0.1)] z-10 gap-4">
          
          {/* Quantity Selector */}
          <div className="flex items-center bg-muted rounded-full p-1 shrink-0 shadow-sm border border-border/40">
            <button 
              onClick={() => setQuantity(Math.max(1, quantity - 1))}
              className="h-10 w-10 flex items-center justify-center rounded-full bg-white shadow-sm active:scale-95 transition-transform text-zinc-600"
            >
              <Minus className="h-4 w-4" />
            </button>
            <span className="w-10 text-center font-bold text-sm">{quantity}</span>
            <button 
              onClick={() => setQuantity(quantity + 1)}
              className="h-10 w-10 flex items-center justify-center rounded-full bg-white shadow-sm active:scale-95 transition-transform text-zinc-600"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>

          {/* Add to Cart Button */}
          <button
            onClick={handleAddToCart}
            className="flex-1 bg-primary text-primary-foreground font-black text-sm h-12 rounded-full shadow-md active:scale-[0.98] transition-transform flex items-center justify-center"
          >
            Add to Cart - {formatCurrency(calculatedPrice)}
          </button>
        </div> : null}
      </DrawerContent>
    </Drawer>
  );
}

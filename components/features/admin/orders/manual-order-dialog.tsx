"use client";

import React, { useState, useEffect, useMemo, useRef, useDeferredValue } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Search, Plus, Minus, Check, ShoppingBag, Loader2, X, AlertCircle, CheckCircle2 } from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { getPOSMenuData } from "@/server/actions/menu";
import { getPublicDeals } from "@/server/actions/deals";
import { createManualOrder, getStaffWaiters, addItemsToExistingOrder, LiveOrder } from "@/server/actions/live-orders";
import { getTablesWithStatus } from "@/server/actions/tables";
import { buildAndPrintKOTFromData } from "@/components/features/admin/orders/print-invoice-button";
import { Trash2 } from "lucide-react";
import { itemVariants as itemVariantsTable, menuItems as menuItemsTable } from "@/database/schema";
import type { InferSelectModel } from "drizzle-orm";
import Image from "next/image";
import { z } from "zod";
import { toast } from "sonner";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useSession } from "@/lib/auth/session-context";
import { useForm, useFieldArray } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { cn } from "@/lib/utils";

// Derive the POS deal shapes from the server action's typed Drizzle result.
type PublicDealsResult = Awaited<ReturnType<typeof getPublicDeals>>;
type PosPublicDeal = Extract<PublicDealsResult, { data: unknown }>["data"][number];
type PosDealSlot = PosPublicDeal["slots"][number];
type PosSlotVariant = InferSelectModel<typeof itemVariantsTable>;
type PosSlotMenuItem = NonNullable<NonNullable<PosDealSlot["category"]>["menuItems"]>[number];

type PosMenuItem = InferSelectModel<typeof menuItemsTable>;
const MANUAL_ORDER_TYPES = ["delivery", "pickup", "dine_in"] as const;
const PAYMENT_METHODS = ["COD", "Cash", "Card", "JazzCash", "EasyPaisa", "Bank"] as const;
type PaymentMethod = (typeof PAYMENT_METHODS)[number];
const isManualOrderType = (value: string): value is ManualOrderFormValues["orderType"] => MANUAL_ORDER_TYPES.some(option => option === value);
const isPaymentMethod = (value: string): value is PaymentMethod => PAYMENT_METHODS.some(option => option === value);

function hasAddOnName(value: unknown): value is { name: string } {
  return typeof value === "object" && value !== null && "name" in value && typeof value.name === "string";
}

const manualOrderSchema = z.object({
  orderType: z.enum(["delivery", "pickup", "dine_in"]),
  customerPhone: z.string().optional().refine(
    (val) => !val || val.trim() === "" || /^(03|923|\+923)[0-9]{9}$/.test(val.trim().replace(/\s+/g, '')),
    { message: "Phone must be in format 03XXXXXXXXX or 923XXXXXXXXX" }
  ),
  customerName: z.string().trim().max(120).optional(),
  deliveryAddress: z.string().trim().max(1000).optional(),
  deliveryNotes: z.string().trim().max(1000).optional(),
  tableNumber: z.string().trim().max(20).optional(),
  tableId: z.string().uuid().optional(),
  waiterId: z.string().uuid().optional().nullable(),
  deliveryFee: z.number().int().min(0).max(10_000_000).default(0),
  discountAmount: z.number().int().min(0).max(10_000_000).default(0),
  paymentMethod: z.enum(["COD", "Cash", "Card", "JazzCash", "EasyPaisa", "Bank"]).default("Cash"),
  paymentStatus: z.enum(["paid", "unpaid"]).default("unpaid"),
  items: z.array(z.object({
    menuItemId: z.string(),
    variantId: z.string().uuid().optional().nullable(),
    quantity: z.number().int().min(1).max(100),
    selectedAddOns: z.array(z.string().uuid()).max(20).refine(ids => new Set(ids).size === ids.length, "An extra can only be selected once.").optional(),
    specialInstructions: z.string().optional(),
    dealSelections: z.array(z.object({
      slotIndex: z.number(),
      slotId: z.string().optional(),
      type: z.enum(["fixed_text", "fixed_menu", "variable"]),
      name: z.string(),
      menuItemId: z.string().optional(),
      variantId: z.string().optional(),
      variantName: z.string().optional(),
      quantity: z.number(),
    })).max(30).optional().nullable(),
    name: z.string().optional(),
    imageUrl: z.string().optional().nullable(),
    variantName: z.string().optional(),
    unitPrice: z.number().optional(),
    totalPrice: z.number().optional(),
    hash: z.string().optional(),
  })).default([]),
}).superRefine((data, ctx) => {
  if (data.orderType === "dine_in") {
    if (!data.waiterId || data.waiterId.trim() === "") {
      ctx.addIssue({ path: ["waiterId"], message: "Waiter is required for Dine-In orders", code: z.ZodIssueCode.custom });
    }
    if (!data.tableId || data.tableId.trim() === "") {
      ctx.addIssue({ path: ["tableId"], message: "Table is required for Dine-In orders", code: z.ZodIssueCode.custom });
    }
    if (!data.customerName || data.customerName.trim() === "") {
      ctx.addIssue({ path: ["customerName"], message: "Customer Name is required for Dine-In orders", code: z.ZodIssueCode.custom });
    }
  }
  if (data.orderType === "delivery") {
    if (!data.customerName || data.customerName.trim() === "") {
      ctx.addIssue({ path: ["customerName"], message: "Customer Name is required for Delivery", code: z.ZodIssueCode.custom });
    }
    if (!data.customerPhone || data.customerPhone.trim() === "") {
      ctx.addIssue({ path: ["customerPhone"], message: "Customer Phone is required for Delivery", code: z.ZodIssueCode.custom });
    }
    if (!data.deliveryAddress || data.deliveryAddress.trim() === "") {
      ctx.addIssue({ path: ["deliveryAddress"], message: "Delivery Address is required for Delivery", code: z.ZodIssueCode.custom });
    }
  }
  if (data.orderType === "pickup") {
    if (!data.customerName || data.customerName.trim() === "") {
      ctx.addIssue({ path: ["customerName"], message: "Customer Name is required for Pickup", code: z.ZodIssueCode.custom });
    }
    if (!data.customerPhone || data.customerPhone.trim() === "") {
      ctx.addIssue({ path: ["customerPhone"], message: "Customer Phone is required for Pickup", code: z.ZodIssueCode.custom });
    }
  }
});

type ManualOrderFormValues = z.infer<typeof manualOrderSchema>;

// Hashing function for cart items
const generateItemHash = (menuItemId: string, variantId?: string | null, addOns: string[] = [], specialInstructions?: string) => {
  const addOnsStr = [...addOns].sort().join(",");
  const instrStr = specialInstructions ? specialInstructions.trim().toLowerCase() : "none";
  return `${menuItemId}_${variantId || "none"}_${addOnsStr}_${instrStr}`;
};

export function ManualOrderDialog({ children, existingOrder, defaultTableId, defaultTableNumber }: { children: React.ReactNode; existingOrder?: LiveOrder; defaultTableId?: string; defaultTableNumber?: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const createIdempotencyKey = useRef<string | null>(null);
  const queryClient = useQueryClient();
  const session = useSession();
  const isManagerEditingLateStage = !!(
    existingOrder &&
    session?.role === "manager" &&
    ["preparing", "ready_for_pickup", "out_for_delivery", "delivered"].includes(existingOrder.status)
  );

  const form = useForm<ManualOrderFormValues>({
    resolver: zodResolver(manualOrderSchema) as import("react-hook-form").Resolver<ManualOrderFormValues>,
    defaultValues: {
      orderType: "dine_in",
      customerPhone: "",
      customerName: "",
      deliveryAddress: "",
      tableNumber: "",
      tableId: "",
      waiterId: "",
      deliveryFee: 50,
      discountAmount: 0,
      paymentMethod: "Cash",
      paymentStatus: "unpaid",
      items: [],
    }
  });

  const { fields: cart, append, remove, update } = useFieldArray({
    control: form.control,
    name: "items"
  });

  const orderType = form.watch("orderType");
  const tableId = form.watch("tableId");
  const waiterId = form.watch("waiterId");
  const customerName = form.watch("customerName");
  const customerPhone = form.watch("customerPhone");
  const deliveryAddress = form.watch("deliveryAddress");
  const deliveryFee = form.watch("deliveryFee");
  const discountAmount = form.watch("discountAmount");
  const paymentMethod = form.watch("paymentMethod");
  const paymentStatus = form.watch("paymentStatus");

  // POS State
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [rightTab, setRightTab] = useState<"menu" | "deals">("menu");
  const [hallFilter, setHallFilter] = useState<"all" | "general" | "family">("general");

  const [pendingTableId, setPendingTableId] = useState<string | null>(null);
  const [splitCheckModalOpen, setSplitCheckModalOpen] = useState(false);
  const [discountType, setDiscountType] = useState<"flat" | "percent">("percent");
  /** IDs of existing order_items the user wants to remove. */
  const [itemsToRemove, setItemsToRemove] = useState<Set<string>>(new Set());
  
  // Calculate max allowed discount percentage for this user
  const maxAllowedPercent = session?.role === "admin" 
    ? 100 
    : (session?.permissions?.maxDiscountPercentage ?? 0);
  
  // Item Config Modal State
  const [configItem, setConfigItem] = useState<PosMenuItem | null>(null);
  const [selectedVariant, setSelectedVariant] = useState<string | null>(null);
  const [selectedAddOns, setSelectedAddOns] = useState<Set<string>>(new Set());
  const [itemSpecialInstructions, setItemSpecialInstructions] = useState("");

  // Deal Config State
  const [configDeal, setConfigDeal] = useState<PosPublicDeal | null>(null);
  // Cash tendered calculator state
  const [cashTendered, setCashTendered] = useState<string>("");
  const [dealSlotSelections, setDealSlotSelections] = useState<Record<string, { menuItemId: string; name: string; variantId: string | null; variantName: string | null }>>({});
  const [dealQuantity, setDealQuantity] = useState(1);

  // Custom Resizer State
  // The user requested 35% to be the standard width, with 5-10% adjustability
  const [leftWidth, setLeftWidth] = useState(35); 
  const isResizing = useRef(false);

  const leftPanelRef = useRef<HTMLDivElement>(null);
  const rightPanelRef = useRef<HTMLDivElement>(null);

  const handlePointerDown = (e: React.PointerEvent) => {
    isResizing.current = true;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  };

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      if (!isResizing.current) return;
      // Calculate width percentage relative to window width
      const newWidth = (e.clientX / window.innerWidth) * 100;
      // Constrain between 25% and 45% (about +/- 10% from 35%)
      if (newWidth >= 25 && newWidth <= 45) {
        if (leftPanelRef.current && rightPanelRef.current) {
          leftPanelRef.current.style.width = `${newWidth}%`;
          rightPanelRef.current.style.width = `${100 - newWidth}%`;
        }
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (isResizing.current) {
        isResizing.current = false;
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
        
        const finalWidth = (e.clientX / window.innerWidth) * 100;
        if (finalWidth >= 25 && finalWidth <= 45) {
          setLeftWidth(finalWidth);
        }
      }
    };

    document.addEventListener("pointermove", handlePointerMove);
    document.addEventListener("pointerup", handlePointerUp);

    return () => {
      document.removeEventListener("pointermove", handlePointerMove);
      document.removeEventListener("pointerup", handlePointerUp);
    };
  }, []);

  // Initialize form when dialog opens.
  // If the cart already has items (user accidentally closed), preserve them — don't wipe.
  useEffect(() => {
    if (!isOpen) return;

    const currentItems = form.getValues("items");
    // Only reset if the cart is empty (first open or after a successful submit)
    if (currentItems.length > 0) return;

    if (existingOrder) {
      let formattedPhone = "";
      if (existingOrder.customerPhone && existingOrder.customerPhone !== "00000000000" && existingOrder.customerPhone !== "N/A") {
        formattedPhone = existingOrder.customerPhone.trim();
        if (formattedPhone.startsWith("923")) {
          formattedPhone = "0" + formattedPhone.substring(2);
        } else if (formattedPhone.startsWith("+923")) {
          formattedPhone = "0" + formattedPhone.substring(3);
        }
      }

      form.reset({
        orderType: isManualOrderType(existingOrder.orderType) ? existingOrder.orderType : "dine_in",
        customerName: existingOrder.customerName || "",
        customerPhone: formattedPhone,
        deliveryAddress: existingOrder.deliveryAddress || "",
        tableId: existingOrder.tableId || "",
        tableNumber: existingOrder.tableNumber || "",
        waiterId: existingOrder.waiterId || "",
        deliveryFee: existingOrder.deliveryFee ?? 50,
        discountAmount: existingOrder.discountAmount ?? 0,
        paymentMethod: isPaymentMethod(existingOrder.paymentMethod) ? existingOrder.paymentMethod : "Cash",
        paymentStatus: existingOrder.paymentStatus === "paid" ? "paid" : "unpaid",
        items: [],
      });
      setDiscountType("flat");
      setItemsToRemove(new Set());
    } else {
      form.reset({
        orderType: "dine_in",
        customerName: "",
        customerPhone: "",
        tableId: defaultTableId || "",
        tableNumber: defaultTableNumber || "",
        waiterId: "",
        deliveryAddress: "",
        deliveryFee: 50,
        discountAmount: 0,
        paymentMethod: "Cash",
        paymentStatus: "unpaid",
        items: [],
      });
      setHallFilter("general");
    }
  }, [isOpen, existingOrder, defaultTableId, defaultTableNumber, form]);

  // Data Fetching
  const { data: menuData, isLoading: isMenuLoading } = useQuery({
    queryKey: ["pos-menu", session?.restaurantId],
    queryFn: async () => {
      const res = await getPOSMenuData();
      if (!res.success) throw new Error(res.error);
      return res.data;
    },
    enabled: isOpen,
    staleTime: 5 * 60 * 1000,
  });

  const { data: dealsData, isLoading: isDealsLoading } = useQuery({
    queryKey: ["pos-deals", session?.restaurantId],
    queryFn: async () => {
      const res = await getPublicDeals();
      if (!res.success || !("data" in res)) throw new Error("error" in res ? res.error : "Failed to load deals");
      return res.data;
    },
    enabled: isOpen,
    staleTime: 1000 * 60 * 5,
  });

  const { data: staffWaiters, isLoading: isStaffLoading } = useQuery({
    queryKey: ["pos-staff", session?.restaurantId],
    queryFn: async () => {
      const res = await getStaffWaiters();
      if (!res.success) throw new Error(res.error);
      return res.data;
    },
    enabled: isOpen,
    staleTime: 1000 * 60 * 5,
  });

  const { data: tablesData, isLoading: isTablesLoading } = useQuery({
    queryKey: ["pos-tables", session?.restaurantId],
    queryFn: async () => {
      const res = await getTablesWithStatus();
      if (!res.success) throw new Error(res.error);
      return res.data;
    },
    enabled: isOpen,
    staleTime: 1000 * 60 * 5,
  });

  // Derived Values
  const deferredSearchQuery = useDeferredValue(searchQuery);

  const getAvailableVariants = (menuItemId: string): PosSlotVariant[] =>
    menuData?.variants.filter(variant => variant.menuItemId === menuItemId) ?? [];

  const filteredItems = useMemo(() => {
    if (!menuData) return [];
    let items = menuData.items;
    
    if (selectedCategory !== "all") {
      items = items.filter(i => i.categoryId === selectedCategory);
    }
    
    if (deferredSearchQuery) {
      const lower = deferredSearchQuery.toLowerCase();
      items = items.filter(i => i.name.toLowerCase().includes(lower));
    }
    
    return items;
  }, [menuData, selectedCategory, deferredSearchQuery]);

  const items = form.watch("items");
  const newItemsSubtotal = items.reduce((acc, item) => acc + (item.totalPrice || 0), 0);
  const existingItemsSubtotal = existingOrder ? existingOrder.items.reduce((acc, item) => itemsToRemove.has(item.id) ? acc : acc + item.subtotal, 0) : 0;
  const subtotal = newItemsSubtotal + existingItemsSubtotal;
  
  const calculatedDiscount = discountType === "percent" ? Math.round((subtotal * Math.min(discountAmount || 0, 100)) / 100) : Math.round(discountAmount || 0);
  const appliedDeliveryFee = orderType === "delivery" ? deliveryFee : 0;
  const grandTotal = Math.max(0, subtotal + appliedDeliveryFee - calculatedDiscount);

  // Computed valid state
  const isFormValid = useMemo(() => {
    if (orderType === "dine_in") {
      return (tableId?.trim() || "") !== "" && (waiterId?.trim() || "") !== "" && (customerName?.trim() || "") !== "";
    }
    const isValidPhone = !!customerPhone && /^03[0-9]{9}$/.test(customerPhone.trim());
    if (orderType === "delivery") {
      return (customerName?.trim() || "") !== "" && isValidPhone && (deliveryAddress?.trim() || "") !== "";
    }
    if (orderType === "pickup") {
      return (customerName?.trim() || "") !== "" && isValidPhone;
    }
    return false;
  }, [orderType, tableId, waiterId, customerName, customerPhone, deliveryAddress]);

  const handleTableChange = (selectedId: string) => {
    if (!selectedId) {
      form.setValue("tableId", "");
      form.setValue("tableNumber", "");
      return;
    }
    const table = tablesData?.find(t => t.id === selectedId);
    if (table?.isOccupied && !existingOrder) {
      setPendingTableId(selectedId);
      setSplitCheckModalOpen(true);
    } else {
      form.setValue("tableId", selectedId);
      form.setValue("tableNumber", table?.name || "");
    }
  };

  // Handlers
  const openItemConfig = (item: PosMenuItem) => {
    const itemVariants = menuData?.variants.filter(v => v.menuItemId === item.id) || [];
    setConfigItem(item);
    setSelectedVariant(itemVariants.length > 0 ? itemVariants[0].id : null);
    setSelectedAddOns(new Set());
    setItemSpecialInstructions("");
  };

  const openDealConfig = (deal: PosPublicDeal) => {
    setConfigDeal(deal);
    // Auto-fill fixed and single-choice slots immediately
    const autoSelections: typeof dealSlotSelections = {};
    for (const slot of deal.slots) {
      // Fixed Text slots are auto-completed — no selection object needed
      if (slot.isTextOnly || (!slot.menuItemId && !slot.categoryId)) {
        continue;
      }

      // Fixed menu item slot
      if (slot.menuItemId && !slot.categoryId && slot.menuItem) {
        const required = slot.requiredVariantName?.trim().toLowerCase();
        const allVariants: PosSlotVariant[] = getAvailableVariants(slot.menuItem.id);
        const filteredVariants = required
          ? allVariants.filter((v) => v.name.trim().toLowerCase() === required)
          : allVariants;

        if (filteredVariants.length === 0 || filteredVariants.length > 1) {
          // No variants, or multiple choices — item pre-selected, variant left for user
          autoSelections[slot.id] = {
            menuItemId: slot.menuItem.id,
            name: slot.menuItem.name,
            variantId: null,
            variantName: null,
          };
        } else {
          // Exactly one filtered variant — auto-complete the slot
          const only = filteredVariants[0];
          autoSelections[slot.id] = {
            menuItemId: slot.menuItem.id,
            name: slot.menuItem.name,
            variantId: only.id,
            variantName: only.name,
          };
        }
      }

      // Dynamic (category) slot with only one qualifying item
      if (slot.categoryId && !slot.menuItemId) {
        const required = slot.requiredVariantName?.trim().toLowerCase();
        const categoryItems: PosSlotMenuItem[] = slot.category?.menuItems ?? [];
        const dynamicItems = categoryItems.filter((mi) => {
          if (!required) return true;
          return getAvailableVariants(mi.id).some(
            (v) => v.name.toLowerCase() === required
          );
        });

        if (dynamicItems.length === 1) {
          const item = dynamicItems[0];
          const matchedVariant = required
            ? getAvailableVariants(item.id).find((v) => v.name.trim().toLowerCase() === required)
            : undefined;
          autoSelections[slot.id] = {
            menuItemId: item.id,
            name: item.name,
            variantId: matchedVariant?.id ?? null,
            variantName: matchedVariant?.name ?? null,
          };
        }
      }
    }
    setDealSlotSelections(autoSelections);
    setDealQuantity(1);
  };

  const addDealToCart = (deal: PosPublicDeal) => {
    // Build dealSelections JSONB array
    const dealSelectionsArray = deal.slots.map((slot, slotIndex) => {
      const sel = dealSlotSelections[slot.id];
      
      // Fixed Text slots - auto-included without user selection
      if (slot.isTextOnly || (!slot.menuItemId && !slot.categoryId)) {
        return {
          slotIndex,
          slotId: slot.id,
          type: "fixed_text" as const,
          name: slot.fallbackDisplayName || slot.slotName,
          quantity: slot.quantity,
        };
      }
      
      if (slot.menuItemId && !slot.categoryId && slot.menuItem) {
        // FIXED_MENU slot type
        return {
          slotIndex,
          slotId: slot.id,
          type: "fixed_menu" as const,
          name: `${slot.quantity}× ${slot.menuItem.name}${sel?.variantName ? ` (${sel.variantName})` : ""}`,
          menuItemId: slot.menuItem.id,
          variantId: sel?.variantId || undefined,
          variantName: sel?.variantName || undefined,
          quantity: slot.quantity,
        };
      } else if (slot.categoryId) {
        // VARIABLE slot type
        return {
          slotIndex,
          slotId: slot.id,
          type: "variable" as const,
          name: `${slot.quantity}× ${sel?.name}${sel?.variantName ? ` (${sel.variantName})` : ""}`,
          menuItemId: sel?.menuItemId,
          variantId: sel?.variantId || undefined,
          variantName: sel?.variantName || undefined,
          quantity: slot.quantity,
        };
      } else {
        // Fallback for any other slot type
        return {
          slotIndex,
          slotId: slot.id,
          type: "fixed_text" as const,
          name: slot.fallbackDisplayName || slot.slotName,
          quantity: slot.quantity,
        };
      }
    });

    const slotSummary = deal.slots.map((slot) => {
      // Fixed Text slots are auto-included
      if (slot.isTextOnly || (!slot.menuItemId && !slot.categoryId)) {
        return `${slot.quantity}x ${slot.fallbackDisplayName || slot.slotName}`;
      }
      
      const sel = dealSlotSelections[slot.id];
      if (!sel) return null;
      return `${slot.quantity}x ${sel.name}${sel.variantName ? ` (${sel.variantName})` : ""}`;
    }).filter(Boolean).join(" • ");

    const hash = generateItemHash(`deal-${deal.id}`, null, [], slotSummary);
    const currentItems = form.getValues("items");
    const existingIdx = currentItems.findIndex(p => p.hash === hash);

    if (existingIdx !== -1) {
      const existing = currentItems[existingIdx];
      const newQty = (existing.quantity || 0) + dealQuantity;
      update(existingIdx, { 
        ...existing, 
        quantity: newQty, 
        totalPrice: newQty * deal.dealPrice,
        dealSelections: dealSelectionsArray,
      });
    } else {
      append({
        hash,
        menuItemId: `deal-${deal.id}`,
        name: `[DEAL] ${deal.name}`,
        imageUrl: deal.imageUrl || null,
        variantId: null,
        variantName: "Deal",
        quantity: dealQuantity,
        selectedAddOns: [],
        specialInstructions: slotSummary,
        unitPrice: deal.dealPrice,
        totalPrice: deal.dealPrice * dealQuantity,
        dealSelections: dealSelectionsArray,
      });
    }

    toast.success(`${dealQuantity}× "${deal.name}" added to order!`);
    setConfigDeal(null);
    setDealSlotSelections({});
    setDealQuantity(1);
  };

  const addToCart = (menuItemId: string, name: string, basePrice: number, variantId?: string | null, addOnIds: string[] = [], specialInstructions?: string, imageUrl?: string | null) => {
    const hash = generateItemHash(menuItemId, variantId, addOnIds, specialInstructions);
    
    const currentItems = form.getValues("items");
    const existingIndex = currentItems.findIndex(p => p.hash === hash);
    
    if (existingIndex !== -1) {
      const existing = currentItems[existingIndex];
      const newQty = (existing.quantity || 0) + 1;
      update(existingIndex, {
        ...existing,
        quantity: newQty,
        totalPrice: newQty * (existing.unitPrice || 0)
      });
    } else {
      let unitPrice = basePrice;
      let variantName;
      if (variantId) {
        const v = menuData?.variants.find(v => v.id === variantId);
        if (v) {
          unitPrice = v.price;
          variantName = v.name;
        }
      }
      
      for (const aid of addOnIds) {
        const a = menuData?.addOns.find(a => a.id === aid);
        if (a) {
          unitPrice += a.price;
        }
      }
      
      append({
        hash,
        menuItemId,
        name,
        imageUrl,
        variantId,
        variantName,
        quantity: 1,
        selectedAddOns: addOnIds,
        specialInstructions: specialInstructions?.trim() || undefined,
        unitPrice,
        totalPrice: unitPrice
      });
    }
    
    setConfigItem(null);
  };

  const removeFromCart = (hash: string) => {
    const idx = form.getValues("items").findIndex(p => p.hash === hash);
    if (idx !== -1) remove(idx);
  };

  const updateQuantity = (hash: string, delta: number) => {
    const currentItems = form.getValues("items");
    const idx = currentItems.findIndex(p => p.hash === hash);
    if (idx !== -1) {
      const p = currentItems[idx];
      const newQ = Math.max(0, (p.quantity || 0) + delta);
      if (newQ === 0) {
        remove(idx);
      } else {
        update(idx, { ...p, quantity: newQ, totalPrice: newQ * (p.unitPrice || 0) });
      }
    }
  };

  const onSubmit = async (data: ManualOrderFormValues) => {
      // For new orders: cart must not be empty
      // For edits: at least one of (new items | removals) must be pending
      if (!existingOrder && data.items.length === 0) {
        toast.error("Cart is empty");
        return;
      }
      if (existingOrder && data.items.length === 0 && itemsToRemove.size === 0) {
        toast.error("No changes made — add items or mark items for removal.");
        return;
      }
      
      let wasDuplicate = false;
      try {
        if (existingOrder) {
          const payload = {
            orderId: existingOrder.id,
            currentVersion: existingOrder.orderVersion,
            deliveryAddress: data.deliveryAddress,
            deliveryFee: appliedDeliveryFee,
            discountAmount: calculatedDiscount,
            items: data.items.map(c => ({
              menuItemId: c.menuItemId,
              name: c.name,
              unitPrice: c.unitPrice,
              variantId: c.variantId,
              quantity: c.quantity,
              selectedAddOns: c.selectedAddOns || [],
              specialInstructions: c.specialInstructions,
              dealSelections: c.dealSelections || null,
            })),
            removeItemIds: Array.from(itemsToRemove),
          };
          const res = await addItemsToExistingOrder(payload);
          if (!res.success) throw new Error(res.error);
        } else {
          const payload = {
            ...data,
            idempotencyKey: createIdempotencyKey.current ?? (createIdempotencyKey.current = crypto.randomUUID()),
            deliveryFee: appliedDeliveryFee,
            discountAmount: calculatedDiscount,
            items: data.items.map(c => ({
              menuItemId: c.menuItemId,
              name: c.name,
              unitPrice: c.unitPrice,
              variantId: c.variantId,
              variantName: c.variantName,
              quantity: c.quantity,
              selectedAddOns: c.selectedAddOns || [],
              specialInstructions: c.specialInstructions,
              dealSelections: c.dealSelections || null,
            }))
          };
          
          const res = await createManualOrder(payload);
          if (!res.success) throw new Error(res.error);
          wasDuplicate = res.duplicate === true;

          // Build minimal order object for printing
          if (res.orderId && !wasDuplicate) {
            const printOrder = {
              id: res.orderId,
              orderType: payload.orderType,
              customerName: payload.customerName,
              customerPhone: payload.customerPhone,
              deliveryAddress: payload.deliveryAddress,
              tableNumber: payload.tableNumber,
              paymentMethod: payload.paymentMethod,
              paymentStatus: payload.paymentStatus,
              totalAmount: payload.items.reduce((s,i) => s + (i.unitPrice||0)*i.quantity, 0) + (payload.deliveryFee||0) - (payload.discountAmount||0),
              deliveryFee: payload.deliveryFee,
              discountAmount: payload.discountAmount,
              createdAt: new Date(),
              items: payload.items.map(i => ({
                quantity: i.quantity,
                itemName: i.name || "Item",
                variantName: i.variantName,
                subtotal: (i.unitPrice||0)*i.quantity,
                specialInstructions: i.specialInstructions,
                selectedAddOns: (i.selectedAddOns || []).map(id => {
                  const a = menuData?.addOns.find(addon => addon.id === id);
                  return a ? { name: a.name } : null;
                }).filter(Boolean),
                dealSelections: i.dealSelections
              }))
            };
            setTimeout(() => {
              try { buildAndPrintKOTFromData(printOrder); } catch(e) { console.error("Print failed", e); }
            }, 500);
          }
        }
        
        setIsOpen(false);
        createIdempotencyKey.current = null;
        form.reset();
        setCashTendered("");
        setItemsToRemove(new Set());
        queryClient.invalidateQueries({ queryKey: ["live-orders", session?.restaurantId] });

        const added = data.items.length;
        const removed = itemsToRemove.size;
        const msg = existingOrder
          ? [
              added > 0 && `${added} item${added !== 1 ? "s" : ""} added`,
              removed > 0 && `${removed} item${removed !== 1 ? "s" : ""} removed`,
            ].filter(Boolean).join(", ") + " — Order Updated"
          : wasDuplicate ? "This order was already placed" : "Order Placed Successfully";

        toast.success(msg, { duration: 5000 });
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : "Failed to update order");
      }
  };


  useEffect(() => {
    if (orderType === "delivery") {
      form.setValue("paymentMethod", "COD");
      form.setValue("paymentStatus", "unpaid");
    } else {
      form.setValue("paymentMethod", "Cash");
      form.setValue("paymentStatus", "unpaid");
    }
    setCashTendered("");
  }, [orderType, form]);

  return (
    <>
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        {children}
      </DialogTrigger>
      <DialogContent
        className="!max-w-[95vw] w-full h-[95vh] p-0 flex flex-col overflow-hidden bg-background"
        onInteractOutside={(e) => {
          // Prevent accidental close when resizing or interacting outside
          e.preventDefault();
        }}
        onEscapeKeyDown={(e) => {
          if (form.getValues("items").length > 0) e.preventDefault();
        }}
      >
        <DialogHeader className="px-4 py-2.5 border-b shrink-0 flex-row justify-between items-center">
          <div>
            <DialogTitle className="text-lg font-bold leading-tight">{existingOrder ? `Append to #${existingOrder.id}` : "New POS Order"}</DialogTitle>
            <DialogDescription className="text-xs mt-0">{existingOrder ? "Add new rounds/items to this existing order." : "Walk-ins and direct calls."}</DialogDescription>
          </div>
          {items.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-muted-foreground hover:text-destructive gap-1.5 shrink-0 mr-8"
              onClick={() => {
                form.reset();
                setCashTendered("");
                setIsOpen(false);
              }}
            >
              <X className="h-4 w-4" />
              Discard &amp; Close
            </Button>
          )}
        </DialogHeader>

        <div className="flex-1 flex overflow-hidden w-full h-full relative">
          {/* LEFT PANEL: Cart & Form */}
          <div ref={leftPanelRef} style={{ width: `${leftWidth}%` }} className="flex flex-col bg-background shrink-0">
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="h-full flex flex-col">
                <div className="flex-1 p-3 overflow-y-auto">
                <div className="mb-2">
                  <Tabs value={orderType} onValueChange={(value) => { if (isManualOrderType(value)) form.setValue("orderType", value); }}>
                    <TabsList className="w-full justify-start h-auto p-0 bg-transparent rounded-none border-b">
                      {existingOrder ? (
                        // For existing orders: show the actual order type label but don't allow switching
                        <TabsTrigger 
                          value={existingOrder.orderType}
                          className="text-lg font-bold rounded-none bg-transparent border-transparent border-t-0 border-l-0 border-r-0 border-b-2 data-[state=active]:border-primary data-[state=active]:text-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none px-6 py-2 transition-none"
                        >
                          {existingOrder.orderType === "dine_in" ? "Dine-In" : existingOrder.orderType === "pickup" ? "Pickup" : "Delivery"} (Edit Order)
                        </TabsTrigger>
                      ) : (
                        <>
                          <TabsTrigger 
                            value="dine_in" 
                            className="text-lg font-bold rounded-none bg-transparent border-transparent border-t-0 border-l-0 border-r-0 border-b-2 data-[state=active]:border-primary data-[state=active]:text-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none px-6 py-2 transition-none"
                          >
                            Dine-In
                          </TabsTrigger>
                          <TabsTrigger 
                            value="pickup" 
                            className="text-lg font-bold rounded-none bg-transparent border-transparent border-t-0 border-l-0 border-r-0 border-b-2 data-[state=active]:border-primary data-[state=active]:text-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none px-6 py-2 transition-none"
                          >
                            Pickup
                          </TabsTrigger>
                          <TabsTrigger 
                            value="delivery" 
                            className="text-lg font-bold rounded-none bg-transparent border-transparent border-t-0 border-l-0 border-r-0 border-b-2 data-[state=active]:border-primary data-[state=active]:text-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none px-6 py-2 transition-none"
                          >
                            Delivery
                          </TabsTrigger>
                        </>
                      )}
                    </TabsList>
                  </Tabs>
                </div>

                <div className="space-y-3 mb-4 bg-muted/30 p-3 border">
                  {orderType === "dine_in" && (
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <Label>Table No.</Label>
                        <Select 
                          value={tableId} 
                          onValueChange={handleTableChange} 
                          disabled={!!existingOrder}
                        >
                          <SelectTrigger className="h-10 w-full bg-background shadow-none">
                            <SelectValue placeholder="Select Table" />
                          </SelectTrigger>
                          <SelectContent>
                            {(() => {
                              const filtered = hallFilter === "all"
                                ? tablesData
                                : tablesData?.filter(t => t.hallType === hallFilter);

                              const generalGroup = filtered?.filter(t => t.tableZone === "general") ?? [];
                              const outdoorGroup = filtered?.filter(t => t.tableZone === "outdoor") ?? [];
                              const familyGroup  = filtered?.filter(t => t.tableZone === "family")  ?? [];

                              return (
                                <>
                                  {generalGroup.length > 0 && (
                                    <SelectGroup>
                                      <SelectLabel className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                                        General Hall
                                      </SelectLabel>
                                      {generalGroup.map(table => (
                                        <SelectItem key={table.id} value={table.id}>
                                          {table.name}{table.isOccupied ? " 🔴" : ""}
                                        </SelectItem>
                                      ))}
                                    </SelectGroup>
                                  )}
                                  {outdoorGroup.length > 0 && (
                                    <SelectGroup>
                                      <SelectLabel className="text-[10px] font-black uppercase tracking-widest text-sky-600">
                                        🌳 OutDoor Tables
                                      </SelectLabel>
                                      {outdoorGroup.map(table => (
                                        <SelectItem key={table.id} value={table.id}>
                                          {table.name} (OutDoor){table.isOccupied ? " 🔴" : ""}
                                        </SelectItem>
                                      ))}
                                    </SelectGroup>
                                  )}
                                  {familyGroup.length > 0 && (
                                    <SelectGroup>
                                      <SelectLabel className="text-[10px] font-black uppercase tracking-widest text-amber-600">
                                        🏠 Family Hall
                                      </SelectLabel>
                                      {familyGroup.map(table => (
                                        <SelectItem key={table.id} value={table.id}>
                                          {table.name} (Family Hall){table.isOccupied ? " 🔴" : ""}
                                        </SelectItem>
                                      ))}
                                    </SelectGroup>
                                  )}
                                </>
                              );
                            })()}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1.5">
                        <Label>Waiter <span className="text-destructive">*</span></Label>
                        <Select 
                          value={waiterId || ""} 
                          onValueChange={val => form.setValue("waiterId", val || "")} 
                          disabled={!!existingOrder}
                        >
                          <SelectTrigger className="h-10 w-full bg-background shadow-none">
                            <SelectValue placeholder="Select Waiter" />
                          </SelectTrigger>
                          <SelectContent>
                            {staffWaiters?.map(staff => (
                              <SelectItem key={staff.id} value={staff.id}>
                                {staff.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  )}
                  {/* Hall type selector — only when dine_in and not append mode */}
                  {orderType === "dine_in" && !existingOrder && (
                    <div className="space-y-1.5">
                      <Label>Hall</Label>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            // filter tables by general hall and clear tableId if current table is family
                            const currentTable = tablesData?.find(t => t.id === tableId);
                            if (currentTable?.hallType === "family") {
                              form.setValue("tableId", "");
                              form.setValue("tableNumber", "");
                            }
                            setHallFilter("general");
                          }}
                          className={cn(
                            "flex-1 h-9 text-sm font-semibold border transition-all",
                            hallFilter === "general"
                              ? "bg-foreground text-background border-foreground"
                              : "bg-background text-muted-foreground border-border hover:border-foreground/40"
                          )}
                        >
                          General Hall
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const currentTable = tablesData?.find(t => t.id === tableId);
                            if (currentTable?.hallType === "general") {
                              form.setValue("tableId", "");
                              form.setValue("tableNumber", "");
                            }
                            setHallFilter("family");
                          }}
                          className={cn(
                            "flex-1 h-9 text-sm font-semibold border transition-all",
                            hallFilter === "family"
                              ? "bg-amber-600 text-white border-amber-600"
                              : "bg-amber-50 text-amber-700 border-amber-200 hover:border-amber-400"
                          )}
                        >
                          Family Hall
                        </button>
                      </div>
                    </div>
                  )}
                  
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label>Customer Phone {orderType !== "dine_in" && <span className="text-destructive">*</span>}</Label>
                      <Input
                        value={customerPhone}
                        onChange={e => {
                          const v = e.target.value.replace(/[^0-9]/g, "").slice(0, 11);
                          form.setValue("customerPhone", v);
                        }}
                        placeholder="03XXXXXXXXX"
                        className={cn(
                          "h-10 w-full bg-background shadow-none",
                          customerPhone && customerPhone.length > 0 && !/^03[0-9]{9}$/.test(customerPhone)
                            ? "border-rose-400 focus-visible:ring-rose-400"
                            : ""
                        )}
                        disabled={!!existingOrder}
                        maxLength={11}
                        inputMode="numeric"
                      />
                      {customerPhone && customerPhone.length > 0 && !/^03[0-9]{9}$/.test(customerPhone) && (
                        <p className="text-[10px] text-rose-500 font-semibold mt-0.5">Must start with 03 and be 11 digits</p>
                      )}
                    </div>
                    <div className="space-y-1.5">
                      <Label>Customer Name {orderType !== "dine_in" && <span className="text-destructive">*</span>}</Label>
                      <Input value={customerName} onChange={e => form.setValue("customerName", e.target.value)} placeholder="Walk-in Guest" className="h-10 w-full bg-background shadow-none" disabled={!!existingOrder} />
                    </div>
                  </div>

                  {orderType === "delivery" && (
                    <div className="space-y-1.5">
                      <Label>Delivery Address <span className="text-destructive">*</span></Label>
                      <Input value={deliveryAddress} onChange={e => form.setValue("deliveryAddress", e.target.value)} placeholder="Full address" className="h-10 w-full bg-background shadow-none" />
                    </div>
                  )}
                </div>

                {/* Existing Items — with remove capability */}
                {existingOrder && existingOrder.items && existingOrder.items.length > 0 && (
                  <div className="space-y-3 mb-6">
                    <h3 className="font-bold flex items-center gap-2 border-b pb-2 text-muted-foreground">
                      <ShoppingBag className="h-4 w-4" /> Order Items
                      <span className="ml-auto text-[10px] font-normal text-rose-500">
                        Click 🗑 to remove an item
                      </span>
                    </h3>
                    <div className="space-y-2">
                      {existingOrder.items.map(item => {
                        const isMarkedForRemoval = itemsToRemove.has(item.id);
                        return (
                          <div
                            key={item.id}
                            className={cn(
                              "flex gap-3 items-start justify-between p-2 border rounded-none transition-all",
                              isMarkedForRemoval
                                ? "opacity-40 border-rose-300 bg-rose-50/50 line-through"
                                : "border-dashed bg-muted/10"
                            )}
                          >
                            <div className="flex-1">
                              <div className="font-bold text-sm">{item.itemName}</div>
                              {item.variantName && <div className="text-xs text-muted-foreground">{item.variantName}</div>}
                              {Array.isArray(item.selectedAddOns) && item.selectedAddOns.filter(hasAddOnName).map((addOn, index) => (
                                <div key={index} className="text-xs text-muted-foreground">+ {addOn.name}</div>
                              ))}
                              {item.specialInstructions && !item.specialInstructions.startsWith("[DEAL:") && (
                                <div className="text-[11px] text-amber-600 font-semibold mt-0.5">⚠️ {item.specialInstructions}</div>
                              )}
                              <div className="text-xs text-muted-foreground mt-0.5">
                                {item.quantity}x &middot; Rs. {item.unitPrice} = Rs. {item.subtotal}
                              </div>
                            </div>
                            {!isManagerEditingLateStage && (
                              <button
                                type="button"
                                title={isMarkedForRemoval ? "Undo remove" : "Remove item"}
                                onClick={() => setItemsToRemove(prev => {
                                  const next = new Set(prev);
                                  if (next.has(item.id)) next.delete(item.id);
                                  else next.add(item.id);
                                  return next;
                                })}
                                className={cn(
                                  "p-1.5 rounded-none transition-colors shrink-0 mt-0.5",
                                  isMarkedForRemoval
                                    ? "text-rose-600 bg-rose-100 hover:bg-rose-200"
                                    : "text-muted-foreground hover:text-rose-600 hover:bg-rose-50"
                                )}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    {itemsToRemove.size > 0 && (
                      <p className="text-xs text-rose-600 font-semibold">
                        {itemsToRemove.size} item{itemsToRemove.size !== 1 ? "s" : ""} marked for removal
                      </p>
                    )}
                  </div>
                )}

                {/* Cart Items */}
                <div className="space-y-3">
                  <h3 className="font-bold flex items-center gap-2 border-b pb-2">
                    <ShoppingBag className="h-5 w-5" /> {existingOrder ? "New Items (This Round)" : "Current Order"}
                  </h3>
                  {items.length === 0 ? (
                    <div className="py-10 text-center text-muted-foreground text-sm">Cart is empty. Select items from the menu.</div>
                  ) : (
                    items.map((item, idx) => (
                      <div key={item.hash || idx} className="flex gap-2 items-start justify-between bg-background p-2.5 border shadow-sm rounded-none group relative">
                        {item.imageUrl ? (
                          <div className="w-12 h-12 shrink-0 bg-muted rounded-none overflow-hidden border relative">
                            <Image src={(item.imageUrl as string) || ""} alt={item.name || ""} fill className="object-cover" sizes="48px" />
                          </div>
                        ) : (
                          <div className="w-12 h-12 shrink-0 bg-muted flex items-center justify-center rounded-none border">
                            <ShoppingBag className="w-5 h-5 text-muted-foreground/30" />
                          </div>
                        )}
                        
                        <div className="flex-1 min-w-0">
                          <div className="flex justify-between items-start gap-2">
                            <div className="font-bold text-sm leading-tight truncate pr-6">{item.name}</div>
                            <button 
                              type="button"
                              onClick={() => removeFromCart(item.hash || "")}
                              className="absolute top-2 right-2 text-muted-foreground hover:text-rose-600 bg-background/80 hover:bg-rose-50 p-1 rounded-none opacity-0 group-hover:opacity-100 transition-opacity"
                            >
                              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/></svg>
                            </button>
                          </div>
                          
                          {item.variantName && <div className="text-xs text-muted-foreground mt-0.5">{item.variantName}</div>}
                          {/* Inline special instructions input */}
                          <Input
                            type="text"
                            placeholder="Note (e.g. no onions)..."
                            value={item.specialInstructions && !(item.specialInstructions.startsWith("[DEAL:") && item.specialInstructions.endsWith("]")) ? item.specialInstructions : ""}
                            onChange={e => {
                              const currentItems = form.getValues("items");
                              const cartIdx = currentItems.findIndex(p => p.hash === item.hash);
                              if (cartIdx !== -1) {
                                const updated = { ...currentItems[cartIdx], specialInstructions: e.target.value || undefined };
                                update(cartIdx, updated);
                              }
                            }}
                            className="h-6 text-xs shadow-none border-dashed mt-1.5 px-2 rounded-none placeholder:text-muted-foreground/50"
                          />
                          <div className="flex items-center justify-between mt-1.5">
                            <div className="text-primary font-black text-xs">Rs. {item.unitPrice}</div>
                            <div className="flex items-center bg-muted/50 border rounded-none h-6">
                              <Button type="button" variant="ghost" size="icon" className="h-full w-6 rounded-none hover:bg-muted" onClick={() => updateQuantity(item.hash || "", -1)}><Minus className="h-2.5 w-2.5" /></Button>
                              <span className="text-xs font-bold w-5 text-center select-none">{item.quantity}</span>
                              <Button type="button" variant="ghost" size="icon" className="h-full w-6 rounded-none hover:bg-muted" onClick={() => updateQuantity(item.hash || "", 1)}><Plus className="h-2.5 w-2.5" /></Button>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Total Footer */}
              <div className="p-3 bg-muted/20 shrink-0">
                <div className="space-y-2 mb-4">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Subtotal</span>
                    <span className="font-semibold">Rs. {subtotal}</span>
                  </div>
                  
                  {orderType === "delivery" && (
                    <div className="flex justify-between text-sm items-center">
                      <span className="text-muted-foreground">Delivery Fee</span>
                      <Input 
                        type="number" 
                        className="h-7 w-20 text-right font-semibold shadow-none" 
                        value={deliveryFee} 
                        onChange={e => form.setValue("deliveryFee", Number(e.target.value))} 
                      />
                    </div>
                  )}
                  
                  <div className="flex justify-between text-sm items-center pt-1 border-t">
                    <span className="text-muted-foreground">Discount</span>
                    <div className="flex items-center gap-1">
                      <Button type="button" variant={discountType === "percent" ? "secondary" : "ghost"} size="sm" className="h-7 px-2 text-xs" onClick={() => {
                        setDiscountType("percent");
                        if (discountAmount > maxAllowedPercent) form.setValue("discountAmount", maxAllowedPercent);
                      }}>%</Button>
                      <Button type="button" variant={discountType === "flat" ? "secondary" : "ghost"} size="sm" className="h-7 px-2 text-xs" onClick={() => {
                        setDiscountType("flat");
                        const maxFlat = (subtotal * maxAllowedPercent) / 100;
                        if (discountAmount > maxFlat) form.setValue("discountAmount", maxFlat);
                      }}>Rs</Button>
                      <Input 
                        type="number" 
                        className="h-7 w-16 text-right shadow-none" 
                        value={discountAmount === 0 ? "" : discountAmount}
                        placeholder="0"
                        onChange={e => {
                          const v = Number(e.target.value);
                          if (discountType === "percent" && v > maxAllowedPercent) {
                            toast.error(`Your role is limited to a maximum discount of ${maxAllowedPercent}%.`);
                            return;
                          }
                          if (discountType === "flat") {
                            const maxFlat = (subtotal * maxAllowedPercent) / 100;
                            if (v > maxFlat) {
                              toast.error(`Your role is limited to a max discount of Rs. ${maxFlat.toFixed(0)} (${maxAllowedPercent}%).`);
                              return;
                            }
                          }
                          form.setValue("discountAmount", v);
                        }} 
                      />
                    </div>
                  </div>
                </div>

                <div className="flex justify-between items-center mb-4">
                  <span className="text-2xl font-bold">Total</span>
                  <span className="text-3xl font-black text-primary">Rs. {grandTotal}</span>
                </div>

                {/* Cash Tendered / Change Calculator
                    Shown only when payment is Cash/COD and marked paid */}
                {(paymentMethod === "Cash" || paymentMethod === "COD") &&
                  paymentStatus === "paid" && (
                  <div className="mb-4 p-3 bg-muted/50 border space-y-2.5">
                    <Label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground block">
                      Cash Received from Customer
                    </Label>
                    {/* Quick-select preset amounts */}
                    <div className="flex gap-1.5">
                      {([500, 1000, 5000] as const).map((amount) => (
                        <Button
                          key={amount}
                          type="button"
                          variant={Number(cashTendered) === amount ? "default" : "outline"}
                          size="sm"
                          className="h-8 flex-1 text-xs font-bold rounded-none px-1"
                          onClick={() => setCashTendered(String(amount))}
                        >
                          {amount}
                        </Button>
                      ))}
                    </div>
                    <Input
                      type="number"
                      placeholder={`Min Rs. ${grandTotal}`}
                      value={cashTendered}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                        setCashTendered(e.target.value)
                      }
                      className="h-12 text-xl font-black text-right shadow-none rounded-none"
                      min={grandTotal}
                    />
                    {/* Change due */}
                    {cashTendered !== "" && Number(cashTendered) >= grandTotal && (
                      <div className="flex justify-between items-center pt-2 border-t border-dashed">
                        <span className="text-sm font-bold text-muted-foreground">
                          Change to Return
                        </span>
                        <span className="text-2xl font-black text-emerald-600">
                          Rs.{" "}
                          {(Number(cashTendered) - grandTotal).toLocaleString()}
                        </span>
                      </div>
                    )}
                    {/* Short payment warning */}
                    {cashTendered !== "" &&
                      Number(cashTendered) > 0 &&
                      Number(cashTendered) < grandTotal && (
                      <div className="flex items-center gap-1.5 text-destructive text-xs font-semibold pt-1">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        Short by Rs.{" "}
                        {(grandTotal - Number(cashTendered)).toLocaleString()}
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3 mb-4">
                   <div className="space-y-1">
                      <Label className="text-xs">Payment Method</Label>
                      <Select 
                        value={paymentMethod} 
                        onValueChange={(value) => { if (isPaymentMethod(value)) form.setValue("paymentMethod", value); }}
                      >
                        <SelectTrigger disabled={!!existingOrder} className="h-10 w-full bg-background shadow-none">
                          <SelectValue placeholder="Payment Method" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Cash">Cash</SelectItem>
                          <SelectItem value="Card">Card</SelectItem>
                          <SelectItem value="JazzCash">JazzCash</SelectItem>
                          <SelectItem value="EasyPaisa">EasyPaisa</SelectItem>
                          {orderType === "delivery" && <SelectItem value="COD">COD</SelectItem>}
                          <SelectItem value="Bank">Bank</SelectItem>
                        </SelectContent>
                      </Select>
                   </div>
                   <div className="space-y-1">
                      <Label className="text-xs">Status</Label>
                      <div className="flex gap-1 h-9 bg-muted p-1">
                         <Button type="button" disabled={!!existingOrder} variant={paymentStatus === "unpaid" ? "destructive" : "ghost"} className="flex-1 h-full text-xs" onClick={() => form.setValue("paymentStatus", "unpaid")}>Unpaid</Button>
                         <Button type="button" disabled={!!existingOrder} variant={paymentStatus === "paid" ? "default" : "ghost"} className="flex-1 h-full text-xs" onClick={() => form.setValue("paymentStatus", "paid")}>Paid</Button>
                      </div>
                   </div>
                </div>

                <Button 
                  type="submit"
                  className="w-full h-14 text-lg font-bold gap-2" 
                  disabled={
                    // For new orders: cart must not be empty
                    // For edits: at least one new item OR one removal must be pending
                    (!existingOrder && items.length === 0) ||
                    (existingOrder && items.length === 0 && itemsToRemove.size === 0) ||
                    !isFormValid ||
                    form.formState.isSubmitting
                  }
                >
                  {form.formState.isSubmitting ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <Check className="h-5 w-5" />
                  )}
                  {form.formState.isSubmitting 
                    ? "Processing..." 
                    : existingOrder
                      ? `Update Order${itemsToRemove.size > 0 ? ` (-${itemsToRemove.size})` : ""}${items.length > 0 ? ` (+${items.length})` : ""}`
                      : "Place Order"}
                </Button>
              </div>
            </form>
          </Form>
          </div>

          {/* Draggable Divider */}
          <div
            className="w-1.5 cursor-col-resize bg-border hover:bg-primary/50 transition-colors shrink-0 z-50 flex items-center justify-center relative select-none"
            onPointerDown={handlePointerDown}
          >
            <div className="h-8 w-1 rounded-full bg-muted-foreground/30" />
          </div>

          {/* RIGHT PANEL: Menu + Deals */}
          <div ref={rightPanelRef} style={{ width: `${100 - leftWidth}%` }} className="flex flex-col bg-muted/10 relative min-w-0">
            {isMenuLoading && (
              <div className="absolute inset-0 z-10 bg-background/50 flex items-center justify-center backdrop-blur-sm">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
              </div>
            )}

            {/* Right panel tab switcher */}
            <div className="p-4 border-b bg-background shrink-0 space-y-3">
              <div className="flex gap-0 border-b">
                <button
                  type="button"
                  onClick={() => setRightTab("menu")}
                  className={`px-6 py-2 text-sm font-semibold border-b-2 transition-none ${rightTab === "menu" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
                >
                  Menu
                </button>
                <button
                  type="button"
                  onClick={() => { setRightTab("deals"); setSearchQuery(""); }}
                  className={`px-6 py-2 text-sm font-semibold border-b-2 transition-none ${rightTab === "deals" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
                >
                  Deals
                </button>
              </div>

              {rightTab === "menu" && (
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search menu instantly..."
                    className="pl-9 h-11 text-base font-medium shadow-none"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    autoFocus
                  />
                </div>
              )}
            </div>

            {/* MENU TAB */}
            {rightTab === "menu" && (
              <div className="flex-1 overflow-y-auto overflow-x-hidden p-4">
                <div className="flex gap-2 pb-4 overflow-x-auto">
                  <Button
                    variant={selectedCategory === "all" ? "default" : "outline"}
                    className="whitespace-nowrap rounded-none"
                    onClick={() => setSelectedCategory("all")}
                  >
                    All Items
                  </Button>
                  {menuData?.categories.map(c => (
                    <Button
                      key={c.id}
                      variant={selectedCategory === c.id ? "default" : "outline"}
                      className="whitespace-nowrap rounded-none"
                      onClick={() => setSelectedCategory(c.id)}
                    >
                      {c.name}
                    </Button>
                  ))}
                </div>

                <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4 mt-2 pb-20">
                  {filteredItems.map(item => {
                    const hasVariants = menuData?.variants.some(v => v.menuItemId === item.id);
                    const hasAddOns = menuData?.addOns.some(a => a.menuItemId === item.id);
                    const cartQty = items.filter(c => c.menuItemId === item.id).reduce((sum, c) => sum + (c.quantity || 0), 0);

                    return (
                      <button
                        key={item.id}
                        type="button"
                        className="group flex flex-col text-left bg-background border overflow-hidden shadow-sm hover:shadow-md hover:border-primary transition-all active:scale-95 relative h-[240px] w-full rounded-none"
                        onClick={() => {
                          const itemVariants = menuData?.variants.filter(v => v.menuItemId === item.id) || [];
                          const itemAddOns = menuData?.addOns.filter(a => a.menuItemId === item.id) || [];
                          if (itemVariants.length === 0 && itemAddOns.length === 0) {
                            // No config needed — add directly with quantity 1, no modal
                            addToCart(item.id, item.name, item.basePrice, null, [], undefined, item.imageUrl);
                          } else {
                            openItemConfig(item);
                          }
                        }}
                      >
                        <div className="w-full h-[120px] bg-muted relative shrink-0">
                          {item.imageUrl ? (
                            <Image src={item.imageUrl as string} alt={item.name} fill className="object-cover transition-transform group-hover:scale-105" sizes="(max-width: 768px) 50vw, 25vw" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center">
                              <ShoppingBag className="w-10 h-10 text-muted-foreground/30" />
                            </div>
                          )}
                          <div className="absolute top-2 left-2 flex flex-col gap-1">
                            {hasVariants && <span className="text-[10px] bg-background/90 backdrop-blur-sm px-1.5 py-0.5 rounded-none font-medium shadow-sm border border-border/50">Variants</span>}
                            {hasAddOns && <span className="text-[10px] bg-background/90 backdrop-blur-sm px-1.5 py-0.5 rounded-none font-medium shadow-sm border border-border/50">Add-ons</span>}
                          </div>
                          {cartQty > 0 && (
                            <div className="absolute top-2 right-2 bg-primary text-primary-foreground text-xs font-bold px-2 py-1 shadow-sm rounded-none">
                              {cartQty} in cart
                            </div>
                          )}
                        </div>
                        <div className="p-3 w-full flex flex-col flex-1 min-h-0">
                          <h4 className="font-bold text-sm line-clamp-1 mb-1 shrink-0">{item.name}</h4>
                          <div className="overflow-hidden mb-2">
                            <p className="text-[11px] text-muted-foreground line-clamp-2 leading-snug break-words">
                              {item.description || "A delicious meal prepared fresh for you."}
                            </p>
                          </div>
                          <div className="text-primary font-black text-sm mt-auto shrink-0">Rs. {item.basePrice}</div>
                        </div>
                      </button>
                    );
                  })}
                  {filteredItems.length === 0 && (
                    <div className="col-span-full py-20 text-center text-muted-foreground">
                      No items found matching your search.
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* DEALS TAB */}
            {rightTab === "deals" && (
              <div className="flex-1 overflow-y-auto p-4">
                {isDealsLoading && (
                  <div className="flex items-center justify-center py-20">
                    <Loader2 className="h-7 w-7 animate-spin text-primary" />
                  </div>
                )}

                {!isDealsLoading && (!dealsData || dealsData.length === 0) && (
                  <div className="text-center py-20 text-muted-foreground">No active deals available.</div>
                )}

                {/* Deal list or deal slot builder */}
                {!isDealsLoading && dealsData && dealsData.length > 0 && !configDeal && (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 pb-20">
                    {dealsData.map((deal) => (
                      <button
                        key={deal.id}
                        type="button"
                        className="group flex flex-col text-left bg-background border overflow-hidden shadow-sm hover:shadow-md hover:border-primary transition-all active:scale-95 rounded-none"
                        onClick={() => openDealConfig(deal)}
                      >
                        <div className="w-full h-[130px] bg-muted relative shrink-0">
                          {deal.imageUrl ? (
                            <Image src={deal.imageUrl as string} alt={deal.name} fill className="object-cover transition-transform group-hover:scale-105" sizes="(max-width: 768px) 50vw, 25vw" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center">
                              <ShoppingBag className="w-10 h-10 text-muted-foreground/30" />
                            </div>
                          )}
                          <div className="absolute top-2 left-2 bg-primary text-primary-foreground text-[10px] font-bold px-2 py-0.5 rounded-none">
                            {deal.eventLabel || "DEAL"}
                          </div>
                        </div>
                        <div className="p-3 flex flex-col gap-1 flex-1">
                          <h4 className="font-bold text-sm line-clamp-1">{deal.name}</h4>
                          {deal.description && (
                            <p className="text-[11px] text-muted-foreground line-clamp-2 leading-snug">{deal.description}</p>
                          )}
                          <div className="flex items-center gap-2 mt-auto pt-2">
                            <span className="text-muted-foreground line-through text-xs">Rs. {deal.originalPrice}</span>
                            <span className="text-primary font-black text-base">Rs. {deal.dealPrice}</span>
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {/* Inline Deal Slot Builder */}
                {!isDealsLoading && configDeal && (
                  <div className="space-y-6 pb-6">
                    <div className="flex items-center gap-3 border-b pb-4">
                      <button
                        type="button"
                        onClick={() => { setConfigDeal(null); setDealSlotSelections({}); setDealQuantity(1); }}
                        className="text-muted-foreground hover:text-foreground p-1"
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 12H5"/><path d="m12 5-7 7 7 7"/></svg>
                      </button>
                      <div>
                        <h3 className="font-bold text-base">{configDeal.name}</h3>
                        <div className="flex items-center gap-2">
                          <span className="text-muted-foreground line-through text-xs">Rs. {configDeal.originalPrice}</span>
                          <span className="text-primary font-black">Rs. {configDeal.dealPrice}</span>
                        </div>
                      </div>
                    </div>

                    {configDeal.slots.map((slot, slotIdx) => {
                      const isFixed = !!slot.menuItemId && !slot.categoryId;
                      const isDynamic = !!slot.categoryId;
                      const isFixedText = slot.isTextOnly || (!slot.menuItemId && !slot.categoryId);

                      // For dynamic slots, filter available items using exact matching
                      const requiredVariantName = slot.requiredVariantName;
                      const fixedMenuItem = slot.menuItem;
                      const fixedMenuVariants = fixedMenuItem ? getAvailableVariants(fixedMenuItem.id) : [];
                      const dynamicItems = isDynamic
                        ? (slot.category?.menuItems || []).filter((mi) => {
                            if (!requiredVariantName) return true;
                            return getAvailableVariants(mi.id).some(variant => variant.name.toLowerCase() === requiredVariantName.toLowerCase());
                          })
                        : [];

                      const currentSelection = dealSlotSelections[slot.id];

                      // Fixed Text slot - auto-completed, no user interaction required
                      if (isFixedText) {
                        return (
                          <div key={slot.id} className="space-y-3">
                            <div className="flex items-center gap-2">
                              <div className="w-6 h-6 rounded-full bg-green-600 text-white flex items-center justify-center text-xs font-bold shrink-0">
                                <Check className="w-3 h-3" />
                              </div>
                              <Label className="font-bold text-sm">
                                {slot.slotName}
                              </Label>
                              <Badge className="ml-auto text-[9px] font-bold rounded-none border bg-green-100 text-green-700 border-green-300">
                                Included
                              </Badge>
                            </div>
                            <div className="flex items-center gap-3 p-3 border border-green-200 bg-green-50/50 rounded-none">
                              <div className="flex-1 min-w-0">
                                <p className="font-semibold text-sm">{slot.quantity}× {slot.fallbackDisplayName || slot.slotName}</p>
                                <p className="text-xs text-green-700 font-medium">Automatically included in this deal</p>
                              </div>
                              <CheckCircle2 className="w-5 h-5 text-green-600 shrink-0" />
                            </div>
                          </div>
                        );
                      }

                      return (
                        <div key={slot.id} className="space-y-3">
                          <div className="flex items-center gap-2">
                            <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${currentSelection ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground border"}`}>
                              {currentSelection ? <Check className="w-3 h-3" /> : slotIdx + 1}
                            </div>
                            <Label className="font-bold text-sm">
                              {slot.slotName}
                              {slot.requiredVariantName && (
                                <span className="ml-2 text-xs font-normal text-muted-foreground">({slot.requiredVariantName})</span>
                              )}
                            </Label>
                          </div>

                          {isFixed && fixedMenuItem && (
                            <div
                              className={`flex flex-col border transition-all rounded-none ${currentSelection?.menuItemId === fixedMenuItem.id && (!fixedMenuVariants.length || currentSelection?.variantId) ? "border-primary bg-primary/5" : "border-border"}`}
                            >
                              <div 
                                className="flex items-center gap-3 p-3 cursor-pointer"
                                onClick={() => {
                                  if (!fixedMenuVariants.length) {
                                    setDealSlotSelections(prev => ({
                                      ...prev,
                                      [slot.id]: { menuItemId: fixedMenuItem.id, name: fixedMenuItem.name, variantId: null, variantName: null }
                                    }));
                                  }
                                }}
                              >
                                {fixedMenuItem.imageUrl && (
                                  <div className="w-12 h-12 relative shrink-0">
                                    <Image src={fixedMenuItem.imageUrl as string} alt={fixedMenuItem.name} fill className="object-cover rounded" sizes="48px" />
                                  </div>
                                )}
                                <div className="flex-1">
                                  <p className="font-semibold text-sm">{fixedMenuItem.name}</p>
                                  {(fixedMenuVariants.length === 0) && (
                                    <p className="text-xs text-muted-foreground mt-1">Included in deal</p>
                                  )}
                                </div>
                                {currentSelection?.menuItemId === fixedMenuItem.id && (!fixedMenuVariants.length || currentSelection?.variantId) && (
                                  <Check className="w-4 h-4 text-primary shrink-0" />
                                )}
                                {currentSelection?.menuItemId === fixedMenuItem.id && (fixedMenuVariants.length ?? 0) > 0 && !currentSelection?.variantId && (
                                  <span className="text-[10px] font-bold text-amber-500 uppercase tracking-wider shrink-0">Pick flavor</span>
                                )}
                              </div>
                              
                              {fixedMenuVariants.length > 0 && (() => {
                                const requiredFilter = slot.requiredVariantName?.trim().toLowerCase();
                                const displayVariants = requiredFilter
                                  ? fixedMenuVariants.filter((v: PosSlotVariant) => v.name.trim().toLowerCase() === requiredFilter)
                                  : fixedMenuVariants;
                                if (displayVariants.length === 0) return null;
                                return (
                                  <div className="px-3 pb-3 pt-1 border-t border-border/50 flex flex-wrap gap-1.5 bg-background">
                                    <p className="w-full text-[10px] font-black uppercase tracking-wider text-muted-foreground mb-1">
                                      {displayVariants.length === 1 ? "Size / Flavor:" : "Choose your flavor:"}
                                    </p>
                                    {displayVariants.map((v: PosSlotVariant) => {
                                      const variantActive = currentSelection?.variantId === v.id;
                                      return (
                                        <button
                                          key={v.id}
                                          type="button"
                                          onClick={() => setDealSlotSelections(prev => ({
                                            ...prev,
                                            [slot.id]: { menuItemId: fixedMenuItem.id, name: fixedMenuItem.name, variantId: v.id, variantName: v.name }
                                          }))}
                                          className={`text-xs px-3 py-1.5 border font-bold transition-all rounded-none ${variantActive ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:border-primary hover:text-foreground"}`}
                                        >
                                          {v.name}
                                        </button>
                                      );
                                    })}
                                  </div>
                                );
                              })()}
                            </div>
                          )}

                          {isDynamic && (
                            <div className="grid grid-cols-3 gap-3">
                              {dynamicItems.length === 0 && (
                                <p className="col-span-2 text-xs text-muted-foreground py-3">No matching items found for this slot.</p>
                              )}
                              {dynamicItems.map((mi) => {
                                const requiredVariantName = slot.requiredVariantName;
                                const matchingVariants = requiredVariantName
                                  ? getAvailableVariants(mi.id).filter(variant => variant.name.toLowerCase() === requiredVariantName.toLowerCase())
                                  : getAvailableVariants(mi.id);

                                const isSelected = currentSelection?.menuItemId === mi.id;
                                // All variants to show as buttons (filtered by requiredVariantName only if set)
                                const allVariants: PosSlotVariant[] = getAvailableVariants(mi.id);
                                const displayVariants = slot.requiredVariantName
                                  ? matchingVariants
                                  : allVariants;

                                return (
                                  <div
                                    key={mi.id}
                                    className={`flex flex-col overflow-hidden border-2 rounded-none transition-all bg-background ${isSelected && (!displayVariants.length || currentSelection?.variantId) ? "border-primary shadow-md" : isSelected ? "border-primary/50" : "border-border hover:border-primary/40"}`}
                                  >
                                    {/* Image */}
                                    <div className="w-full h-28 bg-muted shrink-0 relative">
                                      {mi.imageUrl ? (
                                        <div className="w-full h-full relative">
                                          <Image src={mi.imageUrl as string} alt={mi.name} fill className="object-cover" sizes="48px" />
                                        </div>
                                      ) : (
                                        <div className="w-full h-full flex items-center justify-center">
                                          <ShoppingBag className="w-8 h-8 text-muted-foreground/20" />
                                        </div>
                                      )}
                                      {isSelected && currentSelection?.variantId && (
                                        <div className="absolute top-1.5 right-1.5 bg-primary text-primary-foreground rounded-full p-0.5">
                                          <Check className="w-3 h-3" />
                                        </div>
                                      )}
                                      {isSelected && displayVariants.length > 0 && !currentSelection?.variantId && (
                                        <div className="absolute top-1.5 right-1.5 bg-amber-500 text-white text-[9px] font-bold px-1.5 py-0.5 rounded-none">
                                          Pick flavor
                                        </div>
                                      )}
                                    </div>

                                    {/* Content */}
                                    <div className="p-2 flex flex-col gap-1.5 flex-1">
                                      <p className="font-bold text-xs leading-tight line-clamp-2">{mi.name}</p>

                                      {displayVariants.length > 0 ? (
                                        <div className="flex flex-wrap gap-1 mt-auto">
                                          {displayVariants.map((v) => {
                                            const variantActive = currentSelection?.menuItemId === mi.id && currentSelection?.variantId === v.id;
                                            return (
                                              <button
                                                key={v.id}
                                                type="button"
                                                onClick={() => setDealSlotSelections(prev => ({
                                                  ...prev,
                                                  [slot.id]: { menuItemId: mi.id, name: mi.name, variantId: v.id, variantName: v.name }
                                                }))}
                                                className={`text-[11px] px-2 py-1 border font-semibold transition-all rounded-none ${variantActive ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:border-primary hover:text-foreground"}`}
                                              >
                                                {v.name}
                                              </button>
                                            );
                                          })}
                                        </div>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => setDealSlotSelections(prev => ({
                                            ...prev,
                                            [slot.id]: { menuItemId: mi.id, name: mi.name, variantId: null, variantName: null }
                                          }))}
                                          className={`mt-auto text-[11px] px-2 py-1.5 border font-semibold transition-all rounded-none w-full ${isSelected ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:border-primary hover:text-foreground"}`}
                                        >
                                          {isSelected ? "✓ Selected" : "Select"}
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {/* Quantity + Add to Order */}
                    <div className="border-t pt-4 space-y-4 sticky -bottom-4 -mx-4 px-4 bg-background/95 backdrop-blur-sm pb-4">
                      {(() => {
                        const interactiveSlots: PosDealSlot[] = configDeal.slots.filter(
                          (s: PosDealSlot) => !s.isTextOnly && (s.menuItemId ?? s.categoryId)
                        );

                        const isSlotComplete = (s: PosDealSlot): boolean => {
                          const sel = dealSlotSelections[s.id];
                          if (!sel) return false;
                          // Determine whether the resolved item has variants that still need a choice
                          let needsVariant = false;
                          if (s.categoryId) {
                            const categoryItems: PosSlotMenuItem[] = s.category?.menuItems ?? [];
                            const resolvedItem = categoryItems.find((item) => item.id === sel.menuItemId);
                            needsVariant = !!resolvedItem && getAvailableVariants(resolvedItem.id).length > 0;
                          } else if (s.menuItem) {
                            // For fixed slots, check the FILTERED variant count
                            const reqFilter = s.requiredVariantName?.trim().toLowerCase();
                            const allVars = getAvailableVariants(s.menuItem.id);
                            const filtered = reqFilter
                              ? allVars.filter((v) => v.name.trim().toLowerCase() === reqFilter)
                              : allVars;
                            needsVariant = filtered.length > 0;
                          }
                          return !needsVariant || !!sel.variantId;
                        };

                        const filledSlots = interactiveSlots.filter(isSlotComplete).length;
                        const allFilled = interactiveSlots.every(isSlotComplete);
                        return (
                          <>
                            {!allFilled && (
                              <p className="text-xs text-amber-600 font-semibold">
                                {interactiveSlots.length - filledSlots} selection(s) remaining before you can add to order.
                              </p>
                            )}
                            <div className="flex items-center gap-4">
                              <div className="flex items-center border rounded-none h-10">
                                <Button type="button" variant="ghost" size="icon" className="h-full w-10 rounded-none" onClick={() => setDealQuantity(q => Math.max(1, q - 1))}>
                                  <Minus className="h-3 w-3" />
                                </Button>
                                <span className="w-8 text-center font-bold text-sm">{dealQuantity}</span>
                                <Button type="button" variant="ghost" size="icon" className="h-full w-10 rounded-none" onClick={() => setDealQuantity(q => q + 1)}>
                                  <Plus className="h-3 w-3" />
                                </Button>
                              </div>
                              <Button
                                type="button"
                                disabled={!allFilled}
                                className="flex-1 h-10 rounded-none font-bold"
                                onClick={() => addDealToCart(configDeal)}
                              >
                                Add to Order — Rs. {configDeal.dealPrice * dealQuantity}
                              </Button>
                            </div>
                          </>
                        );
                      })()}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </DialogContent>


      {/* Item Configuration Sub-Modal */}
      <Dialog open={!!configItem} onOpenChange={(open) => !open && setConfigItem(null)}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>{configItem?.name}</DialogTitle>
            <DialogDescription>Configure options before adding to cart</DialogDescription>
          </DialogHeader>
          <div className="py-4 space-y-6">
            {(menuData?.variants?.filter(v => v.menuItemId === configItem?.id)?.length || 0) > 0 && (
              <div className="space-y-3">
                <Label className="text-base font-bold">Size / Variant</Label>
                <div className="grid grid-cols-2 gap-2">
                  {menuData?.variants.filter(v => v.menuItemId === configItem?.id).map(v => (
                    <Button 
                      type="button"
                      key={v.id} 
                      variant={selectedVariant === v.id ? "default" : "outline"} 
                      onClick={() => setSelectedVariant(v.id)}
                      className="justify-between rounded-none"
                    >
                      {v.name} <span>Rs. {v.price}</span>
                    </Button>
                  ))}
                </div>
              </div>
            )}
            
            {(menuData?.addOns?.filter(a => a.menuItemId === configItem?.id)?.length || 0) > 0 && (
              <div className="space-y-3">
                <Label className="text-base font-bold">Add-ons</Label>
                <div className="grid grid-cols-2 gap-2">
                  {menuData?.addOns.filter(a => a.menuItemId === configItem?.id).map(a => (
                    <Button 
                      type="button"
                      key={a.id} 
                      variant={selectedAddOns.has(a.id) ? "default" : "outline"} 
                      onClick={() => {
                        const newSet = new Set(selectedAddOns);
                        if (newSet.has(a.id)) newSet.delete(a.id);
                        else newSet.add(a.id);
                        setSelectedAddOns(newSet);
                      }}
                      className="justify-between rounded-none"
                    >
                      {a.name} <span>+Rs. {a.price}</span>
                    </Button>
                  ))}
                </div>
              </div>
            )}
            
            <div className="space-y-3">
              <Label className="text-base font-bold">Special Instructions</Label>
              <Input 
                placeholder="E.g. No onions, extra spicy..." 
                value={itemSpecialInstructions}
                onChange={(e) => setItemSpecialInstructions(e.target.value)}
                className="shadow-none rounded-none"
              />
            </div>
          </div>
          <DialogFooter>
            <Button onClick={() => { if (configItem) addToCart(configItem.id, configItem.name, configItem.basePrice, selectedVariant, Array.from(selectedAddOns), itemSpecialInstructions, configItem.imageUrl); }} className="w-full h-12 text-lg rounded-none">
              Add to Order
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Dialog>

    <AlertDialog open={splitCheckModalOpen} onOpenChange={setSplitCheckModalOpen}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Table is Occupied</AlertDialogTitle>
          <AlertDialogDescription>
            The selected table currently has an active order. Are you creating a split check / separate bill for this table?
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => setPendingTableId(null)}>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={() => {
            if (pendingTableId) {
              form.setValue("tableId", pendingTableId || "");
              const table = tablesData?.find(t => t.id === pendingTableId);
              form.setValue("tableNumber", table?.name || "");
            }
            setSplitCheckModalOpen(false);
          }}>
            Yes, Continue
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    </>
  );
}

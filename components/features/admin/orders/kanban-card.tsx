"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { LiveOrderProjection } from "@/server/actions/live-orders";
import { cn } from "@/lib/utils";
import { formatDistanceToNow, format } from "date-fns";
import {
  MessageCircle, MapPin, Printer, Plus, UtensilsCrossed, User, Phone,
  Bike, Receipt, CircleCheck, AlertCircle, Banknote, MapPinned,
  UserCircle2, Loader2, CheckCircle2, ChefHat, FileText,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import React, { useState, useEffect } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { OrderStatus } from "@/server/actions/live-orders";
import { ManualOrderDialog } from "./manual-order-dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import {
  cancelLiveOrder, updateTableNumber, removeOrderItem, markOrderPaid,
  assignRiderToOrder, unassignRiderFromOrder, getAvailableRiders, rejectLiveOrder, archiveLiveOrder
} from "@/server/actions/live-orders";
import { getTablesWithStatus, transferTable } from "@/server/actions/tables";
import { MoreVertical, Trash2, ArrowRightLeft } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { VoidReasonDialog } from "./void-reason-dialog";
import { getReceiptSettings } from "@/server/actions/cms";
import { buildAndPrintFromData, buildAndPrintKOTFromData } from "./print-invoice-button";

interface KanbanCardProps {
  order: LiveOrderProjection;
  restaurantId: string;
  role: "admin" | "manager" | "kitchen" | "cashier";
  isOverlay?: boolean;
  onStatusChange?: (id: string, status: OrderStatus, delayReason?: string) => void;
  isStatusPending?: boolean;
}

const getOrderStatusColor = (status: OrderStatus) => {
  switch (status) {
    case "pending": return "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-900/40 dark:text-amber-200 dark:border-amber-700";
    case "approved": return "bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-900/40 dark:text-blue-200 dark:border-blue-700";
    case "preparing": return "bg-purple-100 text-purple-800 border-purple-300 dark:bg-purple-900/40 dark:text-purple-200 dark:border-purple-700";
    case "ready_for_pickup": return "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-900/40 dark:text-emerald-200 dark:border-emerald-700";
    case "out_for_delivery": return "bg-indigo-100 text-indigo-800 border-indigo-300 dark:bg-indigo-900/40 dark:text-indigo-200 dark:border-indigo-700";
    case "delayed": return "bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-900/40 dark:text-rose-200 dark:border-rose-700";
    case "delivered": return "bg-zinc-200 text-zinc-800 border-zinc-300 dark:bg-zinc-800 dark:text-zinc-100 dark:border-zinc-600";
    default: return "bg-muted text-foreground border-border";
  }
};

const getOrderTypeColor = (type: string) => {
  switch (type) {
    case "dine_in":  return "bg-purple-500/10 text-purple-700 dark:text-purple-400 border-purple-500/20";
    case "delivery": return "bg-orange-500/10 text-orange-700 dark:text-orange-400 border-orange-500/20";
    case "pickup":   return "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20";
    default:         return "bg-muted/50 border-primary/20 text-primary";
  }
};

type LiveOrdersCache = { success: boolean; data?: LiveOrderProjection[]; truncated?: boolean };
type OrderDealSelection = NonNullable<LiveOrderProjection["items"][number]["dealSelections"]>[number];

function getSelectedAddOns(value: unknown): { name: string; price?: number }[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap(addOn => {
    if (typeof addOn !== "object" || addOn === null || !("name" in addOn) || typeof addOn.name !== "string") return [];
    const price = "price" in addOn && typeof addOn.price === "number" ? addOn.price : undefined;
    return [{ name: addOn.name, ...(price !== undefined ? { price } : {}) }];
  });
}

function updateOrderInCache(
  queryClient: ReturnType<typeof useQueryClient>,
  restaurantId: string,
  orderId: string,
  update: (current: LiveOrderProjection) => LiveOrderProjection | null,
) {
  queryClient.setQueryData<LiveOrdersCache>(["live-orders", restaurantId], current => {
    if (!current?.data) return current;
    return { ...current, data: current.data.flatMap(order => {
      if (order.id !== orderId) return [order];
      const next = update(order);
      return next ? [next] : [];
    }) };
  });
}

function restoreOrderInCache(
  queryClient: ReturnType<typeof useQueryClient>,
  restaurantId: string,
  previousOrder: LiveOrderProjection | undefined,
) {
  if (!previousOrder) return;
  queryClient.setQueryData<LiveOrdersCache>(["live-orders", restaurantId], current => {
    if (!current?.data) return { success: true, data: [previousOrder], truncated: false };
    const exists = current.data.some(order => order.id === previousOrder.id);
    const restored = exists
      ? current.data.map(order => order.id === previousOrder.id ? previousOrder : order)
      : [...current.data, previousOrder].sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));
    return { ...current, data: restored };
  });
}

function formatPhone(phone: string | null) {
  if (!phone) return "";
  let clean = phone.replace(/\D/g, "");
  if (clean.startsWith("92") && clean.length === 12) clean = "0" + clean.slice(2);
  if (clean.length === 11) return clean.slice(0, 4) + " " + clean.slice(4);
  return phone;
}

// ─── Print receipt helper removed (now imported from print-invoice-button.tsx) ───

export const KanbanCard = React.memo(function KanbanCard({
  order, restaurantId, role, isOverlay, onStatusChange, isStatusPending = false,
}: KanbanCardProps) {
  const [isSheetOpen, setIsSheetOpen]           = useState(false);
  const [isTableEditing, setIsTableEditing]     = useState(false);
  const [editTableValue, setEditTableValue]     = useState(order.tableNumber || "");
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
  const [selectedTransferTableId, setSelectedTransferTableId] = useState("");
  const [isVoidDialogOpen, setIsVoidDialogOpen] = useState(false);
  const [voidTarget, setVoidTarget]             = useState<{ type: "order" | "item"; itemId?: string } | null>(null);
  const [cashTendered, setCashTendered]         = useState<string>("");
  const [isDelayDialogOpen, setIsDelayDialogOpen] = useState(false);
  const [delayReasonDraft, setDelayReasonDraft] = useState("");

  const queryClient = useQueryClient();

  // ── Queries ──────────────────────────────────────────────────────────────────
  const { data: tablesData, isLoading: isTablesLoading, isError: isTablesError, refetch: retryTables } = useQuery({
    queryKey: ["pos-tables", restaurantId],
    queryFn: async () => {
      const res = await getTablesWithStatus();
      if (!res.success) throw new Error(res.error);
      return res.data;
    },
    enabled: isTransferModalOpen,
    staleTime: 15_000,
    retry: false,
  });

  const { data: ridersData, isLoading: isRidersLoading, isError: isRidersError, refetch: retryRiders } = useQuery({
    queryKey: ["available-riders", restaurantId],
    queryFn: async () => {
      const res = await getAvailableRiders();
      if (!res.success) throw new Error(res.error);
      return res.data;
    },
    enabled: isSheetOpen && order.orderType === "delivery",
    staleTime: 1000 * 60 * 5,
    retry: false,
  });

  // ── Mutations ─────────────────────────────────────────────────────────────────
  const cancelMutation = useMutation({
    mutationFn: ({ id, reason, isWaste }: { id: string; reason: string; isWaste: boolean }) => {
      const activeOrder = queryClient.getQueryData<LiveOrdersCache>(["live-orders", restaurantId])?.data?.find(candidate => candidate.id === id);
      return cancelLiveOrder(id, activeOrder?.orderVersion ?? order.orderVersion, reason, isWaste).then(result => {
        if (!result.success) throw new Error(result.error || "Failed to cancel order");
        return result;
      });
    },
    onMutate: async ({ id }) => {
      await queryClient.cancelQueries({ queryKey: ["live-orders", restaurantId] });
      const previousOrder = queryClient.getQueryData<LiveOrdersCache>(["live-orders", restaurantId])?.data?.find(candidate => candidate.id === id);
      updateOrderInCache(queryClient, restaurantId, id, () => null);
      return { previousOrder };
    },
    onError: (error: Error, _variables, context) => {
      restoreOrderInCache(queryClient, restaurantId, context?.previousOrder);
      toast.error(error.message || "Failed to cancel order");
    },
    onSuccess: () => { toast.success("Order cancelled"); setIsVoidDialogOpen(false); setIsSheetOpen(false); },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["live-orders", restaurantId] });
      queryClient.invalidateQueries({ queryKey: ["pos-tables", restaurantId] });
    },
  });

  const markPaidMutation = useMutation({
    mutationFn: (id: string) => {
      return markOrderPaid(id, order.orderVersion).then(result => {
        if (!result.success) throw new Error(result.error || "Failed to mark order paid");
        return result;
      });
    },
    onMutate: async id => {
      await queryClient.cancelQueries({ queryKey: ["live-orders", restaurantId] });
      const previousOrder = queryClient.getQueryData<LiveOrdersCache>(["live-orders", restaurantId])?.data?.find(candidate => candidate.id === id);
      updateOrderInCache(queryClient, restaurantId, id, current => ({ ...current, paymentStatus: "paid", orderVersion: current.orderVersion + 1 }));
      return { previousOrder };
    },
    onError: (error: Error, _id, context) => {
      restoreOrderInCache(queryClient, restaurantId, context?.previousOrder);
      toast.error(error.message || "Failed to mark paid");
    },
    onSuccess: () => toast.success("Payment marked as received"),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["live-orders", restaurantId] }),
  });

  const voidItemMutation = useMutation({
    mutationFn: ({ orderId, itemId, reason, isWaste }: { orderId: string; itemId: string; reason: string; isWaste: boolean }) =>
      removeOrderItem(orderId, order.orderVersion, itemId, reason, isWaste).then(result => {
        if (!result.success) throw new Error(result.error || "Failed to void item");
        return result;
      }),
    onMutate: async ({ orderId, itemId }) => {
      await queryClient.cancelQueries({ queryKey: ["live-orders", restaurantId] });
      const previousOrder = queryClient.getQueryData<LiveOrdersCache>(["live-orders", restaurantId])?.data?.find(candidate => candidate.id === orderId);
      updateOrderInCache(queryClient, restaurantId, orderId, current => {
        const removed = current.items.find(item => item.id === itemId)?.subtotal ?? 0;
        const subtotal = Math.max(0, current.subtotal - removed);
        return { ...current, items: current.items.filter(item => item.id !== itemId), subtotal, totalAmount: Math.max(0, subtotal + current.deliveryFee - current.discountAmount), orderVersion: current.orderVersion + 1 };
      });
      return { previousOrder };
    },
    onError: (error: Error, _variables, context) => {
      restoreOrderInCache(queryClient, restaurantId, context?.previousOrder);
      toast.error(error.message || "Failed to void item");
    },
    onSuccess: () => { toast.success("Item voided"); setIsVoidDialogOpen(false); },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["live-orders", restaurantId] }),
  });

  const updateTableMutation = useMutation({
    mutationFn: ({ orderId, tableNumber }: { orderId: string; tableNumber: string }) =>
      updateTableNumber(orderId, order.orderVersion, tableNumber).then(result => {
        if (!result.success) throw new Error(result.error || "Failed to update table");
        return result;
      }),
    onMutate: async ({ orderId, tableNumber }) => {
      await queryClient.cancelQueries({ queryKey: ["live-orders", restaurantId] });
      const previousOrder = queryClient.getQueryData<LiveOrdersCache>(["live-orders", restaurantId])?.data?.find(candidate => candidate.id === orderId);
      updateOrderInCache(queryClient, restaurantId, orderId, current => ({ ...current, tableNumber, orderVersion: current.orderVersion + 1 }));
      return { previousOrder };
    },
    onError: (error: Error, _variables, context) => {
      restoreOrderInCache(queryClient, restaurantId, context?.previousOrder);
      toast.error(error.message || "Failed to update table");
    },
    onSuccess: () => { setIsTableEditing(false); toast.success("Table number updated"); },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["live-orders", restaurantId] });
      queryClient.invalidateQueries({ queryKey: ["pos-tables", restaurantId] });
    },
  });

  const transferMutation = useMutation({
    mutationFn: ({ orderId, newTableId }: { orderId: string; newTableId: string }) =>
      transferTable(orderId, order.orderVersion, newTableId).then(res => { if (!res.success) throw new Error(res.error || "Failed to transfer table"); return res; }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["live-orders", restaurantId] });
      queryClient.invalidateQueries({ queryKey: ["pos-tables", restaurantId] });
      setIsTransferModalOpen(false);
      setIsSheetOpen(false);
      toast.success("Table transferred successfully");
    },
    onError: (error: Error) => toast.error(error.message || "Failed to transfer table"),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["live-orders", restaurantId] });
      queryClient.invalidateQueries({ queryKey: ["pos-tables", restaurantId] });
    },
  });

  const assignRiderMutation = useMutation({
    mutationFn: async (riderId: string) => {
      const currentVersion = queryClient.getQueryData<LiveOrdersCache>(["live-orders", restaurantId])?.data?.find((candidate) => candidate.id === order.id)?.orderVersion ?? order.orderVersion;
      const result = await assignRiderToOrder(order.id, currentVersion, riderId);
      if (!result.success) throw new Error(result.error || "Failed to assign rider");
      return result;
    },
    onSuccess: (res) => {
      toast.success(`Rider ${res.riderName || ""} assigned`);
    },
    onError: (error: Error) => toast.error(error.message || "Failed to assign rider"),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["live-orders", restaurantId] });
      queryClient.invalidateQueries({ queryKey: ["available-riders", restaurantId] });
    },
  });

  const unassignRiderMutation = useMutation({
    mutationFn: async () => {
      const currentVersion = queryClient.getQueryData<LiveOrdersCache>(["live-orders", restaurantId])?.data?.find((candidate) => candidate.id === order.id)?.orderVersion ?? order.orderVersion;
      const result = await unassignRiderFromOrder(order.id, currentVersion);
      if (!result.success) throw new Error(result.error || "Failed to unassign rider");
      return result;
    },
    onSuccess: () => toast.success("Rider unassigned"),
    onError: (error: Error) => toast.error(error.message),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["live-orders", restaurantId] });
      queryClient.invalidateQueries({ queryKey: ["available-riders", restaurantId] });
    },
  });

  const archiveMutation = useMutation({
    mutationFn: () => archiveLiveOrder(order.id, order.orderVersion).then(result => {
      if (!result.success) throw new Error(result.message || "Failed to archive order");
      return result;
    }),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: ["live-orders", restaurantId] });
      const previousOrder = queryClient.getQueryData<LiveOrdersCache>(["live-orders", restaurantId])?.data?.find(candidate => candidate.id === order.id);
      updateOrderInCache(queryClient, restaurantId, order.id, () => null);
      return { previousOrder };
    },
    onError: (error: Error, _variables, context) => {
      restoreOrderInCache(queryClient, restaurantId, context?.previousOrder);
      toast.error(error.message || "Failed to archive order");
    },
    onSuccess: () => { toast.success("Completed order cleared from the board"); setIsSheetOpen(false); },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["live-orders", restaurantId] }),
  });

  // ── Helpers ───────────────────────────────────────────────────────────────────
  const [rejectReason, setRejectReason] = useState("");

  const printReceipt = async () => {
    try {
      const { data: settings, restaurant } = await getReceiptSettings();
      buildAndPrintFromData(order, settings, restaurant);
    } catch {
      buildAndPrintFromData(order);
    }
  };

  const printKitchenSlip = () => {
    setTimeout(() => {
      buildAndPrintKOTFromData(order);
    }, 0);
  };

  const rejectMutation = useMutation({
    mutationFn: (reason: string) => {
      const activeOrder = queryClient.getQueryData<LiveOrdersCache>(["live-orders", restaurantId])?.data?.find(candidate => candidate.id === order.id);
      return rejectLiveOrder(order.id, activeOrder?.orderVersion ?? order.orderVersion, reason).then(result => {
        if (!result.success) throw new Error(result.error || "Failed to reject order");
        return result;
      });
    },
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: ["live-orders", restaurantId] });
      const previousOrder = queryClient.getQueryData<LiveOrdersCache>(["live-orders", restaurantId])?.data?.find(candidate => candidate.id === order.id);
      updateOrderInCache(queryClient, restaurantId, order.id, () => null);
      return { previousOrder };
    },
    onError: (error: Error, _reason, context) => {
      restoreOrderInCache(queryClient, restaurantId, context?.previousOrder);
      toast.error(error.message || "Failed to reject order");
    },
    onSuccess: () => { toast.success("Order rejected"); setIsSheetOpen(false); },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["live-orders", restaurantId] }),
  });

  const getNextStatus = (current: OrderStatus): { label: string; status: OrderStatus } | null => {
    switch (current) {
      case "pending":          return { label: "Approve Order",     status: "approved" };
      case "approved":         return { label: "Start Preparing",   status: "preparing" };
      case "preparing":        return { label: "Mark as Ready",     status: "ready_for_pickup" };
      case "ready_for_pickup":
        if (order.orderType === "delivery") return { label: "Out for Delivery", status: "out_for_delivery" };
        return { label: "Complete Order", status: "delivered" };
      case "out_for_delivery": return { label: "Mark as Delivered", status: "delivered" };
      case "delayed":          return { label: "Resume Preparation", status: "preparing" };
      default:                 return null;
    }
  };

  const nextAction = getNextStatus(order.status as OrderStatus);

  const isDeliveryReadyNoRider =
    order.orderType === "delivery" &&
    order.status === "ready_for_pickup" &&
    !order.rider;

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: order.id, disabled: isStatusPending });
  const style = { transform: CSS.Transform.toString(transform), transition };

  const isKitchen = role === "kitchen";
  const isDineIn   = order.orderType === "dine_in";

  const rounds = order.items.reduce((acc, item) => {
    const r = item.roundNumber || 1;
    if (!acc[r]) acc[r] = [];
    acc[r].push(item);
    return acc;
  }, {} as Record<number, typeof order.items>);

  const isUpdated  = Object.keys(rounds).length > 1;

  return (
    <>
      <div
        ref={setNodeRef}
        style={style}
        data-kanban-card=""
        {...attributes}
        {...listeners}
        className={cn(
          "rounded-[4px] relative cursor-grab active:cursor-grabbing active:scale-105 overflow-hidden transition-all duration-300 pb-10 receipt-bottom",
          "drop-shadow-[0_3px_3px_rgba(0,0,0,0.1)] hover:drop-shadow-[0_5px_5px_rgba(0,0,0,0.15)] dark:drop-shadow-[0_3px_3px_rgba(0,0,0,0.3)] border",
          "text-stone-950 dark:text-stone-100",
          // Semantic background tinting per status
          order.status === "pending"          && "bg-amber-50/80 dark:bg-amber-950/20 border-amber-200/60 dark:border-amber-900/40",
          order.status === "approved"         && "bg-blue-50/80 dark:bg-blue-950/20 border-blue-200/60 dark:border-blue-900/40",
          order.status === "preparing"        && "border-purple-300/60 dark:border-purple-800/40" && "bg-[#F3E7FF] dark:bg-purple-950/30",
          order.status === "ready_for_pickup" && "bg-emerald-50/80 dark:bg-emerald-950/20 border-emerald-300/60 dark:border-emerald-800/40",
          order.status === "out_for_delivery" && "bg-indigo-50/80 dark:bg-indigo-950/20 border-indigo-200/60 dark:border-indigo-900/40",
          order.status === "delivered"        && "bg-zinc-100/80 dark:bg-zinc-900/40 border-zinc-300/60 dark:border-zinc-700/40",
          order.status === "delayed"          && "bg-orange-50/80 dark:bg-orange-950/20 border-orange-300/60 dark:border-orange-800/40",
          // Fallback for other statuses
          !["pending","approved","preparing","ready_for_pickup","out_for_delivery","delivered","delayed"].includes(order.status) && "bg-white dark:bg-zinc-950 border-black/5 dark:border-white/5",
          isDragging && "opacity-50 ring-2 ring-primary shadow-2xl",
          isOverlay && "ring-2 ring-primary shadow-xl rotate-2",
          order.status === "delayed" && "ring-2 ring-orange-400",
        )}
        onClick={() => setIsSheetOpen(true)}
      >
        <div onClick={(e) => e.stopPropagation()}>
          <Sheet open={isSheetOpen} onOpenChange={setIsSheetOpen}>
            <SheetContent className="w-[400px] sm:w-[450px] p-0 flex flex-col border-l-0 sm:border-l bg-background shadow-2xl">
              {/* ── Sheet Header ── */}
              <SheetHeader className="px-5 sm:px-6 py-4 border-b bg-muted/20 shrink-0 relative">
                {!isKitchen && (
                  <div className="absolute top-4 right-10">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-6 w-6">
                          <MoreVertical className="h-4 w-4 text-muted-foreground" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {isDineIn && (
                          <DropdownMenuItem onSelect={() => setIsTransferModalOpen(true)} className="cursor-pointer font-semibold">
                            <ArrowRightLeft className="w-4 h-4 mr-2" /> Transfer Table
                          </DropdownMenuItem>
                        )}
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <DropdownMenuItem onSelect={(e) => e.preventDefault()} className="text-rose-600 focus:text-rose-600 focus:bg-rose-50 cursor-pointer font-semibold rounded-none">
                              <Trash2 className="w-4 h-4 mr-2" /> Cancel Order
                            </DropdownMenuItem>
                          </AlertDialogTrigger>
                          <AlertDialogContent className="rounded-none">
                            <AlertDialogHeader>
                              <AlertDialogTitle>Cancel Order?</AlertDialogTitle>
                              <AlertDialogDescription>
                                This will cancel the order and remove it from the active board.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel className="rounded-none">Keep Order</AlertDialogCancel>
                              <AlertDialogAction className="rounded-none bg-rose-600 hover:bg-rose-700 text-white" onClick={() => { setVoidTarget({ type: "order" }); setIsVoidDialogOpen(true); }}>
                                Yes, Cancel Order
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                        {order.status === "pending" && (
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <DropdownMenuItem onSelect={(e) => e.preventDefault()} className="text-destructive focus:text-destructive focus:bg-destructive/10 cursor-pointer font-semibold rounded-none">
                                <AlertCircle className="w-4 h-4 mr-2" /> Reject Order
                              </DropdownMenuItem>
                            </AlertDialogTrigger>
                            <AlertDialogContent className="rounded-none">
                              <AlertDialogHeader>
                                <AlertDialogTitle>Reject Order</AlertDialogTitle>
                                <AlertDialogDescription>
                                  Please provide a reason for rejecting this order (e.g., Out of Stock).
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <div className="py-2">
                                <Input 
                                  placeholder="Rejection Reason" 
                                  className="rounded-none"
                                  value={rejectReason} 
                                  onChange={(e) => setRejectReason(e.target.value)} 
                                />
                              </div>
                              <AlertDialogFooter>
                                <AlertDialogCancel className="rounded-none" onClick={() => setRejectReason("")}>Cancel</AlertDialogCancel>
                                <AlertDialogAction 
                                  className="rounded-none bg-destructive text-destructive-foreground hover:bg-destructive/90" 
                                  disabled={!rejectReason.trim()}
                                  onClick={() => {
                                    rejectMutation.mutate(rejectReason);
                                    setRejectReason("");
                                  }}
                                >
                                  Reject Order
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                )}
                <div className="flex flex-col pr-4 gap-2">
                  <SheetTitle className="text-2xl font-black tracking-tight truncate">#{order.id}</SheetTitle>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline" className={cn("uppercase font-black tracking-widest text-[9px] px-1.5 py-0", getOrderTypeColor(order.orderType))}>
                      {order.orderType.replace("_", " ")}
                    </Badge>
                    <Badge variant="outline" className={cn("uppercase font-black tracking-widest text-[9px] px-1.5 py-0", getOrderStatusColor(order.status))}>
                      {order.status.replace(/_/g, " ")}
                    </Badge>
                    {isUpdated && (
                      <Badge className="uppercase font-black tracking-widest text-[9px] px-1.5 py-0 bg-amber-500 hover:bg-amber-500 text-white border-0">
                        ✏ RECALL — {Object.keys(rounds).length} Rounds
                      </Badge>
                    )}
                    {order.status === "delayed" && (
                      <Badge className="uppercase font-black tracking-widest text-[9px] px-1.5 py-0 bg-yellow-400 text-yellow-900 border-0">
                        Delayed
                      </Badge>
                    )}
                    {order.status === "delayed" && order.delayReason && (
                      <p className="mt-2 border-l-2 border-orange-400 pl-2 text-xs text-muted-foreground">{order.delayReason}</p>
                    )}
                  </div>
                  <SheetDescription className="text-[11px] font-semibold mt-0.5 text-muted-foreground flex flex-wrap items-center gap-1.5 uppercase tracking-wider">
                    <Badge className={cn(
                      "uppercase font-black tracking-widest text-[9px] px-1.5 py-0 border-0 shadow-sm",
                      order.paymentStatus === "paid" ? "bg-emerald-500 hover:bg-emerald-600 text-white" : "bg-rose-500 hover:bg-rose-600 text-white"
                    )}>
                      {order.paymentStatus === "paid" ? "Paid" : "Unpaid"}
                    </Badge>
                    <span className="opacity-50">•</span>
                    <LiveTime date={order.createdAt || new Date()} /> ago
                    {order.estimatedReadyAt && (
                      <>
                        <span className="opacity-50">•</span>
                        <span className={cn("font-bold", new Date(order.estimatedReadyAt) < new Date() ? "text-red-500" : "text-emerald-600 dark:text-emerald-400")}>
                          ETA: {new Date(order.estimatedReadyAt) < new Date() ? "Overdue" : format(new Date(order.estimatedReadyAt), "h:mm a")}
                        </span>
                      </>
                    )}
                  </SheetDescription>
                </div>
              </SheetHeader>

              {/* ── Sheet Body ── */}
              <div className="flex-1 overflow-y-auto p-5 sm:px-6 bg-background space-y-6">
                {/* Info Panel */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pb-5 border-b border-dashed">
                  {isDineIn ? (
                    <>
                      <div className="flex flex-col gap-1">
                        <div className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider flex items-center gap-1.5">
                          <UtensilsCrossed className="w-3 h-3" /> Table Info
                        </div>
                        {isTableEditing ? (
                          <Input
                            value={editTableValue}
                            onChange={(e) => setEditTableValue(e.target.value)}
                            className="h-7 w-24 text-xs px-2 font-bold"
                            autoFocus
                            onKeyDown={(e) => {
                              if (e.key === "Enter") { updateTableMutation.mutate({ orderId: order.id, tableNumber: editTableValue }); setIsTableEditing(false); }
                              if (e.key === "Escape") { setIsTableEditing(false); setEditTableValue(order.tableNumber || ""); }
                            }}
                            onBlur={() => {
                              if (editTableValue !== order.tableNumber) updateTableMutation.mutate({ orderId: order.id, tableNumber: editTableValue });
                              setIsTableEditing(false);
                            }}
                          />
                        ) : (
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={cn("font-bold text-base text-foreground", !isKitchen && !order.tableId && "cursor-pointer hover:underline decoration-dashed decoration-primary/50 underline-offset-4")}
                              onClick={() => !isKitchen && !order.tableId && setIsTableEditing(true)}
                            >
                              {order.tableNumber || "N/A"}
                            </span>
                            {order.tableCategoryName && order.tableCategoryName.toLowerCase() !== "general" && (
                              <span className="text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 bg-primary/10 text-primary border border-primary/20">
                                {order.tableCategoryName}
                              </span>
                            )}
                          </div>
                        )}
                        <div className="text-xs font-medium text-muted-foreground">Waiter: {order.waiterName || "Unassigned"}</div>
                      </div>
                      <div className="flex flex-col gap-1">
                        <div className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider flex items-center gap-1.5">
                          <UserCircle2 className="w-3 h-3" /> Customer
                        </div>
                        <div className="font-bold text-sm text-foreground capitalize truncate">{order.customerName || "Walk-in Guest"}</div>
                        {order.customerPhone && (
                          <div className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                            <Phone className="w-3 h-3" /> {formatPhone(order.customerPhone)}
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex flex-col gap-1">
                        <div className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider flex items-center gap-1.5">
                          <UserCircle2 className="w-3 h-3" /> Customer
                        </div>
                        <div className="font-bold text-sm text-foreground capitalize truncate">{order.customerName || "Walk-in Guest"}</div>
                        {order.customerPhone && (
                          <div className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                            <Phone className="w-3 h-3" /> {formatPhone(order.customerPhone)}
                          </div>
                        )}
                      </div>
                      {order.orderType === "delivery" && order.deliveryAddress && (
                        <div className="flex flex-col gap-1">
                          <div className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider flex items-center gap-1.5">
                            <MapPinned className="w-3 h-3" /> Delivery Address
                          </div>
                          {order.latitude && order.longitude ? (
                            <a href={`https://www.google.com/maps?q=${order.latitude},${order.longitude}`} target="_blank" rel="noopener noreferrer" className="font-semibold text-xs text-blue-600 dark:text-blue-400 hover:underline leading-snug line-clamp-3" onClick={(e) => e.stopPropagation()}>
                              {order.deliveryAddress}
                            </a>
                          ) : (
                            <span className="font-semibold text-xs text-foreground leading-snug line-clamp-3">{order.deliveryAddress}</span>
                          )}
                        </div>
                      )}
                    </>
                  )}
                  {(() => {
                    const kitchenNotes = (order.deliveryNotes || "")
                      .split("\n")
                      .filter(l => !l.toLowerCase().startsWith("alternate contact"))
                      .join("\n")
                      .trim();
                    return kitchenNotes ? (
                      <div className="col-span-1 md:col-span-2 flex flex-col gap-1 mt-2">
                        <div className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider flex items-center gap-1.5">
                          <FileText className="w-3 h-3" /> Special Instructions
                        </div>
                        <div className="font-semibold text-xs text-amber-900 bg-amber-100/50 p-2 border border-amber-200 rounded-sm">
                          {kitchenNotes}
                        </div>
                      </div>
                    ) : null;
                  })()
                  }
                </div>

                {/* ── Rider Assignment (delivery only, from ready_for_pickup onwards) ── */}
                {order.orderType === "delivery" && !isKitchen &&
                  ["approved", "preparing", "ready_for_pickup", "delayed", "out_for_delivery", "delivered"].includes(order.status) && (
                  <div className="pb-5 border-b border-dashed space-y-2">
                    <div className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider flex items-center gap-1.5">
                      <Bike className="w-3 h-3" /> Rider Assignment
                    </div>
                    {order.rider ? (
                      <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center text-xs font-black shrink-0">
                            {order.rider.name?.charAt(0).toUpperCase() || "R"}
                          </div>
                          <div>
                            <p className="font-bold text-sm">{order.rider.name}</p>
                            <p className="text-xs text-muted-foreground">{formatPhone(order.rider.phone)}</p>
                          </div>
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 ml-1" />
                        </div>
                        {/* Rider changes are available only before dispatch. */}
                        {["approved", "preparing", "ready_for_pickup", "delayed"].includes(order.status) && <div className="flex items-center gap-2">
                        <Select
                          value=""
                          onValueChange={(id) => assignRiderMutation.mutate(id)}
                          disabled={assignRiderMutation.isPending || isRidersLoading || isRidersError || !ridersData?.length}
                        >
                          <SelectTrigger className="h-7 w-24 text-xs border-dashed">
                            <span className="text-muted-foreground text-xs">Reassign</span>
                          </SelectTrigger>
                          <SelectContent position="popper" align="end" side="bottom" sideOffset={4}>
                            {ridersData?.filter(r => r.id !== order.rider?.id).map(r => (
                              <SelectItem key={r.id} value={r.id}>{r.name} · {r.activeDeliveryCount} active</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Button variant="outline" size="sm" className="h-7 px-2 text-xs" disabled={unassignRiderMutation.isPending} onClick={() => unassignRiderMutation.mutate()}>Unassign</Button>
                        </div>}
                      </div>
                      <p className="ml-9 text-xs text-muted-foreground">{ridersData?.find((rider) => rider.id === order.rider?.id)?.activeDeliveryCount ?? 0} other active deliveries</p>
                      {isRidersLoading && <Skeleton className="h-4 w-36" />}
                      {isRidersError && <div className="flex items-center justify-between text-xs text-destructive"><span>Couldn’t load riders.</span><Button variant="link" size="sm" className="h-auto p-0" onClick={() => void retryRiders()}>Retry</Button></div>}
                      {!isRidersLoading && !isRidersError && ridersData?.length === 0 && <p className="text-xs text-muted-foreground">No riders available.</p>}
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <Select
                          value=""
                          onValueChange={(id) => assignRiderMutation.mutate(id)}
                          disabled={assignRiderMutation.isPending || isRidersLoading || isRidersError || !ridersData?.length}
                        >
                          <SelectTrigger className="h-9 w-full bg-amber-50 border-amber-300 text-amber-800 font-semibold text-sm">
                            {assignRiderMutation.isPending
                              ? <span className="flex items-center gap-1.5"><Loader2 className="w-3 h-3 animate-spin" /> Assigning...</span>
                              : <SelectValue placeholder={isRidersLoading ? "Loading riders…" : isRidersError ? "Riders unavailable" : "Select rider to assign..."} />}
                          </SelectTrigger>
                          <SelectContent position="popper" align="start" side="bottom" sideOffset={4}>
                            {ridersData?.length ? ridersData.map(r => (
                                  <SelectItem key={r.id} value={r.id}>
                                    <span className="font-semibold">{r.name} · {r.activeDeliveryCount} active</span>
                                  </SelectItem>
                                )) : null}
                          </SelectContent>
                        </Select>
                        {isRidersLoading && <Skeleton className="h-4 w-36" />}
                        {isRidersError && <div className="flex items-center justify-between text-xs text-destructive"><span>Couldn’t load riders.</span><Button variant="link" size="sm" className="h-auto p-0" onClick={() => void retryRiders()}>Retry</Button></div>}
                        {!isRidersLoading && !isRidersError && ridersData?.length === 0 && <p className="text-xs text-muted-foreground">No riders available.</p>}
                        <p className="text-[10px] text-amber-700 font-semibold flex items-center gap-1">
                          <AlertCircle className="w-3 h-3 shrink-0" />
                          Assign a rider before dispatching this order
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {/* ── Order Items ── */}
                <div className="space-y-4">
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-sm flex items-center gap-2">
                      <Receipt className="w-4 h-4 text-muted-foreground" /> Order Details
                    </h3>
                    <Badge variant="secondary" className="ml-auto bg-muted font-bold text-[10px]">{order.items.length} items</Badge>
                  </div>

                  {isDineIn && ["preparing", "ready_for_pickup", "out_for_delivery", "delivered"].includes(order.status) && (
                    <div className="flex items-center gap-1.5 text-xs text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-2">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      Kitchen has this order — items cannot be removed. You can still add new items.
                    </div>
                  )}

                  <div className="space-y-4">
                    {Object.entries(rounds).map(([roundNum, roundItems]) => {
                      const addedRound = Number(roundNum) > 1;
                      return (
                        <div key={roundNum} className="space-y-2">
                          {Object.keys(rounds).length > 1 && (
                            <div className={cn("text-[10px] uppercase font-bold tracking-widest pb-1 border-b flex items-center gap-2", addedRound ? "text-amber-700 border-amber-200" : "text-muted-foreground border-border")}>
                              Round {roundNum}
                              {addedRound && <span className="bg-amber-100 text-amber-700 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider">Added Later</span>}
                            </div>
                          )}
                          <div className="flex flex-col gap-3">
                            {roundItems.map((item) => {
                              const addOns = getSelectedAddOns(item.selectedAddOns);
                              const canVoid = !isKitchen && !["preparing", "ready_for_pickup", "out_for_delivery", "delivered"].includes(order.status);
                              const isDeal = item.itemName.includes("[DEAL]");
                              const dealName = isDeal ? item.itemName.replace(/^\[DEAL\]\s*/, "") : null;
                              const dealSelections = isDeal && item.dealSelections ? item.dealSelections : null;
                              
                              return (
                                <div key={item.id} className="flex justify-between items-start">
                                  <div className="flex gap-3 flex-1 min-w-0">
                                    <div className="text-foreground font-black text-sm h-8 w-8 rounded border border-primary/30 bg-primary/5 flex items-center justify-center shrink-0">
                                      {item.quantity}×
                                    </div>
                                    <div className="flex flex-col min-w-0">
                                      <span className="font-bold text-base leading-tight text-foreground">
                                        {isDeal ? dealName : (
                                          <>
                                            {item.itemName}
                                            {item.variantName && item.variantName !== "Deal" && <span className="font-normal text-muted-foreground ml-1 text-sm">({item.variantName})</span>}
                                          </>
                                        )}
                                      </span>
                                      {isDeal && dealSelections && dealSelections.length > 0 && (
                                        <div className="text-xs font-semibold mt-2 space-y-1">
                                          {dealSelections.map((sel: OrderDealSelection, idx: number) => (
                                            <div key={idx} className="text-amber-700 bg-amber-50/60 px-2 py-1 rounded">
                                              <span className="font-bold">Slot {idx + 1}:</span> {sel.name}
                                            </div>
                                          ))}
                                        </div>
                                      )}
                                      {isDeal && !dealSelections && item.specialInstructions && (
                                        <div className="text-xs font-semibold mt-2 space-y-1">
                                          {item.specialInstructions.split(" • ").map((itemLine, idx) => (
                                            <div key={idx} className="text-amber-700 bg-amber-50/60 px-2 py-1 rounded">
                                              {itemLine}
                                            </div>
                                          ))}
                                        </div>
                                      )}
                                      {!isDeal && addOns.length > 0 && (
                                        <span className="text-muted-foreground text-xs font-semibold mt-0.5">
                                          + {addOns.map((a) => String(a.name || "")).join(", ")}
                                        </span>
                                      )}
                                      {!isDeal && item.specialInstructions && !item.specialInstructions.startsWith("[DEAL:") && (
                                        <div className="flex items-start gap-1 mt-1 text-rose-500">
                                          <AlertCircle className="w-3 h-3 shrink-0 mt-0.5" />
                                          <span className="text-xs font-bold leading-tight">{item.specialInstructions}</span>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                  {!isKitchen && (
                                    <div className="flex items-center gap-2 ml-4 shrink-0">
                                      {canVoid ? (
                                        <AlertDialog>
                                          <AlertDialogTrigger asChild>
                                            <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-rose-600 hover:bg-rose-50" aria-label={`Void ${item.itemName}`}>
                                              <Trash2 className="h-3.5 w-3.5" />
                                            </Button>
                                          </AlertDialogTrigger>
                                          <AlertDialogContent>
                                            <AlertDialogHeader>
                                              <AlertDialogTitle>Void this item?</AlertDialogTitle>
                                              <AlertDialogDescription>
                                                This will remove &quot;{item.itemName}&quot; from the order and recalculate the bill.
                                              </AlertDialogDescription>
                                            </AlertDialogHeader>
                                            <AlertDialogFooter>
                                              <AlertDialogCancel>Cancel</AlertDialogCancel>
                                              <AlertDialogAction className="bg-rose-600 hover:bg-rose-700 text-white" onClick={() => { setVoidTarget({ type: "item", itemId: item.id }); setIsVoidDialogOpen(true); }}>
                                                Void Item
                                              </AlertDialogAction>
                                            </AlertDialogFooter>
                                          </AlertDialogContent>
                                        </AlertDialog>
                                      ) : <div className="w-7" />}
                                      <span className="font-bold text-base text-right min-w-[60px]">Rs. {String(item.subtotal)}</span>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* ── Sheet Footer ── */}
              {!isKitchen && (
                <div className="p-5 sm:px-6 border-t bg-background shrink-0 shadow-[0_-10px_40px_-15px_rgba(0,0,0,0.05)]">
                  {/* Financials */}
                  <div className="flex flex-col gap-1 mb-4">
                    {(order.deliveryFee ?? 0) > 0 && (
                      <div className="flex justify-between text-muted-foreground text-xs font-semibold">
                        <span>Delivery Fee</span><span>Rs. {order.deliveryFee.toLocaleString()}</span>
                      </div>
                    )}
                    {(order.discountAmount ?? 0) > 0 && (
                      <div className="flex justify-between text-emerald-600 text-xs font-semibold">
                        <span>Discount</span><span>− Rs. {order.discountAmount.toLocaleString()}</span>
                      </div>
                    )}
                    <div className="flex justify-between items-end mt-1 pt-1 border-t border-dashed">
                      <div className="flex items-center gap-2">
                        <span className="text-lg font-black">Total Bill</span>
                        <Badge variant="outline" className="text-[9px] uppercase font-bold text-muted-foreground flex items-center gap-1 py-0 px-1.5 h-4">
                          <Banknote className="w-3 h-3" /> {order.paymentMethod || "Cash"}
                        </Badge>
                      </div>
                      <span className="text-3xl font-black text-primary tracking-tight">Rs. {order.totalAmount.toLocaleString()}</span>
                    </div>
                  </div>

                  {/* Cash calculator */}
                  {(order.paymentMethod === "Cash" || order.paymentMethod === "COD") && order.paymentStatus === "paid" && (
                    <div className="mb-4 p-3 bg-muted/50 border space-y-2.5">
                      <Label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground block">Cash Received</Label>
                      <div className="flex gap-1.5">
                        {([500, 1000, 5000] as const).map((amount) => (
                          <Button key={amount} type="button" variant={Number(cashTendered) === amount ? "default" : "outline"} size="sm" className="h-8 flex-1 text-xs font-bold rounded-none px-1" onClick={(e) => { e.stopPropagation(); setCashTendered(String(amount)); }}>
                            {amount}
                          </Button>
                        ))}
                      </div>
                      <Input type="number" placeholder={`Min Rs. ${order.totalAmount}`} value={cashTendered} onChange={(e) => setCashTendered(e.target.value)} className="h-12 text-xl font-black text-right shadow-none rounded-none" min={order.totalAmount} onClick={(e) => e.stopPropagation()} />
                      {cashTendered !== "" && Number(cashTendered) >= order.totalAmount && (
                        <div className="flex justify-between items-center pt-2 border-t border-dashed">
                          <span className="text-sm font-bold text-muted-foreground">Change to Return</span>
                          <span className="text-2xl font-black text-emerald-600">Rs. {(Number(cashTendered) - order.totalAmount).toLocaleString()}</span>
                        </div>
                      )}
                      {cashTendered !== "" && Number(cashTendered) > 0 && Number(cashTendered) < order.totalAmount && (
                        <div className="flex items-center gap-1.5 text-destructive text-xs font-semibold pt-1">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          Short by Rs. {(order.totalAmount - Number(cashTendered)).toLocaleString()}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Actions */}
                  <div className="flex flex-col gap-2">
                    {/* Always show Edit Order & Print Bill for all order types */}
                    <div className="flex gap-2 mb-1 w-full">
                      {!(role === "manager" && !["pending", "approved"].includes(order.status)) && (
                        <div onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()} className="shrink-0">
                          <ManualOrderDialog existingOrder={order}>
                            <Button variant="outline" className="h-10 px-3 font-bold text-sm rounded-none shadow-sm hover:shadow-md">
                              <Plus className="w-4 h-4 mr-1" /> Edit
                            </Button>
                          </ManualOrderDialog>
                        </div>
                      )}
                      {order.status === "approved" && (
                        <Button variant="secondary" className="shrink-0 h-10 px-3 font-bold text-sm rounded-none shadow-sm hover:shadow-md bg-orange-100 hover:bg-orange-200 text-orange-800" onClick={(e) => { e.stopPropagation(); printKitchenSlip(); }}>
                          <ChefHat className="w-4 h-4 mr-1" /> Slip
                        </Button>
                      )}
                      <Button variant="default" className="flex-1 h-10 font-bold text-sm rounded-none shadow-sm hover:shadow-md" onClick={(e) => { e.stopPropagation(); printReceipt(); }}>
                        <Printer className="w-4 h-4 mr-2" /> {isKitchen ? "Print KOT" : "Print Receipt"}
                      </Button>
                    </div>
                    {order.paymentStatus === "unpaid" && (
                      <Button variant="default" className="w-full h-10 font-bold text-sm shadow-md bg-emerald-600 hover:bg-emerald-700 text-white" onClick={() => markPaidMutation.mutate(order.id)}>
                        <Banknote className="w-4 h-4 mr-2" /> Mark as Paid
                      </Button>
                    )}
                    {nextAction && (
                      <Button
                        className="w-full h-10 font-bold text-sm shadow-md transition-all"
                        disabled={isDeliveryReadyNoRider || isStatusPending}
                        title={isDeliveryReadyNoRider ? "Assign a rider before dispatching" : undefined}
                        onClick={() => { onStatusChange?.(order.id, nextAction.status); setIsSheetOpen(false); }}
                      >
                        <CircleCheck className="w-4 h-4 mr-2" />
                        {nextAction.label}
                        {isDeliveryReadyNoRider && <span className="ml-2 text-[10px] opacity-70">(assign rider first)</span>}
                      </Button>
                    )}
                    {order.status === "preparing" && (
                      <Button
                        variant="outline"
                        className="w-full h-9 text-xs font-semibold"
                        disabled={isStatusPending}
                        onClick={() => setIsDelayDialogOpen(true)}
                      >
                        <AlertCircle className="w-3.5 h-3.5 mr-2 text-amber-600" />
                        Mark as Delayed
                      </Button>
                    )}
                    {order.status === "delivered" && (
                      <Button
                        variant="secondary"
                        className="w-full h-10 font-bold text-sm shadow-md transition-all bg-rose-500 hover:bg-rose-600 text-white border-0"
                        onClick={() => archiveMutation.mutate()}
                        disabled={archiveMutation.isPending}
                      >
                        {archiveMutation.isPending ? (
                          <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Archiving...</>
                        ) : (
                          <><Trash2 className="w-4 h-4 mr-2 opacity-70" /> Clear from Board</>
                        )}
                      </Button>
                    )}
                    {/* Bottom buttons removed to deduplicate Print UI */}
                  </div>
                </div>
              )}
            </SheetContent>
          </Sheet>
        </div>

        {/* ── Card Face ── */}
        <div className="p-0">

          {/* Row 1: Order ID + Time */}
          <div className="flex items-center justify-between px-4 pt-4 pb-3 border-b border-dashed border-black/20 dark:border-white/20">
            <span className={cn("font-black tracking-tight leading-none", isKitchen ? "text-3xl" : "text-xl")}>#{order.id}</span>
            <div className="flex items-center gap-1.5 shrink-0">
              {order.status === "pending" && (
                order.createdAt ? <PendingOrderAgeIndicator createdAt={order.createdAt} /> : null
              )}
              <div className="text-xs font-bold bg-muted/80 text-muted-foreground border border-black/5 dark:border-white/5 px-2 py-0.5 rounded whitespace-nowrap">
                <LiveTime date={order.createdAt || new Date()} /> ago
              </div>
              {order.estimatedReadyAt && (
                <div className={cn("text-xs font-bold px-2 py-0.5 rounded whitespace-nowrap border", new Date(order.estimatedReadyAt) < new Date() ? "bg-red-500/10 text-red-600 border-red-500/20" : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20")}>
                  {new Date(order.estimatedReadyAt) < new Date() ? "Overdue" : format(new Date(order.estimatedReadyAt), "h:mm a")}
                </div>
              )}
            </div>
          </div>

          {/* Row 2: Status + Type — always on ONE line, no wrap */}
          <div className="flex items-center gap-2 px-4 py-2 border-b border-black/5 dark:border-white/5">
            <Badge className={cn("text-[11px] uppercase font-black tracking-widest px-2.5 py-0.5 border shrink-0", getOrderStatusColor(order.status))}>
              {order.status === "delivered" && order.orderType === "dine_in" ? "Served" : order.status.replace(/_/g, " ")}
            </Badge>
            <Badge variant="outline" className={cn("text-[11px] uppercase font-black tracking-widest px-2.5 py-0.5 shrink-0", getOrderTypeColor(order.orderType))}>
              {order.orderType.replace(/_/g, " ")}
            </Badge>
            {order.paymentStatus === "paid" ? (
              <Badge className="text-[10px] uppercase font-black tracking-widest px-2 py-0.5 bg-emerald-500 hover:bg-emerald-500 text-white border-0 shrink-0">Paid</Badge>
            ) : (
              <Badge variant="outline" className="text-[10px] uppercase font-black tracking-widest px-2 py-0.5 text-red-600 border-red-500/30 bg-red-500/10 shrink-0">Unpaid</Badge>
            )}
            {isUpdated && (
              <Badge className="text-[10px] uppercase font-black tracking-widest px-2 py-0.5 bg-amber-500 hover:bg-amber-500 text-white border-0 shrink-0">✏ Recall</Badge>
            )}
            {order.status === "delayed" && (
              <Badge className="text-[10px] uppercase font-black tracking-widest px-2 py-0.5 bg-yellow-400 text-yellow-900 border-0 shrink-0">Delayed</Badge>
            )}
          </div>

          {/* Details block */}
          {!isKitchen && (
            <div className="px-4 py-2.5 space-y-2 border-b border-dashed border-black/20 dark:border-white/20">
              {isDineIn ? (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center gap-2 text-sm font-bold text-purple-600 dark:text-purple-400">
                    <UtensilsCrossed className="h-4 w-4 shrink-0" />
                    <span className="truncate">{order.tableNumber || "N/A"}</span>
                    {order.tableCategoryName && order.tableCategoryName.toLowerCase() !== "general" && (
                      <span className="text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 bg-primary/10 text-primary border border-primary/20 shrink-0">{order.tableCategoryName}</span>
                    )}
                    <span className="text-muted-foreground font-normal">•</span>
                    <span className="text-foreground font-semibold truncate">{order.waiterName || "Unassigned"}</span>
                  </div>
                  {(order.customerName && order.customerName !== "Walk-in Guest") && (
                    <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                      <User className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                      <span className="capitalize truncate">{order.customerName}</span>
                      {order.customerPhone && (
                        <>
                          <span className="text-muted-foreground">•</span>
                          <span className="tabular-nums text-muted-foreground font-medium">{formatPhone(order.customerPhone)}</span>
                        </>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center gap-2 text-sm font-bold text-foreground">
                    <User className="h-4 w-4 text-muted-foreground shrink-0" />
                    <span className="capitalize truncate">{order.customerName || "Walk-in Guest"}</span>
                  </div>
                  {order.customerPhone && (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground font-medium">
                      <Phone className="h-3.5 w-3.5 shrink-0" />
                      <span className="tabular-nums">{formatPhone(order.customerPhone)}</span>
                    </div>
                  )}
                  {order.orderType === "delivery" && order.rider && (
                    <div className="flex items-center gap-2 text-sm font-bold text-emerald-700 dark:text-emerald-400">
                      <Bike className="h-3.5 w-3.5 shrink-0" />
                      <span>{order.rider.name}</span>
                    </div>
                  )}
                  {order.orderType === "delivery" && !order.rider && (
                    <div className="flex items-center gap-2 text-sm font-bold text-amber-700">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>No rider assigned</span>
                    </div>
                  )}
                  {order.orderType === "delivery" && order.deliveryAddress && (
                    <div className="flex items-start gap-2 text-sm text-muted-foreground font-medium pt-2 border-t border-dashed border-black/20 dark:border-white/20">
                      <MapPin className="h-4 w-4 mt-0.5 text-primary/60 shrink-0" />
                      {order.latitude && order.longitude ? (
                        <a href={`https://www.google.com/maps?q=${order.latitude},${order.longitude}`} target="_blank" rel="noopener noreferrer" className="leading-relaxed hover:underline text-blue-600 dark:text-blue-400 line-clamp-2" onClick={(e) => e.stopPropagation()}>
                          {order.deliveryAddress}
                        </a>
                      ) : (
                        <span className="leading-relaxed line-clamp-2">{order.deliveryAddress}</span>
                      )}
                    </div>
                  )}
                </div>
              )}
              {order.source === "whatsapp" && (
                <div className="flex items-center gap-1.5 text-[10px] uppercase font-black tracking-wider text-green-700 bg-green-500/10 w-fit px-2 py-1 rounded">
                  <MessageCircle className="h-3 w-3" /> WhatsApp Order
                </div>
              )}
            </div>
          )}

          {isKitchen && isDineIn && (
            <div className="px-4 py-2.5 text-sm font-semibold text-purple-600 dark:text-purple-400 flex items-center gap-1.5 border-b border-dashed border-black/20 dark:border-white/20">
              <UtensilsCrossed className="h-3.5 w-3.5" />
              {order.tableNumber || "N/A"} • {order.waiterName || "Unassigned"}
            </div>
          )}

          {order.deliveryNotes && (
            <div className="px-4 py-2 bg-amber-50 dark:bg-amber-900/20 border-b border-dashed border-amber-200 dark:border-amber-900">
              <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-amber-800 dark:text-amber-500 mb-0.5">
                <FileText className="w-3 h-3" /> Order Instructions
              </div>
              <div className="text-sm font-bold text-amber-950 dark:text-amber-100">
                {order.deliveryNotes}
              </div>
            </div>
          )}

          {/* Items */}
          <div className={cn("px-4 py-3 space-y-2.5", isKitchen ? "pb-4" : "")}>
            {Object.entries(rounds).map(([roundNum, roundItems]) => (
              <div key={roundNum} className="space-y-2.5">
                {Object.keys(rounds).length > 1 && (
                  <div className="text-[10px] uppercase font-bold text-muted-foreground tracking-widest flex items-center gap-1.5 mb-1">
                    <span>Round {roundNum}</span>
                    {Number(roundNum) > 1 && <span className="bg-amber-100 text-amber-700 text-[9px] font-black px-1.5 py-0.5 uppercase">Added</span>}
                  </div>
                )}
                {roundItems.map((item) => {
                  const addOns = Array.isArray(item.selectedAddOns) ? (item.selectedAddOns as { name: string }[]) : [];
                  return (
                    <div key={item.id} className={cn("flex justify-between items-start gap-3", item.status === "served" && isKitchen ? "opacity-30 line-through" : "")}>
                      <div className="flex gap-2.5 min-w-0 flex-1">
                        <span className={cn("font-black shrink-0 leading-tight", isKitchen ? "text-2xl text-primary" : "text-base text-primary")}>{item.quantity}×</span>
                        <div className="flex flex-col min-w-0">
                          <span className={cn("font-bold leading-snug", isKitchen ? "text-xl" : "text-[17px]")}>
                            {item.itemName.replace(/^\[DEAL\]\s*/, "")}
                            {item.variantName && item.variantName !== "Combo Deal" && <span className="font-normal text-muted-foreground ml-1 text-[15px]">({item.variantName})</span>}
                          </span>
                          {addOns.length > 0 && <span className={cn("text-muted-foreground font-medium mt-0.5", isKitchen ? "text-base" : "text-sm")}>+ {addOns.map((a) => String(a.name || "")).join(", ")}</span>}
                          {item.specialInstructions && !item.specialInstructions.startsWith("[DEAL:") && (
                            <span className={cn("text-red-500 font-bold mt-0.5", isKitchen ? "text-base" : "text-sm")}>*** {item.specialInstructions}</span>
                          )}
                        </div>
                      </div>
                      {!isKitchen && <span className="text-[15px] font-black text-foreground whitespace-nowrap shrink-0">Rs. {String(item.subtotal)}</span>}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>

          {/* Card footer */}
          {!isKitchen && (
            <div className="px-4 pt-3 pb-2 border-t-2 border-dashed border-black/20 dark:border-white/20 space-y-2">
              {(order.deliveryFee ?? 0) > 0 && (
                <div className="flex justify-between items-center text-sm text-muted-foreground">
                  <span className="font-medium">Delivery</span>
                  <span className="font-semibold">Rs. {order.deliveryFee.toLocaleString()}</span>
                </div>
              )}
              {(order.discountAmount ?? 0) > 0 && (
                <div className="flex justify-between items-center text-sm text-emerald-600 dark:text-emerald-400">
                  <span className="font-medium">Discount</span>
                  <span className="font-semibold">− Rs. {order.discountAmount?.toLocaleString()}</span>
                </div>
              )}
              <div className="flex justify-between items-center pt-0.5">
                <span className="text-base font-bold text-foreground">Total</span>
                <span className="text-2xl font-black text-primary">Rs. {order.totalAmount.toLocaleString()}</span>
              </div>
              {/* Always show Edit & Bill for all order types in summary view */}
              <div className="flex gap-2 pt-1.5 w-full">
                {!(role === "manager" && !["pending", "approved"].includes(order.status)) && (
                  <div onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()} className="shrink-0">
                    <ManualOrderDialog existingOrder={order}>
                      <Button variant="outline" size="sm" className="h-8 px-2 text-xs">
                        <Plus className="h-3 w-3 mr-1" /> Edit
                      </Button>
                    </ManualOrderDialog>
                  </div>
                )}
                {order.status === "approved" && (
                  <Button variant="secondary" size="sm" className="shrink-0 text-xs h-8 px-2 bg-orange-100 hover:bg-orange-200 text-orange-800" onClick={(e) => { e.stopPropagation(); printKitchenSlip(); }}>
                    <ChefHat className="h-3 w-3 mr-1" /> Slip
                  </Button>
                )}
                <Button variant="default" size="sm" className="flex-1 text-xs h-8 rounded-none" onClick={(e) => { e.stopPropagation(); printReceipt(); }}>
                  <Printer className="h-3 w-3 mr-1" /> {isKitchen ? "KOT" : "Receipt"}
                </Button>
              </div>
            </div>
          )}

          {/* Subtle shadow limited to zig-zag bottom curves */}
          <div className="pointer-events-none absolute bottom-0 left-0 right-0 h-3 bg-gradient-to-t from-black/25 dark:from-black/50 to-transparent" />
        </div>
      </div>

      <Dialog open={isDelayDialogOpen} onOpenChange={setIsDelayDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Mark order as delayed</DialogTitle>
            <DialogDescription>Record the reason so the team can resolve the delay.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor={`delay-reason-${order.id}`}>Reason</Label>
            <Textarea id={`delay-reason-${order.id}`} value={delayReasonDraft} maxLength={255} onChange={(event) => setDelayReasonDraft(event.target.value)} placeholder="For example, waiting on an ingredient" />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsDelayDialogOpen(false)}>Cancel</Button>
            <Button disabled={isStatusPending || !delayReasonDraft.trim()} onClick={() => {
              onStatusChange?.(order.id, "delayed", delayReasonDraft.trim());
              setDelayReasonDraft("");
              setIsDelayDialogOpen(false);
              setIsSheetOpen(false);
            }}>Confirm delay</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Transfer Modal ── */}
      <Dialog open={isTransferModalOpen} onOpenChange={setIsTransferModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Transfer Table</DialogTitle>
            <DialogDescription>Move this order to another free table in the same place.</DialogDescription>
          </DialogHeader>
          <div className="py-4">
            {isTablesLoading && <div className="space-y-2"><Skeleton className="h-10 w-full" /><Skeleton className="h-4 w-28" /></div>}
            {isTablesError && <div role="alert" className="flex items-center justify-between text-sm text-destructive"><span>Couldn’t load tables.</span><Button variant="link" size="sm" className="h-auto p-0" onClick={() => void retryTables()}>Retry</Button></div>}
            {!isTablesLoading && !isTablesError && tablesData?.filter(t => !t.isOccupied && (!order.tableCategoryId || t.categoryId === order.tableCategoryId)).length === 0 && <p className="text-sm text-muted-foreground">No free tables in this place.</p>}
            <Select value={selectedTransferTableId} onValueChange={setSelectedTransferTableId}>
              <SelectTrigger className="h-10 w-full bg-background" disabled={isTablesLoading || isTablesError || !tablesData?.some(t => !t.isOccupied && (!order.tableCategoryId || t.categoryId === order.tableCategoryId))}>
                <SelectValue placeholder={isTablesLoading ? "Loading tables…" : isTablesError ? "Tables unavailable" : "Select new table..."} />
              </SelectTrigger>
              <SelectContent>
                {tablesData
                  ?.filter(t => !t.isOccupied && (!order.tableCategoryId || t.categoryId === order.tableCategoryId))
                  .map(table => (
                  <SelectItem key={table.id} value={table.id}>
                    {table.name} · {table.categoryName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsTransferModalOpen(false)}>Cancel</Button>
            <Button disabled={!selectedTransferTableId || transferMutation.isPending || isTablesLoading || isTablesError || !tablesData?.some(t => t.id === selectedTransferTableId && !t.isOccupied)} onClick={() => transferMutation.mutate({ orderId: order.id, newTableId: selectedTransferTableId })}>
              {transferMutation.isPending ? "Transferring..." : "Transfer Order"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>



      <VoidReasonDialog
        open={isVoidDialogOpen}
        onOpenChange={setIsVoidDialogOpen}
        isItemLevel={voidTarget?.type === "item"}
        onConfirm={(reason, isWaste) => {
          if (voidTarget?.type === "order") cancelMutation.mutate({ id: order.id, reason, isWaste });
          else if (voidTarget?.type === "item" && voidTarget.itemId) voidItemMutation.mutate({ orderId: order.id, itemId: voidTarget.itemId, reason, isWaste });
        }}
      />
    </>
  );
}, (prevProps, nextProps) => {
  return (
    prevProps.order.id === nextProps.order.id &&
    prevProps.order.status === nextProps.order.status &&
    prevProps.order.orderVersion === nextProps.order.orderVersion &&
    prevProps.order.paymentStatus === nextProps.order.paymentStatus &&
    prevProps.order.items.length === nextProps.order.items.length &&
    prevProps.order.rider?.name === nextProps.order.rider?.name &&
    prevProps.isStatusPending === nextProps.isStatusPending &&
    prevProps.isOverlay === nextProps.isOverlay &&
    prevProps.role === nextProps.role
  );
});

function LiveTime({ date }: { date: Date | string }) {
  const [timeStr, setTimeStr] = useState<string | null>(null);

  useEffect(() => {
    const update = () => setTimeStr(formatDistanceToNow(new Date(date)).replace("about ", ""));
    const initialUpdate = window.setTimeout(update, 0);
    const interval = setInterval(update, 30000);
    return () => {
      window.clearTimeout(initialUpdate);
      clearInterval(interval);
    };
  }, [date]);

  return <span>{timeStr ?? "just now"}</span>;
}

function PendingOrderAgeIndicator({ createdAt }: { createdAt: Date }) {
  const timestamp = createdAt.getTime();
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    const update = () => setNow(Date.now());
    const initialUpdate = window.setTimeout(update, 0);
    const interval = window.setInterval(update, 30000);
    return () => {
      window.clearTimeout(initialUpdate);
      window.clearInterval(interval);
    };
  }, [timestamp]);

  if (now === null) return null;
  const diffMinutes = (now - timestamp) / 60000;
  if (diffMinutes > 15) return <div className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" title="> 15 mins" />;
  if (diffMinutes > 5) return <div className="w-2.5 h-2.5 rounded-full bg-amber-500" title="5-15 mins" />;
  return <div className="w-2.5 h-2.5 rounded-full bg-emerald-500" title="< 5 mins" />;
}

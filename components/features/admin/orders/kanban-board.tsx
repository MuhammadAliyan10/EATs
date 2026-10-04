"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  DndContext,
  DragOverlay,
  closestCorners,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragStartEvent,
  DragEndEvent,
} from "@dnd-kit/core";
import { useState, useMemo, useEffect, useRef, useCallback, useDeferredValue } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { getLiveOrders, updateLiveOrderStatus, OrderStatus, LiveOrderProjection } from "@/server/actions/live-orders";
import { boardStatus, canTransitionForFulfillment } from "@/lib/orders/fsm";
import { KanbanColumn } from "./kanban-column";
import { KanbanCard } from "./kanban-card";
import { ManualOrderDialog } from "./manual-order-dialog";
import { ShiftManager } from "../finance/shift-manager";
import { toast } from "sonner";
import { Plus, Volume2, VolumeX, Clock } from "lucide-react";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Clock as ClockComponent } from "@/components/shared/clock";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Search } from "lucide-react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Skeleton } from "@/components/ui/skeleton";

export function KanbanSkeleton({ columns }: { columns: OrderStatus[] }) {
  return (
    <div className="flex-1 overflow-x-auto overflow-y-hidden select-none pb-4 kanban-scroll-container">
      <div className="flex h-full gap-4 min-w-max px-0.5">
        {columns.map((col) => (
          <div key={col} className="w-[320px] max-w-[85vw] flex flex-col gap-3 bg-muted/30 border border-border/50 rounded-xl p-3 h-full">
            <div className="flex items-center justify-between mb-2">
              <Skeleton className="h-6 w-32" />
              <Skeleton className="h-5 w-8 rounded-full" />
            </div>
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="bg-card border rounded-lg p-3 shadow-sm space-y-3">
                <div className="flex justify-between items-start">
                  <Skeleton className="h-5 w-16" />
                  <Skeleton className="h-4 w-12" />
                </div>
                <Skeleton className="h-4 w-3/4" />
                <div className="space-y-2 pt-2 border-t border-dashed mt-2">
                  <Skeleton className="h-3 w-full" />
                  <Skeleton className="h-3 w-5/6" />
                </div>
                <div className="flex justify-between items-end pt-2">
                  <Skeleton className="h-5 w-20" />
                  <Skeleton className="h-8 w-24 rounded-md" />
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

interface LiveOrdersBoardProps {
  role: "admin" | "manager" | "kitchen" | "cashier";
  restaurantId: string;
}

type LiveOrdersCache = { success: boolean; data?: LiveOrderProjection[]; truncated?: boolean };
const EMPTY_ORDERS: LiveOrderProjection[] = [];

const KITCHEN_COLUMNS: OrderStatus[] = ["approved", "preparing", "ready_for_pickup"];
const ADMIN_COLUMNS: OrderStatus[] = [
  "pending",
  "approved",
  "preparing",
  "ready_for_pickup",
  "out_for_delivery",
  "delivered",
];

export function LiveOrdersBoard({ role, restaurantId }: LiveOrdersBoardProps) {
  const isKitchen = role === "kitchen";
  const columns = isKitchen ? KITCHEN_COLUMNS : ADMIN_COLUMNS;
  
  const queryClient = useQueryClient();
  const [activeOrder, setActiveOrder] = useState<LiveOrderProjection | null>(null);
  const pendingOrderIds = useRef(new Set<string>());
  const [pendingOrderIdsView, setPendingOrderIdsView] = useState<ReadonlySet<string>>(() => new Set());
  const setOrderStatusPending = useCallback((id: string, pending: boolean) => {
    if (pending) pendingOrderIds.current.add(id);
    else pendingOrderIds.current.delete(id);
    setPendingOrderIdsView(new Set(pendingOrderIds.current));
  }, []);
  const [isMuted, setIsMuted] = useState(false);
  const mutePreferenceLoaded = useRef(false);

  // Persist muted preference
  useEffect(() => {
    const timeout = window.setTimeout(() => {
      try { setIsMuted(localStorage.getItem("orders-alerts-muted") === "true"); } catch { /* Storage may be unavailable. */ }
      mutePreferenceLoaded.current = true;
    }, 0);
    return () => window.clearTimeout(timeout);
  }, []);
  useEffect(() => {
    if (!mutePreferenceLoaded.current) return;
    try { localStorage.setItem("orders-alerts-muted", String(isMuted)); } catch { /* Storage may be unavailable. */ }
  }, [isMuted]);
  const [etaDialog, setEtaDialog] = useState<{ isOpen: boolean; orderId: string | null; newStatus: OrderStatus | null; minutes: string }>({
    isOpen: false,
    orderId: null,
    newStatus: null,
    minutes: "30",
  });
  
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const searchQuery = searchParams.get("search") || "";
  const [searchDraft, setSearchDraft] = useState({ query: searchQuery, value: searchQuery });
  const searchInput = searchDraft.query === searchQuery ? searchDraft.value : searchQuery;
  const deferredSearchQuery = useDeferredValue(searchInput);
  const typeFilter = searchParams.get("type") || "all";
  const searchParamsValue = searchParams.toString();

  const setSearchQuery = (value: string) => setSearchDraft({ query: searchQuery, value });
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(searchParamsValue);
      if (searchInput) params.set("search", searchInput);
      else params.delete("search");
      const next = params.toString();
      if (next !== searchParamsValue) router.replace(`${pathname}${next ? `?${next}` : ""}`, { scroll: false });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput, pathname, searchParamsValue, router]);

  const setTypeFilter = (val: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (val && val !== "all") params.set("type", val);
    else params.delete("type");
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  // Fetch orders with polling
  const { data: result, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["live-orders", restaurantId],
    queryFn: async () => {
      const response = await getLiveOrders();
      if (!response.success) throw new Error(response.error || "Failed to load orders.");
      return response;
    },
    staleTime: 15000,
    refetchInterval: (query) => {
      const data = query.state.data as { data?: LiveOrderProjection[] } | undefined;
      const hasActive = data?.data?.some(order => !["delivered", "cancelled", "rejected"].includes(order.status));
      return hasActive ? 15000 : 60000; // 15s when active, 60s when idle
    },
    refetchIntervalInBackground: false, // stop polling when tab is hidden
  });

  const orders = result?.data ?? EMPTY_ORDERS;

  const filteredOrders = useMemo(() => {
    let filtered = orders;
    
    if (typeFilter !== "all") {
      filtered = filtered.filter(o => o.orderType === typeFilter);
    }
    
    if (deferredSearchQuery.trim() !== "") {
      const q = deferredSearchQuery.toLowerCase().trim();
      filtered = filtered.filter(o => 
        o.id.toLowerCase().includes(q) || 
        (o.customerName && o.customerName.toLowerCase().includes(q)) ||
        (o.customerPhone && o.customerPhone.includes(q))
      );
    }
    
    return filtered;
  }, [orders, deferredSearchQuery, typeFilter]);

  // Audio Alert for New Orders
  const previousAlertIds = useRef<Set<string>>(new Set());
  const hasInitialized = useRef(false);
  
  useEffect(() => {
    if (!result?.success) return;
    const currentIds = new Set(orders.filter(o => isKitchen ? o.status === "approved" : o.status === "pending").map(o => o.id));
    if (!hasInitialized.current) {
      previousAlertIds.current = currentIds;
      hasInitialized.current = true;
      return;
    }
    const hasNewOrder = [...currentIds].some(id => !previousAlertIds.current.has(id));
    if (hasNewOrder && !isMuted) {
      const audio = new Audio("/sounds/new-order-bell.mp3");
      audio.play().catch(err => console.warn("Audio play blocked by browser:", err));
    }
    previousAlertIds.current = currentIds;
  }, [orders, isKitchen, isMuted, result]);

  // Optimistic UI mutation
  const updateStatusMutation = useMutation({
    mutationFn: async ({ id, currentVersion, status, etaMinutes, delayReason }: { id: string; currentVersion: number; status: OrderStatus; etaMinutes?: number; delayReason?: string }) => {
      const res = await updateLiveOrderStatus(id, currentVersion, status, etaMinutes, delayReason);
      if (!res.success) throw new Error(res.message || "Failed to update status");
      return res;
    },
    onMutate: async (newOrder) => {
      await queryClient.cancelQueries({ queryKey: ["live-orders", restaurantId] });
      const previousOrder = queryClient.getQueryData<LiveOrdersCache>(["live-orders", restaurantId])?.data?.find(order => order.id === newOrder.id);
      
      queryClient.setQueryData<LiveOrdersCache>(["live-orders", restaurantId], old => {
        if (!old?.data) return old;
        return {
          ...old,
          data: old.data.map(o =>
            o.id === newOrder.id ? { ...o, status: newOrder.status, orderVersion: o.orderVersion + 1 } : o
          ),
        };
      });
      return { previousOrder };
    },
    onError: (err: Error, newOrder, context) => {
      if (context?.previousOrder) {
        queryClient.setQueryData<LiveOrdersCache>(["live-orders", restaurantId], current => {
          if (!current?.data) return { success: true, data: [context.previousOrder!], truncated: false };
          const exists = current.data.some(order => order.id === newOrder.id);
          return { ...current, data: exists
            ? current.data.map(order => order.id === newOrder.id ? context.previousOrder! : order)
            : [...current.data, context.previousOrder!] };
        });
      }
      
      const errorMessage = err.message || "";
      
      if (errorMessage.includes("CONCURRENCY_CONFLICT")) {
        toast.error("Order was modified by someone else. Refreshing...");
      } else if (errorMessage.includes("INVALID_STATE_TRANSITION")) {
        toast.error(errorMessage.replace("Error: ", ""));
      } else if (errorMessage.includes("RIDER_REQUIRED")) {
        toast.error(errorMessage.split("RIDER_REQUIRED:")[1]?.trim() || "Assign a rider before dispatching this delivery order.");
      } else {
        toast.error(errorMessage || "Failed to update status");
      }
      queryClient.invalidateQueries({ queryKey: ["live-orders", restaurantId] });
    },
    onSettled: (_data, _error, variables) => {
      setOrderStatusPending(variables.id, false);
      queryClient.invalidateQueries({ queryKey: ["live-orders", restaurantId] });
      queryClient.invalidateQueries({ queryKey: ["pos-tables", restaurantId] });
    },
  });

  // DnD Sensors
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor)
  );

  const handleStatusChange = useCallback(
    (orderId: string, newStatus: OrderStatus, delayReason?: string) => {
      if (pendingOrderIds.current.has(orderId)) return;
      // ── P2-3: Read orderVersion from the query cache, not from the `orders`
      // closure. During an in-flight optimistic update the closure holds a
      // stale/mutated version; the cache always reflects the last server-confirmed
      // value, preventing a self-inflicted false CONCURRENCY_CONFLICT.
      const cached = queryClient.getQueryData<{ success: boolean; data: LiveOrderProjection[] }>(
        ["live-orders", restaurantId]
      );
      const order = cached?.data?.find((o) => o.id === orderId);
      if (!order) return;
      if (!canTransitionForFulfillment(order.status, newStatus, order.orderType)) return;

      // Prompt for ETA when moving to preparing
      if (newStatus === "preparing") {
        setEtaDialog({ isOpen: true, orderId, newStatus, minutes: "30" });
        return;
      }

      setOrderStatusPending(orderId, true);
      updateStatusMutation.mutate({
        id: orderId,
        currentVersion: order.orderVersion,
        status: newStatus,
        delayReason,
      });
    },
    // queryClient is stable; updateStatusMutation identity changes only when the
    // mutation state changes — neither triggers a stale orderVersion read.
    [queryClient, updateStatusMutation, restaurantId, setOrderStatusPending]
  );

  const submitEtaDialog = () => {
    if (!etaDialog.orderId || !etaDialog.newStatus) return;
    const mins = parseInt(etaDialog.minutes, 10);

    // ── P2-3: Same cache-read pattern — bypass optimistic state ──────────
    const cached = queryClient.getQueryData<{ success: boolean; data: LiveOrderProjection[] }>(
      ["live-orders", restaurantId]
    );
    const order = cached?.data?.find((o) => o.id === etaDialog.orderId);
    if (!order) return;

    if (pendingOrderIds.current.has(order.id)) return;
    setOrderStatusPending(order.id, true);
    updateStatusMutation.mutate({
      id: etaDialog.orderId,
      currentVersion: order.orderVersion,
      status: etaDialog.newStatus,
      etaMinutes: isNaN(mins) ? undefined : mins,
    });

    setEtaDialog({ isOpen: false, orderId: null, newStatus: null, minutes: "30" });
  };

  const onDragStart = (event: DragStartEvent) => {
    const { active } = event;
    const order = orders.find((o) => o.id === active.id);
    if (order) setActiveOrder(order);
  };

  const onDragEnd = (event: DragEndEvent) => {
    setActiveOrder(null);
    const { active, over } = event;
    if (!over) return;

    const orderId = active.id as string;
    let newStatus = over.id as OrderStatus;
    
    // If dropped over another card (useSortable), get the column status of that card
    const overOrder = orders.find(o => o.id === over.id);
    if (overOrder) {
      newStatus = overOrder.status as OrderStatus;
    }
    
    const order = orders.find(o => o.id === orderId);
    if (order && order.status !== newStatus && !pendingOrderIds.current.has(orderId)) {
      handleStatusChange(orderId, newStatus);
    }
  };

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const isDraggingScroll = useRef(false);
  const dragStartX = useRef(0);
  const dragStartScrollLeft = useRef(0);

  const handleScrollMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    // Only activate on the container itself or column headers, not on cards
    if ((e.target as HTMLElement).closest("[data-kanban-card]")) return;
    isDraggingScroll.current = true;
    dragStartX.current = e.pageX - (scrollContainerRef.current?.offsetLeft ?? 0);
    dragStartScrollLeft.current = scrollContainerRef.current?.scrollLeft ?? 0;
    if (scrollContainerRef.current) scrollContainerRef.current.style.cursor = "grabbing";
  };

  const handleScrollMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDraggingScroll.current || !scrollContainerRef.current) return;
    e.preventDefault();
    const x = e.pageX - (scrollContainerRef.current.offsetLeft ?? 0);
    const walk = (x - dragStartX.current) * 1.2;
    scrollContainerRef.current.scrollLeft = dragStartScrollLeft.current - walk;
  };

  const handleScrollMouseUpOrLeave = () => {
    isDraggingScroll.current = false;
    if (scrollContainerRef.current) scrollContainerRef.current.style.cursor = "";
  };

  if (isLoading) {
    return (
      <div className="flex flex-col h-full">
        {isKitchen ? (
          <div className="flex-none pb-4 pt-2 w-full">
            <div className="flex items-center justify-between bg-card border-b px-4 md:px-6 py-4 -mx-4 md:-mx-6 -mt-4 md:-mt-6 mb-4">
              <Skeleton className="h-7 w-40" />
              <div className="flex gap-4">
                <Skeleton className="h-9 w-28" />
                <Skeleton className="h-9 w-24" />
              </div>
            </div>
          </div>
        ) : (
          <div className="flex-none pb-4 pt-2 w-full">
            <div className="flex items-center justify-between mb-4">
              <div className="space-y-2">
                <Skeleton className="h-8 w-32" />
                <Skeleton className="h-4 w-48" />
              </div>
              <div className="flex gap-2">
                <Skeleton className="h-9 w-24" />
                <Skeleton className="h-9 w-32" />
              </div>
            </div>
          </div>
        )}
        <KanbanSkeleton columns={columns} />
      </div>
    );
  }

  if (isError) {
    return (
      <div role="alert" className="flex min-h-64 flex-col items-center justify-center gap-3 rounded-lg border bg-card p-6 text-center">
        <h2 className="text-lg font-semibold">Orders couldn’t load</h2>
        <p className="max-w-md text-sm text-muted-foreground">{error instanceof Error ? error.message : "Check your connection and try again."}</p>
        <Button onClick={() => void refetch()} variant="outline">Try again</Button>
      </div>
    );
  }

  return (
    <>
      <div className="flex-none pb-4 pt-2 w-full">
        {isKitchen ? (
          <div className="flex items-center justify-between bg-card border-b px-4 md:px-6 py-4 -mx-4 md:-mx-6 -mt-4 md:-mt-6 mb-4">
            <div className="flex items-center gap-3">
              <h1 className="text-xl font-bold tracking-tight">Kitchen Display</h1>
            </div>
            <div className="flex items-center gap-4">
              <Button 
                size="sm" 
                variant={isMuted ? "outline" : "default"} 
                className="gap-2" 
                onClick={() => setIsMuted(!isMuted)}
              >
                {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                <span>{isMuted ? "Alerts Muted" : "Alerts On"}</span>
              </Button>
              <ClockComponent className="text-sm font-semibold tabular-nums text-muted-foreground bg-muted px-3 py-1.5 border" />
            </div>
          </div>
        ) : (
          <PageHeader 
            heading="Live Orders" 
            description="Manage active orders and track kitchen operations" 
            className="mb-0"
          >
            <ShiftManager />
            <ManualOrderDialog>
              <Button size="sm" className="gap-1.5 h-9 hidden sm:flex">
                <Plus className="h-4 w-4" />
                New Order
              </Button>
            </ManualOrderDialog>
            <Button 
              size="sm" 
              variant="outline" 
              className="gap-1.5 h-9" 
              onClick={() => setIsMuted(!isMuted)}
              title={isMuted ? "Unmute new order alerts" : "Mute new order alerts"}
            >
              {isMuted ? <VolumeX className="h-4 w-4 text-muted-foreground" /> : <Volume2 className="h-4 w-4 text-emerald-500" />}
              <span className="hidden sm:inline">{isMuted ? "Muted" : "Alerts On"}</span>
            </Button>
          </PageHeader>
        )}
        
        {/* Filters - Hidden in Kitchen */}
        {!isKitchen && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mt-4 mb-2">
            <div className="relative w-full sm:max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by ID, name, or phone..."
                className="pl-9 h-10 bg-card border shadow-sm focus-visible:ring-1 focus-visible:ring-primary text-sm"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            <ToggleGroup type="single" value={typeFilter} onValueChange={(v) => v && setTypeFilter(v)} className="bg-card border p-1 shadow-sm w-full sm:w-auto justify-start sm:justify-end overflow-x-auto scrollbar-none">
              <ToggleGroupItem value="all" className="h-8 px-4 text-xs font-bold data-[state=on]:bg-primary/10 data-[state=on]:text-primary">All Orders</ToggleGroupItem>
              <ToggleGroupItem value="dine_in" className="h-8 px-4 text-xs font-bold whitespace-nowrap data-[state=on]:bg-purple-500/10 data-[state=on]:text-purple-700 dark:data-[state=on]:text-purple-400">Dine-In</ToggleGroupItem>
              <ToggleGroupItem value="delivery" className="h-8 px-4 text-xs font-bold whitespace-nowrap data-[state=on]:bg-orange-500/10 data-[state=on]:text-orange-700 dark:data-[state=on]:text-orange-400">Delivery</ToggleGroupItem>
              <ToggleGroupItem value="pickup" className="h-8 px-4 text-xs font-bold whitespace-nowrap data-[state=on]:bg-emerald-500/10 data-[state=on]:text-emerald-700 dark:data-[state=on]:text-emerald-400">Pickup</ToggleGroupItem>
            </ToggleGroup>
          </div>
        )}
        {result?.truncated && (
          <div role="status" className="mt-3 rounded-md border border-amber-400/50 bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:bg-amber-950/30 dark:text-amber-100">
            The board shows all active orders and the 50 most recently delivered orders. Use Order History to find older completed orders.
          </div>
        )}
      </div>

      <div className="flex-1 relative">
        <div
          ref={scrollContainerRef}
          className="absolute inset-0 overflow-auto pb-8 pt-2 select-none"
          onMouseDown={handleScrollMouseDown}
          onMouseMove={handleScrollMouseMove}
          onMouseUp={handleScrollMouseUpOrLeave}
          onMouseLeave={handleScrollMouseUpOrLeave}
        >
          <DndContext
            sensors={sensors}
            collisionDetection={closestCorners}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
          >
            <div className={cn("flex gap-4 h-max min-h-[calc(100vh-220px)] items-stretch", isKitchen ? "w-full" : "w-max")}>
              {columns.map((colStatus) => (
                <KanbanColumn
                  key={colStatus}
                  status={colStatus}
                  orders={filteredOrders.filter((o) => boardStatus(o.status) === colStatus)}
                  restaurantId={restaurantId}
                  role={role}
                  onStatusChange={handleStatusChange}
                  pendingOrderIds={pendingOrderIdsView}
                />
              ))}
            </div>
            <DragOverlay>
              {activeOrder ? (
            <KanbanCard order={activeOrder} restaurantId={restaurantId} role={role} isOverlay isStatusPending={pendingOrderIdsView.has(activeOrder.id)} />
              ) : null}
            </DragOverlay>
          </DndContext>
        </div>
      </div>

      <Dialog open={etaDialog.isOpen} onOpenChange={(open) => !open && setEtaDialog(prev => ({ ...prev, isOpen: false }))}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>Confirm Preparation Time</DialogTitle>
            <DialogDescription>
              Provide an estimated time for this order to be ready. This will notify the customer via WhatsApp.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid grid-cols-4 items-center gap-4">
              <Label htmlFor="minutes" className="text-right">
                Minutes
              </Label>
              <Input
                id="minutes"
                type="number"
                value={etaDialog.minutes}
                onChange={(e) => setEtaDialog(prev => ({ ...prev, minutes: e.target.value }))}
                className="col-span-3"
                autoFocus
              />
            </div>
            <div className="flex gap-2 justify-end mt-2">
              {[15, 30, 45, 60].map(m => (
                <Button key={m} variant="outline" size="sm" onClick={() => setEtaDialog(prev => ({ ...prev, minutes: m.toString() }))}>
                  {m}m
                </Button>
              ))}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEtaDialog(prev => ({ ...prev, isOpen: false }))}>Cancel</Button>
            <Button onClick={submitEtaDialog} className="gap-2">
              <Clock className="h-4 w-4" />
              Confirm & Notify
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

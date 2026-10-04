"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ChefHat, CircleCheck, Loader2, Printer, RefreshCw, UtensilsCrossed } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { toast } from "sonner";
import { getKitchenOrders, updateLiveOrderStatus } from "@/server/actions/live-orders";
import type { KitchenOrderProjection } from "@/server/actions/live-orders";
import { buildAndPrintKOTFromData } from "./print-invoice-button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

const EMPTY: KitchenOrderProjection[] = [];

export function KitchenOrdersBoard() {
  const queryClient = useQueryClient();
  const { data, isPending, isError, refetch, dataUpdatedAt } = useQuery({
    queryKey: ["kitchen-orders"],
    queryFn: async () => {
      const result = await getKitchenOrders();
      if (!result.success) throw new Error(result.error);
      return result.data;
    },
    staleTime: 0,
    refetchInterval: 8_000,
    refetchIntervalInBackground: false,
  });

  const statusMutation = useMutation({
    mutationFn: async ({ order, status }: { order: KitchenOrderProjection; status: "preparing" | "ready_for_pickup" }) => {
      const result = await updateLiveOrderStatus(order.id, order.orderVersion, status);
      if (!result.success) throw new Error(result.message);
      return order.id;
    },
    onSuccess: () => toast.success("Kitchen order updated"),
    onError: (error: Error) => toast.error(error.message || "Could not update this order."),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["kitchen-orders"] });
      void queryClient.invalidateQueries({ queryKey: ["live-orders"] });
    },
  });

  const orders = data ?? EMPTY;
  const approved = orders.filter((order) => order.status === "approved");
  const preparing = orders.filter((order) => order.status === "preparing" || order.status === "delayed");

  if (isPending) return <div className="space-y-5"><Skeleton className="h-12 w-64"/><div className="grid gap-4 md:grid-cols-2">{[0, 1, 2, 3].map((key) => <Skeleton key={key} className="h-64" />)}</div></div>;
  if (isError) return <Alert variant="destructive"><AlertTitle>Kitchen orders could not load</AlertTitle><AlertDescription className="mt-2 flex items-center justify-between gap-4">Check the connection, then reload the kitchen queue.<Button variant="outline" onClick={() => void refetch()}>Try again</Button></AlertDescription></Alert>;

  return <main className="flex min-h-0 flex-1 flex-col gap-5">
    <header className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
      <div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Restaurant operations</p><h1 className="mt-1 text-2xl font-bold tracking-tight">Kitchen queue</h1><p className="mt-1 text-sm text-muted-foreground">Only accepted kitchen work is shown here.</p></div>
      <div className="flex items-center gap-2"><span className="hidden text-xs text-muted-foreground sm:inline">Updated {dataUpdatedAt ? formatDistanceToNow(dataUpdatedAt, { addSuffix: true }) : "just now"}</span><Button variant="outline" size="sm" onClick={() => void refetch()}><RefreshCw className="mr-2 size-4"/>Refresh</Button></div>
    </header>
    <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-2">
      <KitchenColumn title="To prepare" icon={<ChefHat className="size-4"/>} orders={approved} actionLabel="Start preparing" busyId={statusMutation.isPending ? statusMutation.variables?.order.id : undefined} onAction={(order) => statusMutation.mutate({ order, status: "preparing" })}/>
      <KitchenColumn title="Preparing" icon={<UtensilsCrossed className="size-4"/>} orders={preparing} actionLabel="Mark ready" busyId={statusMutation.isPending ? statusMutation.variables?.order.id : undefined} onAction={(order) => statusMutation.mutate({ order, status: "ready_for_pickup" })}/>
    </div>
  </main>;
}

function KitchenColumn({ title, icon, orders, actionLabel, busyId, onAction }: {
  title: string;
  icon: React.ReactNode;
  orders: KitchenOrderProjection[];
  actionLabel: string;
  busyId?: string;
  onAction: (order: KitchenOrderProjection) => void;
}) {
  return <section className="flex min-h-[40vh] min-w-0 flex-col border bg-muted/20">
    <div className="flex items-center justify-between border-b bg-card px-4 py-3"><h2 className="flex items-center gap-2 font-semibold">{icon}{title}</h2><Badge variant="secondary">{orders.length}</Badge></div>
    <div className="flex-1 space-y-3 overflow-y-auto p-3">
      {orders.map((order) => <Card key={order.id} className="rounded-md">
        <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0 p-4 pb-2"><div><CardTitle className="text-lg">#{order.id}</CardTitle><p className="mt-1 text-xs text-muted-foreground">{order.createdAt ? formatDistanceToNow(order.createdAt, { addSuffix: true }) : "Time unavailable"}{order.tableNumber ? ` · Table ${order.tableNumber}` : ""}{order.tableCategoryName ? ` · ${order.tableCategoryName}` : ""}</p></div><Badge variant={order.status === "delayed" ? "destructive" : "outline"}>{order.status === "delayed" ? "Delayed" : order.orderType.replaceAll("_", " ")}</Badge></CardHeader>
        <CardContent className="space-y-3 p-4 pt-2">
          {order.status === "delayed" && order.delayReason && <p className="border-l-2 border-destructive pl-2 text-sm text-destructive">{order.delayReason}</p>}
          <ul className="divide-y">{order.items.map((item) => <li key={item.id} className="py-2 first:pt-0 last:pb-0"><div className="flex gap-3"><span className="w-10 shrink-0 text-xl font-bold text-primary">{item.quantity}×</span><div className="min-w-0 flex-1"><p className="font-semibold">{item.itemName}{item.variantName ? <span className="font-normal text-muted-foreground"> ({item.variantName})</span> : null}</p>{item.dealSelections?.map((selection, index) => <p key={`${item.id}-deal-${index}`} className="text-sm text-muted-foreground">• {selection.name}</p>)}{item.selectedAddOns?.map((addOn, index) => <p key={`${item.id}-addon-${index}`} className="text-sm text-muted-foreground">+ {addOn.name}</p>)}{item.specialInstructions && <p className="mt-1 text-sm font-medium text-destructive">Note: {item.specialInstructions}</p>}</div></div></li>)}</ul>
          <div className="flex flex-wrap gap-2 border-t pt-3"><Button onClick={() => onAction(order)} disabled={!!busyId}>{busyId === order.id ? <Loader2 className="mr-2 size-4 animate-spin"/> : <CircleCheck className="mr-2 size-4"/>}{actionLabel}</Button><Button variant="outline" onClick={() => buildAndPrintKOTFromData(order)}><Printer className="mr-2 size-4"/>Kitchen token</Button></div>
        </CardContent>
      </Card>)}
      {!orders.length && <div className="grid min-h-40 place-items-center border border-dashed text-sm text-muted-foreground">No orders in this stage.</div>}
    </div>
  </section>;
}

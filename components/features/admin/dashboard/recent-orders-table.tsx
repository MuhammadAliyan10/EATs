"use client";
import React, { useCallback, useTransition, useState } from "react";
import Link from "next/link";

// FSM-correct action button — only shows valid next transitions per status + orderType
const OrderActionButton = React.memo(function OrderActionButton({
  order,
  isUpdating,
  isPending,
  onUpdate,
}: {
  order: import("@/types/analytics").RecentOrderSummary;
  isUpdating: boolean;
  isPending: boolean;
  onUpdate: (id: string, v: number, s: OrderStatus) => void;
}) {
  const busy = isUpdating || isPending;

  // Terminal states — no actions
  if (["delivered", "cancelled", "rejected"].includes(order.status)) return null;

  // Pending → Accept
  if (order.status === "pending") {
    return (
      <Button size="sm" variant="default" className="h-8 gap-1" disabled={busy}
        onClick={() => onUpdate(order.id, order.orderVersion, "approved")}>
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
        Accept
      </Button>
    );
  }

  // Build next actions respecting FSM + orderType
  const nextOptions: { label: string; status: OrderStatus }[] = [];
  if (order.status === "approved")          nextOptions.push({ label: "Start Preparing",   status: "preparing" });
  if (order.status === "preparing")         nextOptions.push({ label: "Mark Ready",         status: "ready_for_pickup" });
  if (order.status === "ready_for_pickup") {
    if (order.orderType !== "delivery") nextOptions.push({ label: "Mark Delivered", status: "delivered" });
  }
  if (order.status === "out_for_delivery") nextOptions.push({ label: "Mark Delivered",      status: "delivered" });

  if (nextOptions.length === 0) {
    return order.status === "delayed" || (order.status === "ready_for_pickup" && order.orderType === "delivery") ? (
      <Button asChild size="sm" variant="outline" className="h-8"><Link href={`/admin/orders?id=${encodeURIComponent(order.id)}`}>{order.status === "delayed" ? "Review order" : "Assign rider"}</Link></Button>
    ) : null;
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="h-8 w-8 p-0" disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <MoreHorizontal className="h-4 w-4" />}
          <span className="sr-only">Actions</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>Quick Update</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {nextOptions.map((opt) => (
          <DropdownMenuItem
            key={opt.status}
            disabled={busy}
            onSelect={() => onUpdate(order.id, order.orderVersion, opt.status)}
          >
            {opt.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
});


import { useRouter } from "next/navigation";
import { formatDistanceToNow } from "date-fns";
import { ShoppingBag } from "lucide-react";
import { 
  Table, 
  TableBody, 
  TableCell, 
  TableHead, 
  TableHeader, 
  TableRow 
} from "@/components/ui/table";
import { 
  Card, 
  CardContent, 
  CardDescription, 
  CardHeader, 
  CardTitle 
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Globe, MessageCircle, MoreHorizontal, CheckCircle2, Car, Store, Loader2 } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { updateLiveOrderStatus, type OrderStatus } from "@/server/actions/live-orders";
import type { RecentOrderSummary } from "@/types/analytics";

interface RecentOrdersTableProps {
  data: RecentOrderSummary[];
  canUpdate: boolean;
}

const statusConfig: Record<string, { label: string; className: string }> = {
  pending:          { label: "Pending",         className: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/30 dark:text-amber-400 dark:border-amber-800" },
  approved:         { label: "Approved",        className: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/30 dark:text-blue-400" },
  preparing:        { label: "Preparing",       className: "bg-yellow-50 text-yellow-700 border-yellow-200 dark:bg-yellow-950/30 dark:text-yellow-400" },
  out_for_delivery: { label: "Out for Delivery",className: "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/30 dark:text-indigo-400" },
  delivered:        { label: "Delivered",       className: "bg-green-50 text-green-700 border-green-200 dark:bg-green-950/30 dark:text-green-400" },
  cancelled:        { label: "Cancelled",       className: "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/30 dark:text-red-400" },
  rejected:         { label: "Rejected",        className: "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/30 dark:text-red-400" },
  delayed:          { label: "Delayed",         className: "bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/30 dark:text-orange-400" },
  ready_for_pickup: { label: "Ready to Pickup", className: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-400" },
};

export function RecentOrdersTable({ data, canUpdate }: RecentOrdersTableProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const handleUpdateStatus = useCallback((orderId: string, orderVersion: number, newStatus: OrderStatus) => {
    setUpdatingId(orderId);
    startTransition(async () => {
      try {
        const result = await updateLiveOrderStatus(orderId, orderVersion, newStatus);
        if (result.success) {
          toast.success(`Order updated to ${newStatus.replace(/_/g, " ")}`);
          router.refresh();
        } else {
          toast.error(result.message || "Failed to update status");
        }
      } catch (error: unknown) {
        toast.error(error instanceof Error ? error.message : "Could not update this order. Try again.");
      } finally {
        setUpdatingId(null);
      }
    });
  }, [router]);

  return (
    <Card className="col-span-full xl:col-span-2 border-border shadow-sm">
      <CardHeader className="flex flex-row items-center justify-between pb-4">
        <div>
          <CardTitle className="text-base font-semibold">Recent Orders</CardTitle>
          <CardDescription className="text-xs mt-0.5">Latest orders across all channels</CardDescription>
        </div>
        <Button variant="outline" size="sm" onClick={() => router.push("/admin/orders")} className="text-xs gap-1.5">
          View All Live Orders
        </Button>
      </CardHeader>
      <CardContent>
        {data.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <ShoppingBag className="h-8 w-8 text-muted-foreground/40 mb-3" />
            <p className="text-sm font-medium text-muted-foreground">No orders yet</p>
            <p className="text-xs text-muted-foreground/70 mt-1">New orders from every channel will appear here.</p>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent border-border">
                <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Order</TableHead>
                <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Customer</TableHead>
                <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Source</TableHead>
                <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Type</TableHead>
                <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Status</TableHead>
                <TableHead className="text-right text-xs font-semibold text-muted-foreground uppercase tracking-wide">Amount</TableHead>
                <TableHead className="text-right text-xs font-semibold text-muted-foreground uppercase tracking-wide">Time</TableHead>
                {canUpdate && <TableHead className="text-right text-xs font-semibold text-muted-foreground uppercase tracking-wide">Action</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.map((order) => {
                return (
                  <TableRow key={order.id} className="hover:bg-muted/50">
                    <TableCell className="font-medium">
                      <Link className="font-mono text-primary hover:underline" href={`/admin/orders?id=${encodeURIComponent(order.id)}`} title={order.id}>
                        <span aria-hidden="true">#</span>{order.id.slice(-6).toUpperCase()}
                        <span className="sr-only">, open order details</span>
                      </Link>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col">
                        <span>{order.customerName}</span>
                        <span className="text-xs text-muted-foreground">{order.itemsCount} items</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        {order.source === "whatsapp" ? (
                          <MessageCircle className="h-3.5 w-3.5 text-green-500" />
                        ) : order.source === "website" ? (
                          <Globe className="h-3.5 w-3.5 text-blue-500" />
                        ) : (
                          <Store className="h-3.5 w-3.5 text-purple-500" />
                        )}
                        <span className="capitalize">{order.source}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        {order.orderType === "delivery" ? (
                          <Car className="h-3.5 w-3.5" />
                        ) : (
                          <ShoppingBag className="h-3.5 w-3.5" />
                        )}
                        <span className="capitalize">{order.orderType}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className={statusConfig[order.status]?.className || ""}>
                        {statusConfig[order.status]?.label || order.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-medium">
                      Rs. {order.totalAmount.toLocaleString()}
                    </TableCell>
                    <TableCell className="text-right text-muted-foreground text-xs">
                      {formatDistanceToNow(new Date(order.createdAt), { addSuffix: true })}
                    </TableCell>
                    {canUpdate && <TableCell className="text-right">
                      <OrderActionButton
                        order={order}
                        isUpdating={updatingId === order.id}
                        isPending={isPending}
                        onUpdate={handleUpdateStatus}
                      />
                    </TableCell>}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

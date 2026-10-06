import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { format, formatDistanceToNow } from "date-fns";
import {
  ArrowLeft,
  Bike,
  CheckCircle2,
  MapPin,
  PackageCheck,
  Phone,
  ReceiptText,
  Store,
  UserRound,
  Utensils,
} from "lucide-react";

import { getOrderDetails } from "@/server/actions/order-history";
import { getReceiptSettings } from "@/server/actions/cms";
import { ReceiptLayout } from "@/components/features/admin/orders/receipt-layout";
import { PrintInvoiceButton, MarkOrderPaidButton } from "@/components/features/admin/orders/print-invoice-button";
import { RefundOrderDialog } from "@/components/features/admin/orders/refund-order-dialog";
import { getSession } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/rbac";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";

export const metadata: Metadata = { title: "Order Details" };
export const dynamic = "force-dynamic";

const statusStyles: Record<string, string> = {
  pending: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300",
  approved: "border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300",
  preparing: "border-yellow-200 bg-yellow-50 text-yellow-800 dark:border-yellow-900 dark:bg-yellow-950/40 dark:text-yellow-300",
  ready_for_pickup: "border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-900 dark:bg-teal-950/40 dark:text-teal-300",
  out_for_delivery: "border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-300",
  delivered: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300",
  delayed: "border-orange-200 bg-orange-50 text-orange-800 dark:border-orange-900 dark:bg-orange-950/40 dark:text-orange-300",
  cancelled: "border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300",
  rejected: "border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300",
};

function money(amount: number): string {
  return `Rs. ${amount.toLocaleString()}`;
}

function addOnNames(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((addOn) =>
    typeof addOn === "object" && addOn !== null && "name" in addOn && typeof addOn.name === "string"
      ? [addOn.name]
      : [],
  );
}

function DetailLine({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 text-sm">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="text-right font-medium">{children}</span>
    </div>
  );
}

export default async function OrderDetailsPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  const [result, receipt] = await Promise.all([getOrderDetails(orderId), getReceiptSettings()]);
  if (!result.success || !result.data) {
    if (result.error === "Order not found") notFound();
    return <main className="mx-auto max-w-3xl rounded-xl border bg-card p-8 text-center shadow-sm"><h1 className="text-lg font-semibold">Couldn’t load this order</h1><p className="mt-2 text-sm text-muted-foreground">The order details are temporarily unavailable. Try again, or return to order history.</p><div className="mt-5 flex justify-center gap-2"><Button variant="outline" asChild><Link href="/admin/orders/history">Back to order history</Link></Button><Button asChild><Link href={`/admin/orders/details/${encodeURIComponent(orderId)}`}>Try again</Link></Button></div></main>;
  }

  const order = result.data;
  const session = await getSession();
  const canRefund = hasPermission(session, "finance", "update") && order.paymentSummary !== null;
  const isDineIn = order.orderType === "dine_in";
  const isDelivery = order.orderType === "delivery";
  const totalQuantity = order.items.reduce((total, item) => total + item.quantity, 0);
  const createdDate = order.createdAt ? new Date(order.createdAt) : null;
  const latitude = order.deliveryLatitude ?? (order.latitude === null ? null : String(order.latitude));
  const longitude = order.deliveryLongitude ?? (order.longitude === null ? null : String(order.longitude));
  const mapUrl = latitude && longitude ? `https://maps.google.com/?q=${latitude},${longitude}` : null;

  return (
    <main className="mx-auto max-w-7xl space-y-6 pb-10">
      <header className="flex flex-col gap-4 border-b pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <Button variant="outline" size="icon" asChild className="mt-0.5 shrink-0 rounded-lg">
            <Link href="/admin/orders/history" aria-label="Back to order history"><ArrowLeft className="h-4 w-4" /></Link>
          </Button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight">Order #{order.id.toUpperCase()}</h1>
              <Badge variant="outline" className={statusStyles[order.status] ?? ""}>{order.status.replace(/_/g, " ").toUpperCase()}</Badge>
              <Badge className={order.paymentStatus === "paid" ? "bg-emerald-600 text-white hover:bg-emerald-600" : "bg-amber-600 text-white hover:bg-amber-600"}>
                {order.paymentStatus.replace(/_/g, " ").toUpperCase()}
              </Badge>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {createdDate ? `${format(createdDate, "EEEE, MMM d, yyyy · h:mm a")} · ${formatDistanceToNow(createdDate, { addSuffix: true })}` : "Order date unavailable"}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 sm:justify-end">
          <MarkOrderPaidButton orderId={order.id} paymentStatus={order.paymentStatus} />
          {canRefund && order.paymentSummary && <RefundOrderDialog
            orderId={order.id}
            paymentStatus={order.paymentStatus}
            paidAmount={order.paymentSummary.paidAmount}
            refundedAmount={order.paymentSummary.refundedAmount}
            refundableAmount={order.paymentSummary.refundableAmount}
          />}
          <PrintInvoiceButton />
        </div>
      </header>

      {(order.isWaste || order.voidReason || order.rejectionReason || order.delayReason) && (
        <div className="grid gap-3 sm:grid-cols-2">
          {(order.isWaste || order.voidReason) && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200"><p className="font-semibold">Voided or marked as waste</p><p className="mt-1">{order.voidReason || "This order was marked as waste."}</p></div>}
          {(order.rejectionReason || order.delayReason) && <div className="rounded-lg border border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-950 dark:border-orange-900 dark:bg-orange-950/30 dark:text-orange-200"><p className="font-semibold">{order.rejectionReason ? "Order rejected" : "Order delayed"}</p><p className="mt-1">{order.rejectionReason || order.delayReason}</p></div>}
        </div>
      )}

      <section aria-label="Order summary" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="rounded-xl shadow-sm"><CardContent className="flex items-center justify-between p-4"><div><p className="text-xs font-medium text-muted-foreground">Order total</p><p className="mt-1 text-2xl font-bold tracking-tight">{money(order.totalAmount)}</p></div><span className="rounded-lg bg-primary/10 p-2.5 text-primary"><ReceiptText className="h-5 w-5" /></span></CardContent></Card>
        <Card className="rounded-xl shadow-sm"><CardContent className="flex items-center justify-between p-4"><div><p className="text-xs font-medium text-muted-foreground">Items</p><p className="mt-1 text-2xl font-bold tracking-tight">{totalQuantity}<span className="ml-1.5 text-sm font-medium text-muted-foreground">across {order.items.length} lines</span></p></div><span className="rounded-lg bg-blue-500/10 p-2.5 text-blue-600"><PackageCheck className="h-5 w-5" /></span></CardContent></Card>
        <Card className="rounded-xl shadow-sm"><CardContent className="flex items-center justify-between p-4"><div><p className="text-xs font-medium text-muted-foreground">Order type</p><p className="mt-1 text-lg font-semibold capitalize">{order.orderType.replace(/_/g, " ")}</p></div><span className="rounded-lg bg-violet-500/10 p-2.5 text-violet-600">{isDineIn ? <Utensils className="h-5 w-5" /> : isDelivery ? <Bike className="h-5 w-5" /> : <Store className="h-5 w-5" />}</span></CardContent></Card>
        <Card className="rounded-xl shadow-sm"><CardContent className="flex items-center justify-between p-4"><div><p className="text-xs font-medium text-muted-foreground">Payment method</p><p className="mt-1 text-lg font-semibold">{order.paymentMethod}</p></div><span className="rounded-lg bg-emerald-500/10 p-2.5 text-emerald-600"><CheckCircle2 className="h-5 w-5" /></span></CardContent></Card>
      </section>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(320px,1fr)]">
        <div className="space-y-5">
          <Card className="overflow-hidden rounded-xl shadow-sm">
            <CardHeader className="border-b bg-muted/20 px-5 py-4">
              <div className="flex items-center justify-between gap-3">
                <div><CardTitle className="text-base">Items in this order</CardTitle><CardDescription className="mt-1">{order.items.length} item lines · {totalQuantity} items total</CardDescription></div>
                <span className="text-xs font-medium text-muted-foreground">{order.orderVersion > 1 ? `Updated ${order.orderVersion - 1} ${order.orderVersion === 2 ? "time" : "times"}` : "Original order"}</span>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="hidden grid-cols-[minmax(0,1fr)_64px_100px_110px] gap-3 border-b bg-muted/10 px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground sm:grid">
                <span>Item</span><span className="text-center">Qty</span><span className="text-right">Each</span><span className="text-right">Total</span>
              </div>
              <div className="divide-y">
                {order.items.map((item) => {
                  const isDeal = item.itemName.startsWith("[DEAL]");
                  const itemName = isDeal ? item.itemName.replace(/^\[DEAL\]\s*/, "") : item.itemName;
                  const addons = addOnNames(item.selectedAddOns);
                  const unitPrice = item.quantity > 0 ? Math.round(item.subtotal / item.quantity) : item.unitPrice;
                  return <article key={item.id} className="grid gap-3 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_64px_100px_110px] sm:items-start">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{itemName}</h3>{isDeal && <Badge variant="secondary" className="text-[10px]">Deal</Badge>}</div>
                      {item.variantName && !["Deal", "Combo Deal"].includes(item.variantName) && <p className="mt-1 text-xs text-muted-foreground">Option: {item.variantName}</p>}
                      {addons.length > 0 && <p className="mt-1 text-xs text-muted-foreground">Add-ons: {addons.join(", ")}</p>}
                      {item.dealSelections?.map((selection, index) => <p key={`${item.id}-deal-${index}`} className="mt-1 text-xs text-muted-foreground">• {selection.name}{selection.quantity > 1 ? ` × ${selection.quantity}` : ""}</p>)}
                      {item.specialInstructions && <p className="mt-2 rounded-md bg-amber-50 px-2.5 py-2 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">Kitchen note: {item.specialInstructions}</p>}
                    </div>
                    <div className="flex justify-between text-sm sm:block sm:text-center"><span className="text-muted-foreground sm:hidden">Quantity</span><span className="font-medium">{item.quantity}</span></div>
                    <div className="flex justify-between text-sm sm:block sm:text-right"><span className="text-muted-foreground sm:hidden">Each</span><span>{money(unitPrice)}</span></div>
                    <div className="flex justify-between text-sm sm:block sm:text-right"><span className="text-muted-foreground sm:hidden">Line total</span><span className="font-semibold">{money(item.subtotal)}</span></div>
                  </article>;
                })}
                {order.items.length === 0 && <p className="px-5 py-10 text-center text-sm text-muted-foreground">No item details were saved for this order.</p>}
              </div>
            </CardContent>
          </Card>

          <Card className="rounded-xl shadow-sm">
            <CardHeader className="pb-3"><CardTitle className="text-base">Payment breakdown</CardTitle></CardHeader>
            <CardContent className="space-y-3 px-5 pb-5">
              <DetailLine label="Items subtotal">{money(order.subtotal)}</DetailLine>
              {order.deliveryFee > 0 && <DetailLine label="Delivery fee">{money(order.deliveryFee)}</DetailLine>}
              {order.discountAmount > 0 && <DetailLine label={order.couponCode ? `Discount · ${order.couponCode}` : "Discount"}><span className="text-emerald-700 dark:text-emerald-400">− {money(order.discountAmount)}</span></DetailLine>}
              <Separator />
              <DetailLine label="Total charged"><span className="text-lg font-bold text-foreground">{money(order.totalAmount)}</span></DetailLine>
              <DetailLine label="Payment status">{order.paymentStatus.replace(/_/g, " ").toUpperCase()}</DetailLine>
              {order.paymentSummary && <>
                <DetailLine label="Amount paid">{money(order.paymentSummary.paidAmount)}</DetailLine>
                {order.paymentSummary.refundedAmount > 0 && <DetailLine label="Amount refunded">{money(order.paymentSummary.refundedAmount)}</DetailLine>}
              </>}
            </CardContent>
          </Card>
        </div>

        <aside className="space-y-5">
          <Card className="rounded-xl shadow-sm">
            <CardHeader className="pb-3"><CardTitle className="text-base">Customer</CardTitle></CardHeader>
            <CardContent className="space-y-4 px-5 pb-5">
              <div className="flex items-center gap-3"><span className="rounded-lg bg-muted p-2"><UserRound className="h-4 w-4 text-muted-foreground" /></span><div className="min-w-0"><p className="truncate font-semibold">{order.customerName || "Walk-in guest"}</p><p className="text-xs text-muted-foreground">Customer</p></div></div>
              {order.customerPhone && <a href={`tel:${order.customerPhone}`} className="flex items-center gap-3 text-sm hover:text-primary"><span className="rounded-lg bg-muted p-2"><Phone className="h-4 w-4 text-muted-foreground" /></span>{order.customerPhone}</a>}
              {isDelivery && order.deliveryAddress && <div className="flex items-start gap-3"><span className="rounded-lg bg-blue-500/10 p-2"><MapPin className="h-4 w-4 text-blue-600" /></span><div className="min-w-0"><p className="text-xs font-medium text-muted-foreground">Delivery address</p><p className="mt-1 text-sm leading-relaxed">{order.deliveryAddress}</p>{mapUrl && <a href={mapUrl} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs font-medium text-primary hover:underline">Open map</a>}</div></div>}
              {order.deliveryNotes && <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200"><span className="font-semibold">Order instructions: </span>{order.deliveryNotes}</div>}
            </CardContent>
          </Card>

          <Card className="rounded-xl shadow-sm">
            <CardHeader className="pb-3"><CardTitle className="text-base">Fulfillment</CardTitle></CardHeader>
            <CardContent className="space-y-4 px-5 pb-5">
              {createdDate && <DetailLine label="Placed">{format(createdDate, "MMM d, yyyy · h:mm a")}</DetailLine>}
              {order.estimatedReadyAt && <DetailLine label="Estimated ready">{format(new Date(order.estimatedReadyAt), "MMM d, h:mm a")}</DetailLine>}
              {isDineIn && <><DetailLine label="Table">{order.table?.name || order.tableNumber || "Not assigned"}{order.table?.category?.name ? ` · ${order.table.category.name}` : ""}</DetailLine><DetailLine label="Waiter">{order.waiterName || order.waiter?.name || "Not assigned"}</DetailLine></>}
              {isDelivery && <DetailLine label="Rider">{order.rider?.name || (order.riderId ? "Assigned" : "Not assigned")}</DetailLine>}
              <DetailLine label="Source">{order.source.replace(/_/g, " ")}</DetailLine>
              {order.creator && <DetailLine label="Entered by">{order.creator.name || order.creator.role}</DetailLine>}
              {order.updatedAt && <DetailLine label="Last updated">{format(new Date(order.updatedAt), "MMM d, yyyy · h:mm a")}</DetailLine>}
            </CardContent>
          </Card>

          <Card className="rounded-xl shadow-sm">
            <CardHeader className="pb-3"><CardTitle className="text-base">Status history</CardTitle><CardDescription>Recorded order updates, newest first</CardDescription></CardHeader>
            <CardContent className="px-5 pb-5">
              {order.statusHistory.length ? <ol className="space-y-4">{order.statusHistory.map((entry) => <li key={entry.id} className="relative border-l border-border pl-4 last:border-l-transparent"><span className="absolute -left-1 top-1 h-2 w-2 rounded-full bg-primary" /><p className="text-sm font-medium">{entry.fromStatus ? `${entry.fromStatus.replace(/_/g, " ").toUpperCase()} → ` : "Created as "}{entry.toStatus.replace(/_/g, " ").toUpperCase()}</p><p className="mt-1 text-xs text-muted-foreground">{format(new Date(entry.createdAt), "MMM d, yyyy · h:mm a")} · {entry.actorName || "System"}{entry.actorRole ? ` (${entry.actorRole})` : ""}</p><Badge variant="outline" className="mt-1 text-[10px]">{entry.source.replace(/_/g, " ").toUpperCase()}</Badge></li>)}</ol> : <p className="text-sm text-muted-foreground">No status updates were recorded for this order.</p>}
            </CardContent>
          </Card>

          <Card className="rounded-xl shadow-sm">
            <CardHeader className="pb-3"><CardTitle className="text-base">Order reference</CardTitle></CardHeader>
            <CardContent className="space-y-3 px-5 pb-5">
              <DetailLine label="Order ID"><span className="font-mono text-xs">{order.id}</span></DetailLine>
              <DetailLine label="Version">{order.orderVersion}</DetailLine>
              {order.couponCode && <DetailLine label="Coupon">{order.couponCode}</DetailLine>}
              {order.voidReason && <DetailLine label="Void reason">{order.voidReason}</DetailLine>}
            </CardContent>
          </Card>
        </aside>
      </div>

      <style>{`@media print { @page { size: 80mm auto; margin: 0; } body * { visibility: hidden !important; } .print-receipt-container, .print-receipt-container * { visibility: visible !important; } .print-receipt-container { display: block !important; position: absolute !important; left: 0 !important; top: 0 !important; width: 80mm !important; margin: 0 !important; padding: 0 !important; } }`}</style>
      <div className="print-receipt-container hidden print:block w-[80mm] bg-white text-black">
        <ReceiptLayout order={order} settings={receipt.data} restaurant={receipt.restaurant} />
      </div>
    </main>
  );
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, Check, Clock3, MapPin, RefreshCw } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { getCustomerStatusLabel, getCustomerTimeline, isTerminalTrackingStatus } from "@/lib/orders/customer-tracking";
import { formatCurrency } from "@/lib/utils";
import { addRecentOrder } from "@/lib/storefront/recent-orders";
import { getOrderTrackingStatus, type PublicTrackingOrder } from "@/server/actions/tracking";

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en-PK", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Karachi" }).format(new Date(value));
}

function badgeClass(status: PublicTrackingOrder["status"]): string {
  if (status === "delivered") return "border-emerald-200 bg-emerald-50 text-emerald-800";
  if (status === "cancelled" || status === "rejected") return "border-rose-200 bg-rose-50 text-rose-800";
  if (status === "delayed") return "border-amber-200 bg-amber-50 text-amber-800";
  return "border-sky-200 bg-sky-50 text-sky-800";
}

export function TrackingDetail({ initialOrder }: { initialOrder: PublicTrackingOrder }) {
  const [order, setOrder] = useState(initialOrder);
  const [refreshError, setRefreshError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const requestInFlight = useRef(false);

  useEffect(() => {
    addRecentOrder({
      trackingToken: initialOrder.trackingToken,
      orderNumber: initialOrder.orderNumber,
      restaurantName: initialOrder.restaurantName,
      restaurantSlug: initialOrder.restaurantSlug,
      citySlug: initialOrder.citySlug,
      createdAt: initialOrder.createdAt,
    });
  }, [initialOrder]);

  const refresh = useCallback(async () => {
    if (document.visibilityState !== "visible" || isTerminalTrackingStatus(order.status) || requestInFlight.current) return;
    requestInFlight.current = true;
    setRefreshing(true);
    try {
      const result = await getOrderTrackingStatus(order.trackingToken);
      if (result.success) {
        setOrder(result.data);
        setRefreshError(false);
      } else {
        setRefreshError(true);
      }
    } catch {
      setRefreshError(true);
    } finally {
      requestInFlight.current = false;
      setRefreshing(false);
    }
  }, [order.status, order.trackingToken]);

  useEffect(() => {
    if (isTerminalTrackingStatus(order.status)) return;
    const interval = window.setInterval(() => { void refresh(); }, 30_000);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [order.status, refresh]);

  const timeline = getCustomerTimeline(order.orderType, order.status, order.statusHistory);
  const terminalMessage = order.status === "cancelled"
    ? "This order was cancelled. Contact the restaurant if you need help."
    : order.status === "rejected"
      ? "The restaurant could not accept this order. Contact them if you need more information."
      : null;

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 pb-28 sm:px-6 sm:py-10">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div className="flex min-w-0 items-start gap-2">
          <Button asChild variant="ghost" size="icon" aria-label="Back to recent orders" className="mt-0.5 size-9 shrink-0 text-muted-foreground">
            <Link href={`/${order.citySlug}/track`}><ArrowLeft className="size-5" aria-hidden="true" /></Link>
          </Button>
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Order {order.orderNumber}</h1>
            <p className="mt-2 text-sm text-muted-foreground">Placed {formatDate(order.createdAt)}</p>
          </div>
        </div>
        <Badge variant="outline" className={`h-7 w-fit rounded-full px-3 ${badgeClass(order.status)}`}>
          {getCustomerStatusLabel(order.status, order.orderType)}
        </Badge>
      </div>

      {terminalMessage && (
        <Alert className="mt-6 border-rose-200 bg-rose-50 text-rose-950">
          <AlertCircle aria-hidden="true" />
          <AlertTitle>{order.status === "cancelled" ? "Order cancelled" : "Order declined"}</AlertTitle>
          <AlertDescription>{terminalMessage}</AlertDescription>
        </Alert>
      )}
      {order.status === "delayed" && (
        <Alert className="mt-6 border-amber-200 bg-amber-50 text-amber-950">
          <Clock3 aria-hidden="true" />
          <AlertTitle>Your order is taking a little longer</AlertTitle>
          <AlertDescription>The restaurant is still working on it. Your order progress below remains at its latest confirmed step.</AlertDescription>
        </Alert>
      )}
      {refreshError && !timeline.terminal && (
        <Alert className="mt-4 border-amber-200 bg-amber-50 text-amber-950">
          <AlertCircle aria-hidden="true" />
          <AlertTitle>Live status is temporarily unavailable</AlertTitle>
          <AlertDescription>Your last status is still shown below. We will try again while this page is open.</AlertDescription>
        </Alert>
      )}

      <Card className="mt-6 rounded-xl shadow-none">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base"><MapPin className="size-4 text-primary" aria-hidden="true" />Order progress</CardTitle>
        </CardHeader>
        <CardContent>
          <ol className="space-y-0" aria-label="Order status timeline">
            {timeline.steps.map((step, index) => (
              <li key={step.key} className="relative flex min-h-14 gap-3">
                {index < timeline.steps.length - 1 && <span aria-hidden="true" className={`absolute left-[11px] top-6 h-full w-px ${step.complete ? "bg-emerald-400" : "bg-border"}`} />}
                <span className={`relative z-10 mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border ${step.complete ? "border-emerald-600 bg-emerald-600 text-white" : step.current ? "border-primary bg-primary text-white" : "border-border bg-background text-muted-foreground"}`}>
                  {step.complete ? <Check className="size-3.5" aria-hidden="true" /> : <span className={`size-1.5 rounded-full ${step.current ? "bg-white" : "bg-current"}`} />}
                </span>
                <div className="min-w-0 pb-4">
                  <p className={`text-sm ${step.current ? "font-semibold text-foreground" : step.complete ? "text-foreground" : "text-muted-foreground"}`}>{step.label}</p>
                  {step.current && <p className="mt-0.5 text-xs text-muted-foreground">Current update</p>}
                  {step.complete && step.completedAt && <p className="mt-0.5 text-xs text-muted-foreground">{formatDate(step.completedAt)}</p>}
                </div>
              </li>
            ))}
          </ol>
          {order.estimatedReadyAt && !timeline.terminal && (
            <p className="mt-2 flex items-center gap-2 rounded-lg bg-muted/60 px-3 py-2 text-sm text-muted-foreground">
              <Clock3 className="size-4 shrink-0" aria-hidden="true" />Estimated ready time: {formatDate(order.estimatedReadyAt)}
            </p>
          )}
          {!timeline.terminal && (
            <p className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
              <RefreshCw className={`size-3.5 ${refreshing ? "animate-spin" : ""}`} aria-hidden="true" />Status refreshes automatically while this page is open.
            </p>
          )}
        </CardContent>
      </Card>

      <Card className="mt-4 rounded-xl shadow-none">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Order summary</CardTitle>
          <p className="mt-1 text-sm font-semibold">{order.restaurantName}</p>
        </CardHeader>
        <CardContent>
          <ul className="space-y-3">
            {order.items.map((item, index) => (
              <li key={`${item.name}-${index}`} className="flex items-start justify-between gap-4 text-sm">
                <span className="min-w-0"><span className="font-medium">{item.quantity} × {item.name}</span>{item.variantName && <span className="block text-xs text-muted-foreground">{item.variantName}</span>}</span>
                <span className="shrink-0 tabular-nums">{formatCurrency(item.subtotal)}</span>
              </li>
            ))}
          </ul>
          <Separator className="my-4" />
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Subtotal</dt><dd>{formatCurrency(order.subtotal)}</dd></div>
            {order.deliveryFee > 0 && <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Delivery</dt><dd>{formatCurrency(order.deliveryFee)}</dd></div>}
            {order.discountAmount > 0 && <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Discount</dt><dd>−{formatCurrency(order.discountAmount)}</dd></div>}
            <div className="flex justify-between gap-4 border-t pt-3 font-semibold"><dt>Total</dt><dd>{formatCurrency(order.totalAmount)}</dd></div>
          </dl>
        </CardContent>
      </Card>
      <div className="mt-5 text-center">
        <Button asChild variant="link" className="font-semibold text-primary underline-offset-4 hover:text-primary/80 hover:underline"><Link href={`/${order.citySlug}/${order.restaurantSlug}`}>Back to {order.restaurantName}</Link></Button>
      </div>
    </div>
  );
}

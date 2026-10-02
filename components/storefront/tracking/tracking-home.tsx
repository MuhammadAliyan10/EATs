"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRight, Clock3, Search, Trash2 } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { getCustomerStatusLabel, isTerminalTrackingStatus } from "@/lib/orders/customer-tracking";
import { listRecentOrders, parseTrackingRoute, removeRecentOrder, type RecentOrder } from "@/lib/storefront/recent-orders";
import { getRecentOrderTrackingStatuses, type PublicTrackingOrder } from "@/server/actions/tracking";

function formatPlacedAt(value: string): string {
  return new Intl.DateTimeFormat("en-PK", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Karachi",
  }).format(new Date(value));
}

function statusClasses(status?: PublicTrackingOrder["status"]): string {
  if (status === "delivered") return "border-emerald-200 bg-emerald-50 text-emerald-800";
  if (status === "cancelled" || status === "rejected") return "border-rose-200 bg-rose-50 text-rose-800";
  if (status === "delayed") return "border-amber-200 bg-amber-50 text-amber-800";
  return "border-sky-200 bg-sky-50 text-sky-800";
}

export function TrackingHome({ citySlug }: { citySlug: string }) {
  const router = useRouter();
  const [recentOrders, setRecentOrders] = useState<RecentOrder[]>([]);
  const [serverOrders, setServerOrders] = useState<PublicTrackingOrder[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [lookupValue, setLookupValue] = useState("");
  const [lookupError, setLookupError] = useState("");

  const refresh = useCallback(async (tokens: string[]) => {
    if (!tokens.length) {
      setServerOrders([]);
      setLoadError(false);
      setLoaded(true);
      return;
    }
    try {
      const result = await getRecentOrderTrackingStatuses(tokens);
      if (result.success) {
        setServerOrders((current) => [
          ...current.filter((order) => !tokens.includes(order.trackingToken)),
          ...result.data,
        ]);
        setLoadError(false);
      } else {
        setLoadError(true);
      }
    } catch {
      setLoadError(true);
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    let isCurrent = true;
    queueMicrotask(() => {
      if (!isCurrent) return;
      const entries = listRecentOrders();
      setRecentOrders(entries);
      void refresh(entries.map((entry) => entry.trackingToken));
    });
    return () => { isCurrent = false; };
  }, [refresh]);

  const activeEntries = useMemo(() => {
    const serverByToken = new Map(serverOrders.map((order) => [order.trackingToken, order]));
    return [...recentOrders].sort((a, b) => {
      const aOrder = serverByToken.get(a.trackingToken);
      const bOrder = serverByToken.get(b.trackingToken);
      const aActive = !aOrder || !isTerminalTrackingStatus(aOrder.status);
      const bActive = !bOrder || !isTerminalTrackingStatus(bOrder.status);
      return Number(bActive) - Number(aActive) || Date.parse(b.createdAt) - Date.parse(a.createdAt);
    });
  }, [recentOrders, serverOrders]);

  useEffect(() => {
    const hasActiveOrder = recentOrders.some((entry) => {
      const order = serverOrders.find((candidate) => candidate.trackingToken === entry.trackingToken);
      return order !== undefined && !isTerminalTrackingStatus(order.status);
    });
    if (!loaded || !hasActiveOrder) return;
    const refreshVisible = () => {
      if (document.visibilityState === "visible") {
        const liveTokens = recentOrders.flatMap((entry) => {
          const order = serverOrders.find((candidate) => candidate.trackingToken === entry.trackingToken);
          return order && !isTerminalTrackingStatus(order.status) ? [entry.trackingToken] : [];
        });
        if (liveTokens.length) void refresh(liveTokens);
      }
    };
    const interval = window.setInterval(refreshVisible, 30_000);
    document.addEventListener("visibilitychange", refreshVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshVisible);
    };
  }, [loaded, recentOrders, refresh, serverOrders]);

  const openTracking = (token: string, routeCity = citySlug) => router.push(`/${routeCity}/track/${token}`);

  const submitLookup = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const route = parseTrackingRoute(lookupValue);
    if (!route) {
      setLookupError("Enter a tracking link or its secure tracking token. Order numbers alone cannot open tracking.");
      return;
    }
    setLookupError("");
    openTracking(route.trackingToken, route.citySlug ?? citySlug);
  };

  const removeEntry = (token: string) => {
    setRecentOrders(removeRecentOrder(token));
    setServerOrders((current) => current.filter((order) => order.trackingToken !== token));
  };

  const serverByToken = new Map(serverOrders.map((order) => [order.trackingToken, order]));

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col px-4 py-8 pb-28 sm:px-6 sm:py-12">
      <PageHeader 
        heading="Track an order" 
        description="Your recent orders appear here automatically on this device." 
      />

      <section className="mt-2 rounded-xl border bg-card p-4 sm:p-5" aria-labelledby="manual-lookup-heading">
        <h2 id="manual-lookup-heading" className="font-semibold">Have a tracking link?</h2>
        <p className="mt-1 text-sm text-muted-foreground">Paste the full tracking link or its secure token. Order numbers are for reference only.</p>
        <form className="mt-4 flex flex-col gap-2 sm:flex-row" onSubmit={submitLookup}>
          <Input value={lookupValue} onChange={(event) => { setLookupValue(event.target.value); setLookupError(""); }} placeholder="Tracking link or secure token" autoComplete="off" className="h-11 min-w-0 rounded-lg" aria-label="Tracking link or secure token" />
          <Button type="submit" className="h-11 shrink-0 rounded-lg bg-primary text-white hover:bg-primary/90"><Search className="mr-2 size-4" aria-hidden="true" />Find order</Button>
        </form>
        {lookupError && <p className="mt-2 text-sm text-destructive" role="alert">{lookupError}</p>}
        <p className="mt-3 text-xs text-muted-foreground">A tracking link is created after checkout. Order number alone cannot be used to access private order details.</p>
      </section>

      <section className="mt-8" aria-labelledby="recent-orders-heading">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 id="recent-orders-heading" className="text-lg font-semibold">Recent orders</h2>
          {recentOrders.length > 0 && <span className="text-xs text-muted-foreground">Saved on this device</span>}
        </div>

        {!loaded ? (
          <div className="space-y-3" aria-label="Loading recent orders">
            {[0, 1].map((key) => (
              <Card key={key} className="rounded-xl shadow-none border">
                <CardContent className="p-4 sm:p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-2.5">
                      <Skeleton className="h-5 w-3/5 sm:w-48 rounded-md" />
                      <Skeleton className="h-4 w-1/3 sm:w-24 rounded-md" />
                    </div>
                    <Skeleton className="size-9 shrink-0 rounded-md" />
                  </div>
                  <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
                    <Skeleton className="h-6 w-28 rounded-full" />
                    <Skeleton className="h-3 w-24 sm:w-32 rounded-md" />
                  </div>
                  <Skeleton className="mt-4 h-4 w-28 rounded-md" />
                </CardContent>
              </Card>
            ))}
          </div>
        ) : recentOrders.length === 0 ? (
          <Card className="rounded-xl border-dashed shadow-none">
            <CardContent className="flex flex-col items-center px-5 py-8 text-center">
              <Clock3 className="mb-3 size-8 text-muted-foreground" aria-hidden="true" />
              <p className="font-medium">No recent orders on this device</p>
              <p className="mt-1 text-sm text-muted-foreground">Paste a tracking link or secure token below to continue.</p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {activeEntries.map((entry) => {
              const order = serverByToken.get(entry.trackingToken);
              return (
                <Card key={entry.trackingToken} className="rounded-xl shadow-none">
                  <CardContent className="p-4 sm:p-5">
                    <div className="flex items-start justify-between gap-3">
                      <button type="button" onClick={() => openTracking(entry.trackingToken, entry.citySlug)} className="min-w-0 flex-1 text-left">
                        <span className="block truncate font-semibold">{order?.restaurantName ?? entry.restaurantName}</span>
                        <span className="mt-1 block text-sm text-muted-foreground">Order <span className="font-medium text-foreground">{entry.orderNumber}</span></span>
                      </button>
                      <Button type="button" variant="ghost" size="icon" className="size-9 shrink-0 text-muted-foreground" onClick={() => removeEntry(entry.trackingToken)} aria-label={`Remove order ${entry.orderNumber} from recent orders`}>
                        <Trash2 className="size-4" aria-hidden="true" />
                      </Button>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      {order ? (
                        <Badge variant="outline" className={`h-6 rounded-full px-2.5 ${statusClasses(order.status)}`}>
                          {getCustomerStatusLabel(order.status, order.orderType)}
                        </Badge>
                      ) : loadError ? (
                        <Badge variant="outline" className="h-6 rounded-full border-amber-200 bg-amber-50 text-amber-800">Status unavailable</Badge>
                      ) : loaded ? (
                        <Badge variant="outline" className="h-6 rounded-full border-muted text-muted-foreground">Order not found</Badge>
                      ) : (
                        <Skeleton className="h-6 w-28 rounded-full" />
                      )}
                      <span className="text-xs text-muted-foreground">{formatPlacedAt(entry.createdAt)}</span>
                    </div>
                    <Button type="button" variant="link" className="mt-2 h-auto p-0 text-sm" onClick={() => openTracking(entry.trackingToken, entry.citySlug)}>
                      View order details <ArrowRight className="ml-1 size-4" aria-hidden="true" />
                    </Button>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {loadError && recentOrders.length > 0 && (
        <Alert className="mt-4 border-amber-200 bg-amber-50 text-amber-950">
          <AlertCircle aria-hidden="true" />
          <AlertTitle>Couldn&apos;t refresh order status</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span>Check your connection and try again. You can still remove an old shortcut from this device.</span>
            <Button type="button" variant="outline" size="sm" className="h-8 rounded-lg bg-white" onClick={() => void refresh(recentOrders.map((entry) => entry.trackingToken))}>Try again</Button>
          </AlertDescription>
        </Alert>
      )}

      <div className="mt-6 flex justify-center">
        <Button asChild className="h-11 rounded-full bg-primary px-6 text-white shadow-sm hover:bg-primary/90"><Link href={`/${citySlug}/restaurants`}>Back to restaurants <ArrowRight className="ml-2 size-4" aria-hidden="true" /></Link></Button>
      </div>
    </div>
  );
}

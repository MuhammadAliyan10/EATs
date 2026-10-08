"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import { ArrowLeft, CheckCircle2, ChevronRight, Copy, LoaderCircle, MapPin, Phone, Store } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { useCartStore, type CartItem } from "@/lib/store/cart-store";
import { ItemCustomizationDrawer, type CustomizationProduct } from "@/components/storefront/menu/ItemCustomizationDrawer";
import { checkoutSchema, type CheckoutFormInput, type CheckoutValues } from "@/lib/validations/checkout";
import { submitOrder } from "@/server/actions/checkout";
import { areLegalDocumentsEffective } from "@/lib/legal/documents";
import { getCustomerCheckoutDefaults } from "@/server/actions/customer-discovery";
import { getPublicCheckoutContext, getPublicDeliveryQuote, type PublicCheckoutContext } from "@/server/actions/public-checkout";
import { addRecentOrder } from "@/lib/storefront/recent-orders";
import { getAnalyticsContext, trackAnalyticsEvent } from "@/lib/analytics/client";

import "leaflet/dist/leaflet.css";

const LocationPicker = dynamic(
  () => import("@/components/checkout/LocationPicker").then((module) => module.LocationPicker),
  { ssr: false, loading: () => <div className="h-52 animate-pulse rounded-lg bg-muted sm:h-60" aria-label="Loading delivery map" /> },
);

const subscribeToHydration = (onChange: () => void) => useCartStore.persist.onFinishHydration(onChange);
const getHydrationSnapshot = () => useCartStore.persist.hasHydrated();
const getServerHydrationSnapshot = () => false;

type DeliveryQuoteState =
  | { status: "idle" }
  | { status: "loading"; key: string }
  | { status: "ready"; key: string; distanceKm: number; deliveryFee: number }
  | { status: "error"; key: string; message: string };

interface CheckoutSuccess {
  orderNumber: string;
  trackingToken: string;
  restaurantName: string;
  restaurantSlug: string;
  citySlug: string;
  createdAt: string;
  totalAmount: number;
  orderType: CheckoutValues["orderType"];
  paymentMethod: "COD" | "Cash" | "Card" | "JazzCash" | "EasyPaisa" | "Bank";
}

function formatMoney(value: number): string {
  return `Rs. ${value.toLocaleString("en-PK")}`;
}

function getPaymentChoices(context: PublicCheckoutContext, orderType: CheckoutValues["orderType"]) {
  const options = context.paymentOptions;
  return [
    ...(options.cashOnDelivery ? [{ value: "COD" as const, label: orderType === "delivery" ? "Cash on delivery" : "Cash", detail: orderType === "delivery" ? "Pay the rider when your order arrives." : "Pay when your order is served or collected." }] : []),
    ...(options.jazzCash.enabled ? [{ value: "JazzCash" as const, label: "JazzCash", detail: "Transfer to the restaurant's JazzCash account.", account: options.jazzCash }] : []),
    ...(options.easyPaisa.enabled ? [{ value: "EasyPaisa" as const, label: "EasyPaisa", detail: "Transfer to the restaurant's Easypaisa account.", account: options.easyPaisa }] : []),
    ...(options.bankTransfer.enabled ? [{ value: "Bank" as const, label: "Bank transfer", detail: "Transfer to the restaurant's bank account.", account: options.bankTransfer }] : []),
  ];
}

function isPaymentMethod(value: string): value is CheckoutValues["paymentMethod"] {
  return value === "COD" || value === "JazzCash" || value === "EasyPaisa" || value === "Bank";
}

function getCheckoutAttemptKey(citySlug: string, restaurantId: string): string {
  const storageKey = `eats_checkout_attempt:${citySlug}:${restaurantId}`;
  try {
    const existing = window.sessionStorage.getItem(storageKey);
    if (existing && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(existing)) return existing;
    const created = crypto.randomUUID();
    window.sessionStorage.setItem(storageKey, created);
    return created;
  } catch {
    return crypto.randomUUID();
  }
}

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? <p id={id} role="alert" className="text-sm text-destructive">{message}</p> : null;
}

function CheckoutSkeleton() {
  return <main className="mx-auto w-full max-w-2xl animate-pulse space-y-7 px-4 py-5 sm:px-6">
    <div className="h-8 w-40 rounded bg-muted" />
    <div className="space-y-3"><div className="h-5 w-36 rounded bg-muted" /><div className="h-20 rounded-lg bg-muted" /><div className="h-20 rounded-lg bg-muted" /></div>
    <div className="h-28 rounded-lg bg-muted" />
    <div className="h-24 rounded-lg bg-muted" />
    <div className="h-40 rounded-lg bg-muted" />
  </main>;
}

export function CheckoutClient({ citySlug, qrToken }: { citySlug: string; qrToken?: string }) {
  const [editingCartItem, setEditingCartItem] = useState<CartItem | null>(null);
  const router = useRouter();
  const hydrated = useSyncExternalStore(subscribeToHydration, getHydrationSnapshot, getServerHydrationSnapshot);
  const items = useCartStore((state) => state.items);
  const restaurant = useCartStore((state) => state.restaurant);
  const updateQuantity = useCartStore((state) => state.updateQuantity);
  const removeItem = useCartStore((state) => state.removeItem);
  const clearCart = useCartStore((state) => state.clearCart);
  const [context, setContext] = useState<PublicCheckoutContext | null>(null);
  const [contextErrorState, setContextErrorState] = useState<{ key: string; message: string } | null>(null);
  const [loadedContextKey, setLoadedContextKey] = useState<string | null>(null);
  const [quote, setQuote] = useState<DeliveryQuoteState>({ status: "idle" });
  const [success, setSuccess] = useState<CheckoutSuccess | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [legalAccepted, setLegalAccepted] = useState(false);
  const checkoutTermsAreEffective = areLegalDocumentsEffective(["consumer-terms", "refunds", "privacy"]);
  const [isEditingOrder, setIsEditingOrder] = useState(false);
  const firstErrorRef = useRef<HTMLDivElement>(null);
  const customerDefaultsLoadedFor = useRef<string | null>(null);
  const activeCheckoutRestaurantKey = useRef<string | null>(null);

  const cartMatchesTenant = Boolean(restaurant && items.length > 0 && restaurant.citySlug === citySlug
    && items.every((item) => item.restaurantId === restaurant.restaurantId
      && item.citySlug === restaurant.citySlug && item.restaurantSlug === restaurant.restaurantSlug));
  const cartError = !items.length
    ? "Your bucket is empty. Add items from one restaurant before checkout."
    : !restaurant || !cartMatchesTenant
      ? "This bucket contains mismatched restaurant details. Return to the menu and rebuild your order."
      : null;
  const routeKey = restaurant ? `${restaurant.citySlug}/${restaurant.restaurantSlug}:${qrToken ?? "no-table"}` : null;
  const contextError = routeKey && contextErrorState?.key === routeKey ? contextErrorState.message : null;
  const contextLoading = Boolean(!cartError && routeKey && loadedContextKey !== routeKey && contextError === null);
  const cartSubtotal = items.reduce((sum, item) => sum + item.subtotal, 0);
  const itemCount = items.reduce((sum, item) => sum + item.quantity + (item.drinkAddons ?? []).reduce((drinkSum, drink) => drinkSum + drink.quantity, 0), 0);
  const editingProduct: CustomizationProduct | null = editingCartItem && !editingCartItem.dealId ? {
    id: editingCartItem.menuItemId, name: editingCartItem.name, description: "", price: editingCartItem.unitPrice,
    imageUrl: editingCartItem.imageUrl ?? "", restaurantName: editingCartItem.restaurantName, restaurantId: editingCartItem.restaurantId,
    restaurantSlug: editingCartItem.restaurantSlug, citySlug: editingCartItem.citySlug,
  } : null;

  const form = useForm<CheckoutFormInput, unknown, CheckoutValues>({
    resolver: zodResolver(checkoutSchema),
    mode: "onTouched",
    defaultValues: {
      orderType: "delivery",
      customerName: "",
      customerPhone: "",
      deliveryAddress: "",
      deliveryNotes: "",
      marketingOptIn: false,
      paymentMethod: "COD",
      couponCode: "",
    },
  });
  const orderType = useWatch({ control: form.control, name: "orderType" });
  const paymentMethod = useWatch({ control: form.control, name: "paymentMethod" });
  const couponCode = useWatch({ control: form.control, name: "couponCode" });
  const deliveryNotes = useWatch({ control: form.control, name: "deliveryNotes" });
  const latitude = useWatch({ control: form.control, name: "latitude" });
  const longitude = useWatch({ control: form.control, name: "longitude" });
  const deliveryEnabled = orderType === "delivery";
  const paymentChoices = context ? getPaymentChoices(context, orderType) : [];
  const quoteKey = context && deliveryEnabled && latitude !== undefined && longitude !== undefined && restaurant
    ? `${restaurant.citySlug}/${restaurant.restaurantSlug}:${latitude.toFixed(7)},${longitude.toFixed(7)}`
    : null;
  const currentQuote = quote.status !== "idle" && "key" in quote && quote.key === quoteKey
    ? quote
    : { status: "idle" as const };

  useEffect(() => {
    activeCheckoutRestaurantKey.current = restaurant ? `${restaurant.citySlug}/${restaurant.restaurantId}` : null;
  }, [restaurant]);

  useEffect(() => {
    if (!hydrated || !restaurant || !items.length || !cartMatchesTenant) return;
    const key = `${restaurant.citySlug}/${restaurant.restaurantId}`;
    if (customerDefaultsLoadedFor.current === key) return;
    customerDefaultsLoadedFor.current = key;
    void getCustomerCheckoutDefaults(restaurant.citySlug).then((result) => {
      if (activeCheckoutRestaurantKey.current !== key || !result.success || !result.data) return;
      const defaults = result.data;
      const fillIfUntouched = (
        name: "customerName" | "customerPhone" | "deliveryAddress" | "deliveryNotes",
        value: string,
      ) => {
        const currentValue = form.getValues(name);
        if (value && !form.getFieldState(name).isDirty && typeof currentValue === "string" && !currentValue.trim()) {
          form.setValue(name, value, { shouldDirty: false, shouldValidate: true });
        }
      };
      fillIfUntouched("customerName", defaults.customerName);
      fillIfUntouched("customerPhone", defaults.customerPhone);
      fillIfUntouched("deliveryAddress", defaults.deliveryAddress);
      fillIfUntouched("deliveryNotes", defaults.deliveryNotes);
      if (defaults.latitude !== null && defaults.longitude !== null
        && !form.getFieldState("latitude").isDirty && !form.getFieldState("longitude").isDirty
        && form.getValues("latitude") === undefined && form.getValues("longitude") === undefined) {
        form.setValue("latitude", defaults.latitude, { shouldDirty: false, shouldValidate: true });
        form.setValue("longitude", defaults.longitude, { shouldDirty: false, shouldValidate: true });
      }
    }).catch(() => {
      // Saved checkout details are an optional convenience; checkout remains usable if loading fails.
    });
  }, [hydrated, restaurant, items.length, cartMatchesTenant, form]);

  useEffect(() => {
    if (!hydrated) return;
    if (!restaurant || !items.length || !cartMatchesTenant) return;
    let current = true;
    void getPublicCheckoutContext({ route: { citySlug: restaurant.citySlug, restaurantSlug: restaurant.restaurantSlug }, qrToken })
      .then((result) => {
        if (!current) return;
        if (!result.success) {
          setContextErrorState({ key: routeKey ?? "", message: result.error });
          setLoadedContextKey(routeKey);
          return;
        }
        if (!result.context.verifiedTable && !result.context.capabilities.delivery && !result.context.capabilities.pickup) {
          setContextErrorState({ key: routeKey ?? "", message: "This restaurant has no pickup or delivery checkout. Please visit its location to order." });
          setLoadedContextKey(routeKey);
          return;
        }
        setContext(result.context);
        setLoadedContextKey(routeKey);
        const available: CheckoutValues["paymentMethod"][] = [
          ...(result.context.paymentOptions.cashOnDelivery ? ["COD" as const] : []),
          ...(result.context.paymentOptions.jazzCash.enabled ? ["JazzCash" as const] : []),
          ...(result.context.paymentOptions.easyPaisa.enabled ? ["EasyPaisa" as const] : []),
          ...(result.context.paymentOptions.bankTransfer.enabled ? ["Bank" as const] : []),
        ];
        const currentPayment = form.getValues("paymentMethod");
        if (!available.includes(currentPayment)) form.setValue("paymentMethod", available[0] ?? "COD");
        const nextOrderType: CheckoutValues["orderType"] = result.context.verifiedTable
          ? "dine_in"
          : result.context.capabilities.delivery ? "delivery" : "pickup";
        form.setValue("orderType", nextOrderType, { shouldValidate: true });
      })
      .catch(() => {
        if (current) {
          setContextErrorState({ key: routeKey ?? "", message: "We couldn't load this restaurant's checkout details. Check your connection and try again." });
          setLoadedContextKey(routeKey);
        }
      })
      ;
    return () => { current = false; };
  }, [hydrated, restaurant, items.length, cartMatchesTenant, qrToken, routeKey, form]);

  const chooseLocation = useCallback((nextLatitude: number, nextLongitude: number) => {
    form.setValue("latitude", nextLatitude, { shouldDirty: true, shouldValidate: true });
    form.setValue("longitude", nextLongitude, { shouldDirty: true, shouldValidate: true });
  }, [form]);

  useEffect(() => {
    if (!context || !deliveryEnabled || latitude === undefined || longitude === undefined || !restaurant) {
      return;
    }
    const key = `${restaurant.citySlug}/${restaurant.restaurantSlug}:${latitude.toFixed(7)},${longitude.toFixed(7)}`;
    let current = true;
    const timer = window.setTimeout(() => {
      setQuote({ status: "loading", key });
      void getPublicDeliveryQuote({
        route: { citySlug: restaurant.citySlug, restaurantSlug: restaurant.restaurantSlug },
        latitude,
        longitude,
      }).then((result) => {
        if (!current) return;
        setQuote(result.success ? { status: "ready", key, distanceKm: result.distanceKm, deliveryFee: result.deliveryFee } : { status: "error", key, message: result.error });
      }).catch(() => {
        if (current) setQuote({ status: "error", key, message: "Delivery coverage couldn't be checked. Try again." });
      });
    }, 250);
    return () => { current = false; window.clearTimeout(timer); };
  }, [context, deliveryEnabled, latitude, longitude, restaurant]);

  useEffect(() => {
    if (context?.verifiedTable) form.setValue("orderType", "dine_in", { shouldValidate: true });
  }, [context?.verifiedTable, form]);

  useEffect(() => {
    if (!submitError) return;
    firstErrorRef.current?.focus({ preventScroll: true });
    firstErrorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [submitError]);

  const setFulfillment = (value: string) => {
    if (context?.verifiedTable) return;
    if (value !== "delivery" && value !== "pickup") return;
    form.setValue("orderType", value, { shouldDirty: true, shouldValidate: true });
    if (value === "pickup") {
      setQuote({ status: "idle" });
      form.clearErrors(["deliveryAddress", "latitude", "longitude"]);
    }
  };

  const onInvalid = () => {
    window.requestAnimationFrame(() => {
      const firstInvalid = document.querySelector<HTMLElement>("[aria-invalid='true']");
      firstInvalid?.focus({ preventScroll: true });
      firstInvalid?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  };

  const onSubmit = async (values: CheckoutValues) => {
    setSubmitError(null);
    if (checkoutTermsAreEffective && !legalAccepted) {
      setSubmitError("Please accept the current order terms before placing your order.");
      return;
    }
    if (!context || !restaurant || !cartMatchesTenant) {
      setSubmitError("Your order needs attention. Return to the menu and check the items in your bucket.");
      return;
    }
    if (context.verifiedTable && values.orderType !== "dine_in") {
      setSubmitError("This order is locked to the verified dine-in table.");
      return;
    }
    if (values.orderType === "delivery" && latitude !== undefined && currentQuote.status !== "ready") {
      setSubmitError(currentQuote.status === "error" ? currentQuote.message : "Wait for the delivery fee to be checked.");
      return;
    }
    if (!paymentChoices.some((choice) => choice.value === values.paymentMethod)) {
      setSubmitError("Choose a payment method currently enabled by this restaurant.");
      return;
    }
    if (items.some((item) => item.dealId && (!item.dealSelections?.length || item.dealSelections.some((selection) => !selection.slotId)))) {
      setSubmitError("One of the selected deal choices is out of date. Remove it from your bucket and add the deal again.");
      return;
    }
    const idempotencyKey = getCheckoutAttemptKey(restaurant.citySlug, restaurant.restaurantId);
    trackAnalyticsEvent({ type: "checkout_started", citySlug: restaurant.citySlug, restaurantId: restaurant.restaurantId, orderType: values.orderType });
    try {
      const response = await submitOrder({
        route: { citySlug: restaurant.citySlug, restaurantSlug: restaurant.restaurantSlug },
        customer: values,
        items: items.map((item) => item.dealId
          ? { kind: "deal" as const, dealId: item.dealId, quantity: item.quantity, selections: (item.dealSelections ?? []).map((selection, slotIndex) => ({ ...selection, slotId: selection.slotId ?? "", slotIndex })) }
          : {
              kind: "menu_item" as const,
              menuItemId: item.menuItemId,
              quantity: item.quantity,
              ...(item.variantId ? { variantId: item.variantId } : {}),
              addOnIds: item.addOns?.map((addOn) => addOn.id) ?? [],
              drinkAddons: (item.drinkAddons ?? []).map((drink) => ({ menuItemId: drink.menuItemId, ...(drink.variantId ? { variantId: drink.variantId } : {}), quantity: drink.quantity })),
              ...(item.specialInstructions ? { specialInstructions: item.specialInstructions } : {}),
            }),
        expectedUnitPrices: items.map((item) => Math.round(item.unitPrice)),
        idempotencyKey,
        legalAccepted,
        ...(getAnalyticsContext() ? { analytics: getAnalyticsContext()! } : {}),
        ...(qrToken ? { qrToken } : {}),
      });
      if (!response.success) {
        setSubmitError(response.error);
        if (response.code === "OUTSIDE_DELIVERY_RADIUS" && quoteKey) setQuote({ status: "error", key: quoteKey, message: response.error });
        return;
      }
      const completed: CheckoutSuccess = response;
      addRecentOrder({
        trackingToken: completed.trackingToken,
        orderNumber: completed.orderNumber,
        restaurantName: completed.restaurantName,
        restaurantSlug: completed.restaurantSlug,
        citySlug: completed.citySlug,
        createdAt: completed.createdAt,
      });
      clearCart();
      try { window.sessionStorage.removeItem(`eats_checkout_attempt:${restaurant.citySlug}:${restaurant.restaurantId}`); } catch { /* session storage may be unavailable */ }
      setSuccess(completed);
      toast.success("Your order was placed.");
    } catch {
      setSubmitError("We couldn't confirm your order. Your details and bucket are still here; retry safely when your connection is back.");
    }
  };

  if (!hydrated) return <CheckoutSkeleton />;
  if (contextLoading && !cartError) return <CheckoutSkeleton />;

  if (success) return <main className="mx-auto flex min-h-[70dvh] w-full max-w-lg flex-col items-center justify-center px-5 py-12 text-center">
    <span className="flex size-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-700"><CheckCircle2 className="size-9" aria-hidden="true" /></span>
    <h1 className="mt-5 text-2xl font-bold">Order placed</h1>
    <p className="mt-1 text-sm text-muted-foreground">{success.restaurantName} · {success.orderType.replace("_", " ")}</p>
      <div className="mt-5 w-full rounded-xl border p-4 text-left">
      <div className="flex items-center justify-between gap-4 text-sm"><span className="text-muted-foreground">Order number</span><Button type="button" variant="ghost" className="h-8 gap-1 px-2 font-semibold" aria-label={`Copy order number ${success.orderNumber}`} onClick={() => { if (!navigator.clipboard) { toast.error("Copy is not available in this browser."); return; } void navigator.clipboard.writeText(success.orderNumber).then(() => toast.success("Order number copied.")).catch(() => toast.error("Could not copy the order number.")); }}>{success.orderNumber}<Copy className="size-4" aria-hidden="true" /></Button></div>
      <div className="mt-2 flex justify-between gap-4 text-sm"><span className="text-muted-foreground">Total</span><span className="font-semibold">{formatMoney(success.totalAmount)}</span></div>
      <div className="mt-2 flex justify-between gap-4 text-sm"><span className="text-muted-foreground">Payment</span><span className="font-semibold">{success.paymentMethod}</span></div>
    </div>
    <Button asChild className="mt-5 h-11 w-full text-white hover:text-white"><Link href={`/${success.citySlug}/track/${success.trackingToken}`}>Track your order</Link></Button>
    <Button asChild variant="ghost" className="mt-2"><Link href={`/${success.citySlug}`}>Continue browsing</Link></Button>
  </main>;

  if (cartError || contextError || !context || !restaurant || !cartMatchesTenant) return <main className="mx-auto w-full max-w-xl px-4 py-8 sm:px-6">
    <Button asChild variant="ghost" className="-ml-3 mb-6"><Link href={`/${citySlug}/menu`}><ArrowLeft className="mr-2 size-4" />Back to menu</Link></Button>
    <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950" role="alert">
      <h1 className="font-semibold">Checkout needs attention</h1><p className="mt-1">{cartError ?? contextError ?? "Your cart is missing its restaurant details."}</p>
    </div>
    <Button asChild className="mt-4"><Link href={`/${citySlug}/menu`}>Return to menu</Link></Button>
  </main>;

  // A map pin is optional for delivery. Customers can still provide an address
  // and the restaurant can confirm coverage using its base delivery charge.
  const canDeliver = context.capabilities.delivery;
  const fulfillmentOptions = context.verifiedTable
    ? [{ value: "dine_in", label: `Dine-in · ${context.verifiedTable.name}` }]
    : [
        ...(canDeliver ? [{ value: "delivery", label: "Delivery" }] : []),
        ...(context.capabilities.pickup ? [{ value: "pickup", label: "Pickup" }] : []),
      ];
  const mapCenter = context.latitude !== null && context.longitude !== null
    ? { latitude: context.latitude, longitude: context.longitude }
    : null;
  const selectedLocation = latitude !== undefined && longitude !== undefined ? { latitude, longitude } : null;
  const hasDeliveryPin = latitude !== undefined && longitude !== undefined;
  const displayedDeliveryFee = currentQuote.status === "ready" ? currentQuote.deliveryFee : context.baseDeliveryFee;
  const estimatedBeforeDiscount = cartSubtotal + (deliveryEnabled ? displayedDeliveryFee : 0);

  return <><main className="mx-auto w-full max-w-2xl px-4 pb-[calc(7.25rem+env(safe-area-inset-bottom))] sm:px-6 sm:pb-10">
    <header className="sticky top-0 z-20 -mx-4 flex h-14 items-center gap-3 border-b bg-background/95 px-4 backdrop-blur sm:-mx-6 sm:px-6">
      <Button type="button" variant="ghost" size="icon" aria-label="Back to order" onClick={() => router.back()} className="size-10"><ArrowLeft className="size-5" /></Button>
      <h1 className="text-lg font-semibold">Checkout</h1>
      <span className="ml-auto text-xs text-muted-foreground">{itemCount} {itemCount === 1 ? "item" : "items"}</span>
    </header>

    <form noValidate onSubmit={form.handleSubmit(onSubmit, onInvalid)} className="space-y-7 pt-5">
      <section aria-labelledby="your-order-heading" className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col">
            <h2 id="your-order-heading" className="text-base font-semibold">{context.restaurantName}</h2>
            <p className="text-xs text-muted-foreground">
              Order summary
              {orderType === "dine_in" && context.verifiedTable ? ` · Table ${context.verifiedTable.name}` : null}
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" className="h-9 shrink-0 shadow-sm" aria-expanded={isEditingOrder} onClick={() => setIsEditingOrder((editing) => !editing)}>
            {isEditingOrder ? "Done editing" : "Edit order"}
          </Button>
        </div>
        <div className="overflow-hidden rounded-xl border border-dashed bg-card">
          <div className="grid grid-cols-[3.25rem_minmax(0,1fr)_auto] gap-2 border-b px-4 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            <span>Qty</span><span>Name</span><span className="text-right">Price</span>
          </div>
          <ul className="divide-y divide-dashed px-4">
            {items.map((item) => <li key={item.cartItemId} className="grid grid-cols-[3.25rem_minmax(0,1fr)_auto] gap-2 py-3">
              <span className="text-sm tabular-nums">{item.quantity}×</span>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium" title={item.name}>{item.name}</p>
                {isEditingOrder ? <>
                  {item.variantName ? <p className="text-xs text-muted-foreground">{item.variantName}</p> : null}
                  {item.addOns?.length ? <p className="text-xs text-muted-foreground">Add-ons: {item.addOns.map((addOn) => addOn.name).join(", ")}</p> : null}
                  {item.drinkAddons?.map((drink) => <p key={`${item.cartItemId}-${drink.menuItemId}-${drink.variantId ?? "base"}`} className="text-xs text-muted-foreground">Drink: {drink.name}{drink.variantName ? ` · ${drink.variantName}` : ""} × {drink.quantity} · Rs. {(drink.unitPrice * drink.quantity).toLocaleString()}</p>)}
                  {item.dealSelections?.map((selection, index) => <p key={`${item.cartItemId}-deal-${index}`} className="text-xs text-muted-foreground">{selection.name}</p>)}
                  {item.specialInstructions ? <p className="text-xs text-muted-foreground">Item note: {item.specialInstructions}</p> : null}
                  <div className="mt-2 flex items-center gap-2" aria-label={`Quantity for ${item.name}`}>
                    <Button type="button" variant="outline" size="icon" className="size-8" aria-label={`Remove one ${item.name}`} onClick={() => updateQuantity(item.cartItemId, item.quantity - 1)}><span aria-hidden="true">−</span></Button>
                    <span className="min-w-5 text-center text-sm tabular-nums">{item.quantity}</span>
                    <Button type="button" variant="outline" size="icon" className="size-8" aria-label={`Add one ${item.name}`} onClick={() => updateQuantity(item.cartItemId, item.quantity + 1)}><span aria-hidden="true">+</span></Button>
                    {!item.dealId ? <Button type="button" variant="ghost" size="sm" className="h-8 px-2 text-xs" onClick={() => setEditingCartItem(item)}>Edit</Button> : null}
                    <Button type="button" variant="ghost" size="sm" className="ml-auto h-8 text-xs text-destructive" onClick={() => removeItem(item.cartItemId)}>Remove</Button>
                  </div>
                </> : null}
              </div>
              <span className="text-right text-sm font-semibold tabular-nums">{formatMoney(item.subtotal)}</span>
            </li>)}
          </ul>
          <div className="space-y-2 border-t border-dashed px-4 py-3 text-sm">
            <div className="flex justify-between gap-3"><span className="text-muted-foreground">Subtotal</span><span>{formatMoney(cartSubtotal)}</span></div>
            {deliveryEnabled ? <div className="flex justify-between gap-3"><span className="text-muted-foreground">Delivery charges</span><span>{currentQuote.status === "ready" ? formatMoney(currentQuote.deliveryFee) : currentQuote.status === "loading" ? "Checking…" : formatMoney(context.baseDeliveryFee)}</span></div> : null}
            <div className="flex justify-between gap-3 border-t border-dashed pt-2 font-bold"><span>{couponCode ? "Estimated total" : "Total"}</span><span>{formatMoney(estimatedBeforeDiscount)}</span></div>
            {deliveryEnabled && !hasDeliveryPin ? <p className="text-xs text-muted-foreground">No pin selected. The base delivery charge is shown; the restaurant will confirm your delivery area.</p> : null}
            {couponCode ? <p className="text-xs text-muted-foreground">Coupon validation and any discount are confirmed when you place the order.</p> : null}
          </div>
        </div>
        <p className="text-xs text-muted-foreground">Final prices and availability are checked by the restaurant when you place the order.</p>
      </section>
      <Separator />
      <section aria-labelledby="fulfillment-heading" className="space-y-3">
        <div><h2 id="fulfillment-heading" className="text-base font-semibold">How would you like your order?</h2><p className="text-sm text-muted-foreground">Only options enabled by this restaurant are shown.</p></div>
        {fulfillmentOptions.length > 1 ? <RadioGroup value={orderType} onValueChange={setFulfillment} aria-label="Fulfillment type" className="flex flex-wrap gap-2">
          {fulfillmentOptions.map((option) => <Label key={option.value} htmlFor={`fulfillment-${option.value}`} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm ${orderType === option.value ? "border-primary bg-primary/5" : "border-border"}`}>
            <RadioGroupItem id={`fulfillment-${option.value}`} value={option.value} className="[&_[data-slot=radio-group-indicator]>span]:bg-white" />{option.label}
          </Label>)}
        </RadioGroup> : fulfillmentOptions.length === 1 ? <div className="flex min-h-11 items-center gap-2 rounded-lg border border-primary bg-primary/5 px-3 text-sm font-medium"><Store className="size-4 text-primary" aria-hidden="true" />{fulfillmentOptions[0].label}</div> : <p role="alert" className="text-sm text-destructive">This restaurant has no available pickup or delivery option.</p>}
        {context.verifiedTable ? <p className="text-sm text-muted-foreground">Table details were verified from this restaurant’s QR code.</p> : null}
        {!context.isOpen ? <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950" role="alert">This restaurant is closed or paused. You can review your order, but it cannot be placed right now.</p> : null}
        {orderType === "pickup" ? <div className="space-y-1 rounded-lg bg-muted/50 p-3 text-sm"><p className="font-medium">Collect from {context.restaurantName}</p><p className="text-muted-foreground">{context.location || "Ask the restaurant for its pickup address."}</p>{context.phoneNumber ? <a href={`tel:${context.phoneNumber}`} className="inline-flex items-center gap-1.5 text-primary underline underline-offset-2"><Phone className="size-3.5" aria-hidden="true" />{context.phoneNumber}</a> : null}{mapCenter ? <a href={`https://www.google.com/maps/search/?api=1&query=${mapCenter.latitude},${mapCenter.longitude}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 text-primary underline underline-offset-2"><MapPin className="size-3.5" aria-hidden="true" />Open pickup location in Maps</a> : null}</div> : null}
      </section>

      <Separator />
      <section aria-labelledby="customer-details-heading" className="space-y-3">
        <div><h2 id="customer-details-heading" className="text-base font-semibold">Your details</h2><p className="text-sm text-muted-foreground">The restaurant uses these to confirm and fulfil your order.</p></div>
        <div className="space-y-1.5"><Label htmlFor="checkout-name">Name</Label><Input id="checkout-name" autoComplete="name" maxLength={50} aria-invalid={Boolean(form.formState.errors.customerName)} aria-describedby={form.formState.errors.customerName ? "checkout-name-error" : undefined} {...form.register("customerName")} /><FieldError id="checkout-name-error" message={form.formState.errors.customerName?.message} /></div>
        <div className="space-y-1.5"><Label htmlFor="checkout-phone">Mobile number</Label><Input id="checkout-phone" type="tel" inputMode="numeric" autoComplete="tel-national" placeholder="03026767428" maxLength={11} aria-invalid={Boolean(form.formState.errors.customerPhone)} aria-describedby={form.formState.errors.customerPhone ? "checkout-phone-error" : "checkout-phone-hint"} {...form.register("customerPhone")} /><p id="checkout-phone-hint" className="text-xs text-muted-foreground">Enter your 11-digit Pakistani mobile number starting with 03.</p><FieldError id="checkout-phone-error" message={form.formState.errors.customerPhone?.message} /></div>
      </section>

      {deliveryEnabled ? <>
        <Separator />
        <section aria-labelledby="delivery-details-heading" className="space-y-4">
          <div><h2 id="delivery-details-heading" className="text-base font-semibold">Delivery details</h2><p className="text-sm text-muted-foreground">Enter your address. A map pin is optional and gives a more accurate delivery fee.</p></div>
          <div className="space-y-1.5"><Label htmlFor="checkout-address">Delivery address</Label><Textarea id="checkout-address" autoComplete="street-address" placeholder="House number, street, area or mohalla" className="min-h-20 resize-y" maxLength={500} aria-invalid={Boolean(form.formState.errors.deliveryAddress)} aria-describedby={form.formState.errors.deliveryAddress ? "checkout-address-error" : undefined} {...form.register("deliveryAddress")} /><FieldError id="checkout-address-error" message={form.formState.errors.deliveryAddress?.message} /></div>
          {mapCenter ? <>
            <LocationPicker mapCenter={mapCenter} selectedLocation={selectedLocation} onLocationSelect={chooseLocation} />
            <FieldError id="checkout-location-error" message={form.formState.errors.latitude?.message} />
            {currentQuote.status === "loading" ? <p role="status" className="text-sm text-muted-foreground">Checking delivery area and fee…</p> : null}
            {currentQuote.status === "ready" ? <p role="status" className="text-sm text-emerald-700">Within delivery area · about {currentQuote.distanceKm.toFixed(1)} km · {formatMoney(currentQuote.deliveryFee)} delivery</p> : null}
            {currentQuote.status === "error" ? <p role="alert" className="text-sm text-destructive">{currentQuote.message}</p> : null}
            {!hasDeliveryPin ? <p className="text-xs text-muted-foreground">Adding a pin is optional. Without it, the restaurant will confirm the delivery area and the base charge applies.</p> : null}
          </> : <p className="text-sm text-muted-foreground">A map pin is unavailable for this restaurant. Enter your address; the base delivery charge applies and the restaurant will confirm coverage.</p>}
        </section>
      </> : null}

      <Separator />
      <section aria-labelledby="payment-heading" className="space-y-3">
        <div><h2 id="payment-heading" className="text-base font-semibold">Payment</h2><p className="text-sm text-muted-foreground">Only payment methods configured for this restaurant are available.</p></div>
        {paymentChoices.length ? <RadioGroup value={paymentMethod} onValueChange={(value) => {
          if (!paymentChoices.some((choice) => choice.value === value)) return;
          if (!isPaymentMethod(value)) return;
          form.setValue("paymentMethod", value, { shouldDirty: true, shouldValidate: true });
        }} aria-label="Payment method" className="gap-2">
          {paymentChoices.map((choice) => <div key={choice.value} className="rounded-lg border px-3 py-3">
            <Label htmlFor={`payment-${choice.value}`} className="flex cursor-pointer items-start gap-3">
              <RadioGroupItem id={`payment-${choice.value}`} value={choice.value} className="mt-0.5 [&_[data-slot=radio-group-indicator]>span]:bg-white" />
              <span className="min-w-0"><span className="block text-sm font-medium">{choice.label}</span><span className="block text-xs text-muted-foreground">{choice.detail}</span></span>
            </Label>
            {paymentMethod === choice.value && "account" in choice && choice.account ? <div className="ml-7 mt-3 space-y-1 rounded-md bg-muted/60 p-3 text-sm">
              <p><span className="text-muted-foreground">Account title:</span> {choice.account.accountTitle}</p>
              {"bankName" in choice.account ? <p><span className="text-muted-foreground">Bank:</span> {choice.account.bankName}</p> : null}
              <p><span className="text-muted-foreground">Account number:</span> <span className="font-mono">{choice.account.accountNumber}</span></p>
              {"iban" in choice.account && choice.account.iban ? <p><span className="text-muted-foreground">IBAN:</span> <span className="font-mono">{choice.account.iban}</span></p> : null}
            </div> : null}
          </div>)}
        </RadioGroup> : <p role="alert" className="text-sm text-destructive">No payment method is currently available. Contact the restaurant.</p>}
      </section>

      <Separator />
      <section aria-labelledby="instructions-heading" className="space-y-1.5">
        <Label htmlFor="checkout-instructions" id="instructions-heading">Order instructions <span className="font-normal text-muted-foreground">(optional)</span></Label>
        <Textarea id="checkout-instructions" placeholder="Anything the restaurant should know?" className="min-h-20 resize-y" maxLength={1000} aria-describedby="checkout-instructions-count" {...form.register("deliveryNotes")} />
        <p id="checkout-instructions-count" className="text-right text-xs text-muted-foreground">{(deliveryNotes ?? "").length}/1000</p>
      </section>



      <details className="group">
        <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium">Have a coupon? <ChevronRight className="size-4 transition-transform group-open:rotate-90" aria-hidden="true" /></summary>
        <div className="mt-3 space-y-1.5"><Label htmlFor="checkout-coupon">Coupon code</Label><Input id="checkout-coupon" maxLength={50} autoCapitalize="characters" placeholder="Enter code" {...form.register("couponCode")} /><p className="text-xs text-muted-foreground">The coupon is validated again when your order is submitted.</p></div>
      </details>

      {submitError ? <div ref={firstErrorRef} tabIndex={-1} role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{submitError}</div> : null}

      <section aria-label="Legal information" className="rounded-lg border bg-muted/20 p-3 text-xs leading-5 text-muted-foreground">
        <p>Before placing your order, review our <Link href="/legal/terms" className="font-medium text-primary underline underline-offset-2">Terms of Service</Link> and <Link href="/legal/refunds-cancellations" className="font-medium text-primary underline underline-offset-2">Refund &amp; Cancellation Policy</Link>. See the <Link href="/legal/privacy" className="font-medium text-primary underline underline-offset-2">Privacy Policy</Link> to understand how order and delivery information is used. These documents are review drafts and are not yet effective.</p>
        {checkoutTermsAreEffective ? <label className="mt-3 flex items-start gap-2 text-foreground"><input type="checkbox" className="mt-1 size-4 accent-primary" checked={legalAccepted} onChange={(event) => setLegalAccepted(event.target.checked)} /><span>By placing this order, I accept the Terms of Service and Refund &amp; Cancellation Policy and acknowledge the Privacy Policy.</span></label> : null}
        <label className="mt-3 flex items-start gap-2 text-foreground"><input type="checkbox" className="mt-1 size-4 accent-primary" {...form.register("marketingOptIn")} /><span>Optional: Send me occasional offers from this restaurant on WhatsApp. This choice is separate from order updates, and I can reply STOP to opt out.</span></label>
      </section>

      <div className="fixed inset-x-0 bottom-0 z-[1100] border-t bg-background/95 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur sm:static sm:z-auto sm:border-0 sm:bg-transparent sm:p-0 sm:pb-0 sm:backdrop-blur-none">
        <div className="mx-auto flex max-w-2xl items-center gap-3">
          <div className="min-w-0 flex-1"><p className="truncate text-xs text-muted-foreground">Estimated total</p><p className="truncate font-semibold">{formatMoney(estimatedBeforeDiscount)}{couponCode ? " before coupon" : ""}</p></div>
          <Button type="submit" disabled={form.formState.isSubmitting || !context.isOpen || !fulfillmentOptions.some((option) => option.value === orderType) || (deliveryEnabled && hasDeliveryPin && currentQuote.status !== "ready") || paymentChoices.length === 0} className="h-14 min-w-44 rounded-xl px-6 text-lg font-extrabold text-white shadow-sm hover:text-white">
            {form.formState.isSubmitting ? <><LoaderCircle className="mr-2 size-5 animate-spin" aria-hidden="true" />Placing…</> : "Place order"}
          </Button>
        </div>
        {submitError ? <p className="mx-auto mt-2 max-w-2xl text-xs text-destructive sm:hidden">{submitError}</p> : null}
      </div>
    </form>
  </main>{editingProduct && editingCartItem ? <ItemCustomizationDrawer product={editingProduct} editingCartItem={editingCartItem} open onOpenChange={(nextOpen) => { if (!nextOpen) setEditingCartItem(null); }} /> : null}</>;
}

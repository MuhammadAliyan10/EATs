"use client";

import Image from "next/image";
import Link from "next/link";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Check, ChevronDown, ChevronRight, MapPin, Minus, Plus, Star, Utensils, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle, DrawerTrigger } from "@/components/ui/drawer";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StarRatingInput } from "@/components/shared/StarRatingInput";
import { reportCartAddResult } from "@/components/storefront/cart/cart-add-feedback";
import { getCityMenuCustomization, getCityMenuReviews } from "@/server/actions/city-menu";
import { getEligibleItemReviewOrders, submitReview } from "@/server/actions/product";
import type { CityMenuCustomization, CityMenuRecommendation } from "@/lib/storefront/city-menu-types";
import { useCartStore, type CartItem, type CartItemInput } from "@/lib/store/cart-store";
import { formatCurrency } from "@/lib/utils";
import { trackAnalyticsEvent } from "@/lib/analytics/client";
import { recordAnonymousCartItem } from "@/lib/customer/anonymous-profile";
import { drinkAddonKey, MAX_DRINK_ADDON_QUANTITY, MAX_DRINK_PRODUCTS_PER_ITEM, MAX_DRINK_VARIANT_LINES_PER_ITEM, MAX_TOTAL_DRINK_ADDON_QUANTITY } from "@/lib/store/drink-addons";

function formatReviewAge(value: string) {
  const createdAt = new Date(value).getTime();
  if (!Number.isFinite(createdAt)) return "";
  const elapsedSeconds = Math.max(0, (Date.now() - createdAt) / 1000);
  if (elapsedSeconds < 60) return "just now";

  const units = [
    { size: 60, unit: "minute" as const },
    { size: 60 * 60, unit: "hour" as const },
    { size: 24 * 60 * 60, unit: "day" as const },
    { size: 7 * 24 * 60 * 60, unit: "week" as const },
    { size: 30 * 24 * 60 * 60, unit: "month" as const },
    { size: 365 * 24 * 60 * 60, unit: "year" as const },
  ];
  const selected = units.findLast((entry) => elapsedSeconds >= entry.size) ?? units[0];
  const amount = Math.floor(elapsedSeconds / selected.size);
  return new Intl.RelativeTimeFormat(undefined, { numeric: "always" }).format(-amount, selected.unit);
}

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
  rating?: number | null;
  reviewCount?: number;
  variants?: { id: string; name: string; price: number }[];
  addOns?: { id: string; name: string; price: number }[];
  suggestedDrinks?: { id: string; name: string; price: number; imageUrl?: string }[];
  recommendedItems?: { id: string; name: string; price: number; imageUrl?: string }[];
}

interface ItemCustomizationDrawerProps {
  product: CustomizationProduct;
  dineInOnly?: boolean;
  trigger?: React.ReactNode;
  allowOrdering?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  unavailableAction?: { href: string; label: string; themeColor?: string };
  editingCartItem?: CartItem;
}

function detailInput(product: CustomizationProduct) {
  return { itemId: product.id, citySlug: product.citySlug, restaurantSlug: product.restaurantSlug };
}

function ProductSkeleton() {
  return <div className="space-y-5 p-4 sm:p-6">
    <Skeleton className="aspect-[4/3] w-full rounded-xl" />
    <div className="space-y-3"><Skeleton className="h-7 w-3/4" /><Skeleton className="h-4 w-1/2" /><Skeleton className="h-5 w-1/3" /><Skeleton className="h-16 w-full" /></div>
    <Separator />
    <Skeleton className="h-5 w-1/3" /><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" />
  </div>;
}

function RecommendationRail({
  title,
  items,
  onSelect,
  isDrink = false,
  selectedDrinks,
  onDrinkQuantityChange,
}: {
  title: string;
  items: CityMenuRecommendation[];
  onSelect: (item: CityMenuRecommendation) => void;
  isDrink?: boolean;
  selectedDrinks?: Record<string, number>;
  onDrinkQuantityChange?: (itemId: string, variantId: string | null, quantity: number) => void;
}) {
  const [expandedDrinkId, setExpandedDrinkId] = useState<string | null>(null);
  if (items.length === 0) return null;
  return <section aria-label={title} className="space-y-3">
    <div className="flex items-center justify-between"><h2 className="text-base font-bold">{title}</h2><Badge variant="secondary">Optional</Badge></div>
    <div className={isDrink ? "space-y-2" : "flex gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"}>
      {items.map((item) => {
        const hasRating = item.rating !== null && item.reviewCount > 0;
        const rating = hasRating ? (item.rating ?? 0) : 0;
        const ratingTone = rating >= 4 ? "bg-emerald-50 text-emerald-700" : rating >= 3 ? "bg-amber-50 text-amber-700" : rating > 0 ? "bg-orange-50 text-orange-700" : "bg-muted text-muted-foreground";
        const variants = item.variants?.length ? item.variants : [{ id: "", name: "", price: item.price }];
        const selectedLines = variants.map((option) => ({ option, quantity: selectedDrinks?.[drinkAddonKey(item.id, option.id || null)] ?? 0 })).filter((line) => line.quantity > 0);
        const selectedQuantity = selectedLines.reduce((sum, line) => sum + line.quantity, 0);
        const selectedTotal = selectedLines.reduce((sum, line) => sum + line.quantity * line.option.price, 0);
        return isDrink ? <div key={item.id} className="overflow-hidden rounded-xl border bg-card">
          <Button type="button" variant="ghost" aria-expanded={expandedDrinkId === item.id} aria-controls={`drink-options-${item.id}`} className="h-auto min-h-14 w-full justify-between gap-3 rounded-none px-3 py-2 text-left" onClick={() => setExpandedDrinkId((current) => current === item.id ? null : item.id)}>
            <span className="min-w-0"><span className="block truncate text-sm font-semibold">{item.name}</span><span className="block truncate text-xs text-muted-foreground">{selectedQuantity ? `${selectedQuantity} selected · ${formatCurrency(selectedTotal)}` : item.variants?.length ? "Choose size" : formatCurrency(item.price)}</span></span>
            {expandedDrinkId === item.id ? <ChevronDown className="size-4 shrink-0" aria-hidden="true" /> : <ChevronRight className="size-4 shrink-0" aria-hidden="true" />}
          </Button>
          {expandedDrinkId === item.id ? <div id={`drink-options-${item.id}`} className="divide-y border-t px-3">
            {variants.map((option) => {
              const key = drinkAddonKey(item.id, option.id || null);
              const selectedQty = selectedDrinks?.[key] ?? 0;
              return <div key={key} className="flex min-h-14 items-center justify-between gap-3 py-2">
                <span className="min-w-0"><span className="block truncate text-sm font-medium">{option.name || item.name}</span><span className="text-xs text-muted-foreground">{formatCurrency(option.price)}</span></span>
                <span className="flex shrink-0 items-center gap-1.5">
                  <Button type="button" variant="outline" size="icon" className="size-9 rounded-full" aria-label={`Decrease ${item.name} ${option.name} quantity`} onClick={() => onDrinkQuantityChange?.(item.id, option.id || null, Math.max(0, selectedQty - 1))} disabled={selectedQty === 0}><Minus className="size-4" /></Button>
                  <span className="min-w-6 text-center text-sm font-semibold tabular-nums" aria-live="polite">{selectedQty}</span>
                  <Button type="button" variant="outline" size="icon" className="size-9 rounded-full" aria-label={`Increase ${item.name} ${option.name} quantity`} onClick={() => onDrinkQuantityChange?.(item.id, option.id || null, selectedQty + 1)} disabled={selectedQty >= MAX_DRINK_ADDON_QUANTITY}><Plus className="size-4" /></Button>
                </span>
              </div>;
            })}
          </div> : null}
        </div> : <button key={item.id} type="button" onClick={() => onSelect(item)} className="w-36 shrink-0 overflow-hidden rounded-xl border bg-card text-left transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-40">
          <span className="relative block aspect-[4/3] w-full bg-muted">
            {item.imageUrl ? <Image src={item.imageUrl} alt={item.name} fill sizes="160px" className="object-cover" /> : <span className="flex size-full items-center justify-center text-muted-foreground"><Utensils className="size-6" aria-hidden="true" /></span>}
          </span>
          <span className="flex min-w-0 flex-col p-2.5">
            <span className="line-clamp-1 text-sm font-semibold leading-5">{item.name}</span>
            <span className="mt-1 flex items-center justify-between gap-1">
              <span className={`inline-flex min-h-5 items-center gap-1 rounded-full px-1.5 text-[11px] font-semibold ${ratingTone}`} aria-label={hasRating ? `${rating.toFixed(1)} out of 5, ${item.reviewCount} reviews` : "No reviews yet, rating 0"}><Star className={`size-3 ${hasRating ? "fill-current" : ""}`} aria-hidden="true" />{rating.toFixed(1)}</span>
              <span className="truncate text-right text-xs font-bold">{formatCurrency(item.price)}</span>
            </span>
          </span>
        </button>;
      })}
    </div>
  </section>;
}

function ReviewSection({ product, details }: { product: CustomizationProduct; details: CityMenuCustomization }) {
  const [reviewOpen, setReviewOpen] = useState(false);
  const [eligibleOrders, setEligibleOrders] = useState<Array<{ orderItemId: string; orderId: string; restaurantName: string; createdAt: Date | null }>>([]);
  const [selectedOrderItemId, setSelectedOrderItemId] = useState("");
  const [hasExistingReview, setHasExistingReview] = useState(false);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const reviewsQuery = useInfiniteQuery({
    queryKey: ["city-product-reviews-v1", product.restaurantId, product.id],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => getCityMenuReviews({ ...detailInput(product), page: pageParam }),
    getNextPageParam: (lastPage, pages) => lastPage.hasMore ? pages.length : undefined,
    initialData: { pages: [{ items: details.reviews, hasMore: details.hasMoreReviews }], pageParams: [0] },
    staleTime: 60_000,
  });
  const reviewRows = reviewsQuery.data.pages.flatMap((page) => page.items);
  async function openReviewForm() {
    const result = await getEligibleItemReviewOrders(product.id);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    setHasExistingReview(Boolean(result.personalReview));
    if (result.personalReview) {
      setRating(result.personalReview.rating);
      setComment(result.personalReview.comment ?? "");
    }
    if (!result.orders.length) {
      toast.message("You can review this item after completing an Eats order that includes it.");
      return;
    }
    setEligibleOrders(result.orders);
    setSelectedOrderItemId(result.orders[0]?.orderItemId ?? "");
    setReviewOpen(true);
  }
  async function saveReview() {
    if (!selectedOrderItemId) return;
    setIsSubmittingReview(true);
    const result = await submitReview(product.id, { orderItemId: selectedOrderItemId, rating, comment });
    setIsSubmittingReview(false);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    toast.success("Your verified rating has been saved.");
    setReviewOpen(false);
    setComment("");
    await reviewsQuery.refetch();
  }
  return <section className="space-y-3" aria-labelledby="product-reviews-heading">
    <div className="flex flex-wrap items-baseline justify-between gap-3"><div><h2 id="product-reviews-heading" className="text-base font-bold">Reviews</h2>{details.rating !== null && details.reviewCount > 0 ? <p className="mt-0.5 text-sm text-muted-foreground">{details.rating.toFixed(1)} ★ · {details.reviewCount} verified {details.reviewCount === 1 ? "rating" : "ratings"}</p> : null}</div><Button type="button" variant="outline" size="sm" onClick={() => void openReviewForm()}>{hasExistingReview ? "Your rating · Edit" : "Rate this item"}</Button></div>
    {details.reviewCount === 0 ? <p className="text-sm text-muted-foreground">No reviews yet.</p> : reviewRows.length === 0 ? <p className="text-sm text-muted-foreground">Reviews are temporarily unavailable.</p> : <ul className="divide-y">
      {reviewRows.map((review) => <li key={review.id} className="space-y-1.5 py-4 first:pt-0 last:pb-0">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-sm font-semibold">{review.customerName}</span>
            <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700" role="img" aria-label="Verified purchase"><Check className="size-3.5" aria-hidden="true" /></span>
          </div>
          <span className="shrink-0 text-sm font-semibold tabular-nums" aria-label={`${review.rating.toFixed(1)} out of 5 stars`}>{review.rating.toFixed(1)} / 5</span>
        </div>
        {review.comment ? <p className="whitespace-pre-wrap break-words text-sm leading-5 text-muted-foreground">{review.comment}</p> : null}
        {review.createdAt ? <time className="block text-right text-xs text-muted-foreground" dateTime={review.createdAt}>{formatReviewAge(review.createdAt)}</time> : null}
      </li>)}
    </ul>}
    {reviewsQuery.hasNextPage ? <Button type="button" variant="link" className="h-auto px-0" disabled={reviewsQuery.isFetchingNextPage} onClick={() => void reviewsQuery.fetchNextPage()}>{reviewsQuery.isFetchingNextPage ? "Loading reviews…" : reviewsQuery.data.pages.length === 1 ? "View all reviews" : "View more reviews"}</Button> : null}
    {reviewsQuery.isFetchNextPageError ? <Button type="button" variant="outline" size="sm" onClick={() => void reviewsQuery.fetchNextPage()}>Retry reviews</Button> : null}
    <Dialog open={reviewOpen} onOpenChange={setReviewOpen}>
      <DialogContent className="max-h-[min(90dvh,48rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-xl p-5">
        <DialogHeader><DialogTitle>{hasExistingReview ? `Edit your rating for ${product.name}` : `Rate ${product.name}`}</DialogTitle><DialogDescription>Your rating is marked verified because it is linked to a completed Eats order. Your written feedback is optional.</DialogDescription></DialogHeader>
        <div className="space-y-2"><label htmlFor="review-order-select" className="text-sm font-medium">Completed order</label>
          <Select value={selectedOrderItemId} onValueChange={setSelectedOrderItemId}>
            <SelectTrigger id="review-order-select" className="h-11 w-full"><SelectValue placeholder="Choose a completed order" /></SelectTrigger>
            <SelectContent>{eligibleOrders.map((order) => <SelectItem key={order.orderItemId} value={order.orderItemId}>{order.restaurantName} · {order.createdAt ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(order.createdAt) : "Completed order"}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-2"><p className="text-sm font-medium">Your rating</p>
          <StarRatingInput rating={rating} onChange={setRating} />
          <span className="text-sm font-semibold tabular-nums text-foreground">{rating.toFixed(1)} / 5</span>
          <p className="text-xs text-muted-foreground">Tap across a star to choose a rating in tenths.</p>
        </div>
        <label className="space-y-2 text-sm font-medium">Feedback <span className="font-normal text-muted-foreground">(optional)</span><Textarea value={comment} onChange={(event) => setComment(event.target.value.slice(0, 2000))} maxLength={2000} rows={4} placeholder="What did you think?" /></label>
        <DialogFooter><Button type="button" variant="outline" onClick={() => setReviewOpen(false)}>Cancel</Button><Button type="button" onClick={() => void saveReview()} disabled={isSubmittingReview || !selectedOrderItemId}>{isSubmittingReview ? "Saving…" : hasExistingReview ? "Update rating" : "Save rating"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </section>;
}

function ProductExperienceContent({
  product,
  dineInOnly,
  allowOrdering,
  unavailableAction,
  editingCartItem,
  onClose,
  onSelectProduct,
}: {
  product: CustomizationProduct;
  dineInOnly: boolean;
  allowOrdering: boolean;
  unavailableAction?: { href: string; label: string; themeColor?: string };
  editingCartItem?: CartItem;
  onClose: () => void;
  onSelectProduct: (product: CustomizationProduct) => void;
}) {
  const detailsQuery = useQuery({
    queryKey: ["city-product-detail-v1", product.restaurantId, product.citySlug, product.restaurantSlug, product.id],
    queryFn: () => getCityMenuCustomization(detailInput(product)),
    staleTime: 30_000,
    gcTime: 5 * 60_000,
  });
  const details = detailsQuery.data;
  const variants = details?.variants ?? [];
  const addOns = details?.addOns ?? [];
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(() => editingCartItem?.variantId ?? null);
  const [selectedAddOnIds, setSelectedAddOnIds] = useState<string[]>(() => (editingCartItem?.addOns ?? []).map((addOn) => addOn.id));
  const [quantity, setQuantity] = useState(() => editingCartItem?.quantity ?? 1);
  const [selectedDrinks, setSelectedDrinks] = useState<Record<string, number>>(() => Object.fromEntries((editingCartItem?.drinkAddons ?? []).map((drink) => [drinkAddonKey(drink.menuItemId, drink.variantId), drink.quantity])));
  const [instructions, setInstructions] = useState(() => editingCartItem?.specialInstructions ?? "");
  const [pendingCartItem, setPendingCartItem] = useState<CartItemInput | null>(null);
  const [replaceCartOpen, setReplaceCartOpen] = useState(false);
  const addItem = useCartStore((state) => state.addItem);
  const updateItem = useCartStore((state) => state.updateItem);
  const replaceCartForRestaurant = useCartStore((state) => state.replaceCartForRestaurant);
  const variant = variants.find((entry) => entry.id === selectedVariantId) ?? null;
  const requiresVariantSelection = variants.length > 0;
  const missingRequiredSelection = requiresVariantSelection && !variant;
  const selectedAddOns = addOns.filter((addOn) => selectedAddOnIds.includes(addOn.id));
  const unitPrice = (variant?.price ?? details?.price ?? product.price) + selectedAddOns.reduce((total, addOn) => total + addOn.price, 0);
  const currentDrinkAddons = details?.drinks.flatMap((drink) => {
    const options = drink.variants?.length ? drink.variants : [{ id: "", name: "", price: drink.price }];
    return options.flatMap((option) => {
      const quantity = selectedDrinks[drinkAddonKey(drink.id, option.id || null)] ?? 0;
      return quantity > 0 ? [{ menuItemId: drink.id, variantId: option.id || null, name: drink.name, variantName: option.name || null, unitPrice: option.price, quantity, imageUrl: drink.imageUrl }] : [];
    });
  }) ?? [];
  const currentDrinkKeys = new Set(currentDrinkAddons.map((drink) => drinkAddonKey(drink.menuItemId, drink.variantId)));
  const staleDrinkAddons = (editingCartItem?.drinkAddons ?? []).filter((drink) => !currentDrinkKeys.has(drinkAddonKey(drink.menuItemId, drink.variantId)) && (selectedDrinks[drinkAddonKey(drink.menuItemId, drink.variantId)] ?? 0) > 0);
  const selectedDrinkAddons = [...currentDrinkAddons, ...staleDrinkAddons.map((drink) => ({ ...drink, quantity: selectedDrinks[drinkAddonKey(drink.menuItemId, drink.variantId)] ?? 0 }))];
  const drinksSubtotal = selectedDrinkAddons.reduce((total, addon) => total + addon.unitPrice * addon.quantity, 0);
  const subtotal = unitPrice * quantity + drinksSubtotal;

  const changeDrinkQuantity = (menuItemId: string, variantId: string | null, nextQuantity: number) => {
    const key = drinkAddonKey(menuItemId, variantId);
    const currentQuantity = selectedDrinks[key] ?? 0;
    const nextLines = Object.entries(selectedDrinks).filter(([lineKey]) => lineKey !== key);
    if (nextQuantity > 0) nextLines.push([key, nextQuantity]);
    const selectedCount = nextLines.reduce((sum, [, lineQuantity]) => sum + lineQuantity, 0);
    const selectedLineCount = nextLines.filter(([, lineQuantity]) => lineQuantity > 0).length;
    const selectedProductCount = new Set(nextLines.filter(([, lineQuantity]) => lineQuantity > 0).map(([lineKey]) => lineKey.slice(0, lineKey.lastIndexOf(":")))).size;
    if (nextQuantity > MAX_DRINK_ADDON_QUANTITY || selectedCount > MAX_TOTAL_DRINK_ADDON_QUANTITY || selectedLineCount > MAX_DRINK_VARIANT_LINES_PER_ITEM || selectedProductCount > MAX_DRINK_PRODUCTS_PER_ITEM) {
      toast.error("Drink selection limit reached.");
      return;
    }
    if (nextQuantity === currentQuantity) return;
    setSelectedDrinks(Object.fromEntries(nextLines));
  };

  const switchTo = (item: CityMenuRecommendation) => onSelectProduct({
    id: item.id,
    name: item.name,
    description: "",
    price: item.price,
    imageUrl: item.imageUrl ?? "",
    restaurantName: product.restaurantName,
    restaurantId: product.restaurantId,
    restaurantSlug: product.restaurantSlug,
    citySlug: product.citySlug,
    categoryName: item.categoryName,
    rating: item.rating,
    reviewCount: item.reviewCount,
  });

  const createCartInput = (): CartItemInput | null => {
    if (!details || (variants.length > 0 && !variant)) return null;
    return {
      menuItemId: details.id,
      restaurantId: details.restaurantId,
      restaurantName: details.restaurantName,
      restaurantSlug: details.restaurantSlug,
      citySlug: details.citySlug,
      name: details.name,
      variantId: variant?.id,
      variantName: variant?.name,
      addOns: selectedAddOns.length ? selectedAddOns : undefined,
      drinkAddons: selectedDrinkAddons.length ? selectedDrinkAddons : undefined,
      unitPrice,
      quantity,
      imageUrl: details.imageUrl || null,
      specialInstructions: instructions.trim() || undefined,
    };
  };

  const handleAdd = () => {
    const item = createCartInput();
    if (!item || !allowOrdering) return;
    const result = editingCartItem ? updateItem(editingCartItem.cartItemId, item) : addItem(item);
    if (result.status === "different_restaurant_confirmation_required") {
      setPendingCartItem(item);
      setReplaceCartOpen(true);
      return;
    }
    if (!editingCartItem && (result.status === "added" || result.status === "same_restaurant" || result.status === "replaced")) {
      trackAnalyticsEvent({ type: "add_to_cart", citySlug: product.citySlug, restaurantId: product.restaurantId, itemId: product.id });
      recordAnonymousCartItem(product.id);
    }
    const drinkCount = selectedDrinkAddons.reduce((total, addon) => total + addon.quantity, 0);
    if (reportCartAddResult(result, editingCartItem ? "Bucket item updated." : `${quantity} × ${details?.name ?? product.name}${drinkCount > 0 ? ` and ${drinkCount} drink${drinkCount === 1 ? "" : "s"}` : ""} added to bucket`)) onClose();
  };

  const confirmCartReplacement = () => {
    if (!pendingCartItem) return;
    const result = replaceCartForRestaurant(pendingCartItem);
    setPendingCartItem(null);
    setReplaceCartOpen(false);
    trackAnalyticsEvent({ type: "add_to_cart", citySlug: product.citySlug, restaurantId: product.restaurantId, itemId: product.id });
    recordAnonymousCartItem(product.id);
    const drinkCount = selectedDrinkAddons.reduce((total, addon) => total + addon.quantity, 0);
    if (reportCartAddResult(result, `${pendingCartItem.quantity} × ${pendingCartItem.name}${drinkCount > 0 ? ` and ${drinkCount} drink${drinkCount === 1 ? "" : "s"}` : ""} added to bucket`)) onClose();
  };

  const pageTitle = details?.name ?? product.name;

  return <>
    <header className="relative z-20 flex min-h-12 shrink-0 items-center justify-between border-b bg-background px-3 sm:px-5">
      <Link href={`/${product.citySlug}/${product.restaurantSlug}`} className="min-w-0 max-w-[75%] truncate text-sm font-medium text-foreground underline decoration-muted-foreground/40 underline-offset-4 hover:text-primary">{product.restaurantName}</Link>
      <Button type="button" variant="ghost" size="icon" className="size-9 shrink-0 rounded-full text-foreground hover:bg-muted" onClick={onClose} aria-label="Close product details"><X className="size-5" /></Button>
      <DrawerTitle className="sr-only">{pageTitle}</DrawerTitle>
      <DrawerDescription className="sr-only">View product details, choose options, and add this item to your bucket.</DrawerDescription>
    </header>

    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      {detailsQuery.isPending ? <ProductSkeleton /> : detailsQuery.isError ? <div className="px-5 py-16 text-center" role="alert"><h2 className="font-semibold">Couldn’t load this product.</h2><p className="mt-1 text-sm text-muted-foreground">Check your connection and try again.</p><Button className="mt-4" variant="outline" onClick={() => void detailsQuery.refetch()}>Retry</Button></div> : !details ? <div className="px-5 py-16 text-center"><h2 className="font-semibold">This item is no longer available.</h2><p className="mt-1 text-sm text-muted-foreground">It may have been removed or is currently unavailable.</p></div> : <article className="mx-auto max-w-3xl space-y-6 px-4 pb-4 pt-0 sm:px-6 sm:pb-6 sm:pt-0">
        <div className="relative -mx-4 mt-0 aspect-[4/3] w-[calc(100%+2rem)] overflow-hidden rounded-none bg-muted sm:-mx-6 sm:mt-0 sm:w-[calc(100%+3rem)] sm:aspect-[16/9]">
          {details.imageUrl ? <Image src={details.imageUrl} alt={details.name} fill priority sizes="(max-width: 768px) 100vw, 768px" className="object-cover" /> : <div className="flex size-full items-center justify-center text-muted-foreground" aria-hidden="true"><Utensils className="size-12" /></div>}
        </div>

        <section className="space-y-2" aria-label="Product information">
          <div className="flex items-start justify-between gap-3">
            <h1 className="min-w-0 text-2xl font-bold leading-tight tracking-tight sm:text-3xl">{details.name}</h1>
            {details.rating !== null && details.reviewCount > 0 ? <a href="#product-reviews-heading" className="inline-flex shrink-0 items-center gap-1 pt-0.5 text-sm font-semibold" aria-label={`${details.rating.toFixed(1)} out of 5, ${details.reviewCount} verified ${details.reviewCount === 1 ? "review" : "reviews"}`}>
              <Star className="size-4 fill-amber-400 text-amber-500" aria-hidden="true" />{details.rating.toFixed(1)} <span className="text-xs font-normal text-muted-foreground">({details.reviewCount})</span>
            </a> : <span className="shrink-0 pt-1 text-xs text-muted-foreground">No reviews yet</span>}
          </div>
          <Link href={`/${details.citySlug}/${details.restaurantSlug}`} className="inline-block text-sm font-medium text-muted-foreground underline decoration-muted-foreground/40 underline-offset-2 hover:text-primary">{details.restaurantName}</Link>
          <p className="pt-1 text-lg font-bold">{variant ? formatCurrency(variant.price) : details.variants.length ? formatCurrency(Math.min(...details.variants.map((option) => option.price))) : formatCurrency(details.price)}</p>
          {details.description ? <p className="whitespace-pre-wrap text-sm leading-6 text-muted-foreground">{details.description}</p> : null}
          {dineInOnly ? <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900">Only available for dine-in at this restaurant.</p> : null}
        </section>

        <Separator />

        {variants.length > 0 ? <section className="space-y-3" aria-labelledby="product-variants-heading">
          <div className="flex items-center justify-between gap-3"><h2 id="product-variants-heading" className="text-base font-bold">{allowOrdering ? "Choose an option" : "Available options"}</h2>{allowOrdering ? <Badge>Required</Badge> : null}</div>
          {allowOrdering ? <RadioGroup value={variant?.id ?? ""} onValueChange={setSelectedVariantId} aria-labelledby="product-variants-heading" className="gap-2">
            {variants.map((option) => <label key={option.id} htmlFor={`variant-${product.id}-${option.id}`} className="flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-2.5 has-[:checked]:border-primary has-[:checked]:bg-primary/5">
              <span className="flex min-w-0 items-center gap-3"><RadioGroupItem id={`variant-${product.id}-${option.id}`} value={option.id} /><span className="truncate text-sm font-medium">{option.name}</span></span>
              <span className="shrink-0 text-sm font-semibold">{formatCurrency(option.price)}</span>
            </label>)}
          </RadioGroup> : dineInOnly ? <ul className="divide-y rounded-xl border px-3">{variants.map((option) => <li key={option.id} className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm"><span className="font-medium">{option.name}</span><span className="font-semibold">{formatCurrency(option.price)}</span></li>)}</ul> : null}
        </section> : null}

        {addOns.length > 0 ? <section className="space-y-3" aria-labelledby="product-addons-heading">
          <div className="flex items-center justify-between gap-3"><h2 id="product-addons-heading" className="text-base font-bold">{allowOrdering ? "Add extras" : "Available add-ons"}</h2>{allowOrdering ? <Badge variant="secondary">Optional</Badge> : null}</div>
          {allowOrdering ? <div className="divide-y rounded-xl border px-3">
            {addOns.map((addOn) => <label key={addOn.id} htmlFor={`addon-${product.id}-${addOn.id}`} className="flex min-h-12 cursor-pointer items-center justify-between gap-3 py-2.5">
              <span className="flex min-w-0 items-center gap-3"><Checkbox id={`addon-${product.id}-${addOn.id}`} checked={selectedAddOnIds.includes(addOn.id)} onCheckedChange={(checked) => setSelectedAddOnIds((current) => checked ? [...current, addOn.id] : current.filter((id) => id !== addOn.id))} /><span className="truncate text-sm font-medium">{addOn.name}</span></span>
              <span className="shrink-0 text-sm text-muted-foreground">+ {formatCurrency(addOn.price)}</span>
            </label>)}
          </div> : dineInOnly ? <ul className="divide-y rounded-xl border px-3">{addOns.map((addOn) => <li key={addOn.id} className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm"><span className="font-medium">{addOn.name}</span><span className="text-muted-foreground">+ {formatCurrency(addOn.price)}</span></li>)}</ul> : null}
        </section> : null}

        {allowOrdering ? <section className="space-y-2" aria-labelledby="product-instructions-heading">
          <div className="flex items-center justify-between gap-3"><h2 id="product-instructions-heading" className="text-base font-bold">Special instructions</h2><Badge variant="secondary">Optional</Badge></div>
          <Textarea value={instructions} onChange={(event) => setInstructions(event.target.value.slice(0, 500))} maxLength={500} rows={2} placeholder="e.g. No onions" aria-label="Special instructions for the kitchen" className="min-h-20 resize-y rounded-xl px-3 py-2 text-sm" />
          <p className="text-right text-xs text-muted-foreground">{instructions.length}/500</p>
        </section> : null}

        {allowOrdering && details.drinks.length > 0 ? <><Separator /><RecommendationRail
          title="Add a drink"
          items={details.drinks}
          onSelect={switchTo}
          isDrink
          selectedDrinks={selectedDrinks}
          onDrinkQuantityChange={changeDrinkQuantity}
        />{staleDrinkAddons.length ? <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3"><p className="text-xs font-semibold text-destructive">A saved drink option is no longer available.</p>{staleDrinkAddons.map((drink) => <div key={drinkAddonKey(drink.menuItemId, drink.variantId)} className="mt-2 flex items-center justify-between gap-3 text-xs"><span className="truncate">{drink.name}{drink.variantName ? ` · ${drink.variantName}` : ""} × {selectedDrinks[drinkAddonKey(drink.menuItemId, drink.variantId)]}</span><Button type="button" variant="outline" size="sm" onClick={() => changeDrinkQuantity(drink.menuItemId, drink.variantId, 0)}>Remove</Button></div>)}</div> : null}</> : null}
        {allowOrdering && details.recommendations.length > 0 ? <><Separator /><RecommendationRail title={`More from ${details.restaurantName}`} items={details.recommendations} onSelect={switchTo} /></> : null}
        <Separator />
        <ReviewSection product={product} details={details} />
        <div className="h-2" />
      </article>}
    </div>

    {allowOrdering ? <footer className="sticky bottom-0 z-30 mt-auto shrink-0 border-t bg-background px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] shadow-[0_-8px_24px_-18px_rgba(0,0,0,0.35)] sm:px-6">
      <div className="mx-auto flex max-w-3xl items-center gap-2 sm:gap-3">
        <div className="flex shrink-0 items-center gap-1 rounded-full border p-1">
          <Button type="button" variant="ghost" size="icon" className="size-9 rounded-full" onClick={() => setQuantity((current) => Math.max(1, current - 1))} disabled={quantity <= 1} aria-label="Decrease quantity"><Minus className="size-4" /></Button>
          <span aria-live="polite" aria-atomic="true" className="min-w-6 text-center text-sm font-semibold">{quantity}</span>
          <Button type="button" variant="ghost" size="icon" className="size-9 rounded-full" onClick={() => setQuantity((current) => Math.min(99, current + 1))} disabled={quantity >= 99} aria-label="Increase quantity"><Plus className="size-4" /></Button>
        </div>
        <div className="min-w-0 flex-1"><p className="text-xs text-muted-foreground">{missingRequiredSelection ? "Required choice" : "Subtotal"}</p><p aria-live="polite" aria-atomic="true" className="truncate text-lg font-bold">{missingRequiredSelection ? "Select an option" : formatCurrency(subtotal)}</p></div>
        <Button type="button" className="min-h-12 min-w-32 rounded-full px-4 text-sm font-semibold sm:min-w-40 sm:px-5" onClick={handleAdd} disabled={!details || detailsQuery.isPending || detailsQuery.isError || !allowOrdering || missingRequiredSelection}>
          {detailsQuery.isPending ? "Loading item…" : missingRequiredSelection ? "Choose an option" : "Add to bucket"}
        </Button>
      </div>
    </footer> : null}
    {!allowOrdering && unavailableAction ? <footer className="sticky bottom-0 z-30 mt-auto shrink-0 border-t bg-background px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] shadow-[0_-8px_24px_-18px_rgba(0,0,0,0.35)] sm:px-6">
      <Button asChild className="h-12 w-full font-semibold text-white hover:brightness-95" style={unavailableAction.themeColor ? { backgroundColor: unavailableAction.themeColor } : undefined}><a href={unavailableAction.href} target={unavailableAction.href.startsWith("https://") ? "_blank" : undefined} rel={unavailableAction.href.startsWith("https://") ? "noopener noreferrer" : undefined}><MapPin className="mr-2 size-4" aria-hidden="true" />{unavailableAction.label}</a></Button>
    </footer> : null}

    <AlertDialog open={replaceCartOpen} onOpenChange={setReplaceCartOpen}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Replace your current bucket?</AlertDialogTitle>
          <AlertDialogDescription>Your bucket contains items from another restaurant. Replacing it will remove those items and add this product from {product.restaurantName}.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => setPendingCartItem(null)}>Keep current bucket</AlertDialogCancel>
          <AlertDialogAction onClick={confirmCartReplacement}>Replace bucket</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </>;
}

export function ItemCustomizationDrawer({ product, trigger, dineInOnly = false, allowOrdering = true, open, onOpenChange, unavailableAction, editingCartItem }: ItemCustomizationDrawerProps) {
  const [internalIsOpen, setInternalIsOpen] = useState(false);
  const isControlled = open !== undefined;
  const isOpen = open ?? internalIsOpen;
  const [activeProduct, setActiveProduct] = useState(product);
  const [session, setSession] = useState(0);

  const handleOpenChange = (nextOpen: boolean) => {
    if (!isControlled) setInternalIsOpen(nextOpen);
    onOpenChange?.(nextOpen);
    if (nextOpen) setActiveProduct(product);
    else {
      setActiveProduct(product);
      setSession((current) => current + 1);
    }
  };

  return <Drawer open={isOpen} onOpenChange={handleOpenChange} shouldScaleBackground={false}>
    {trigger ? <DrawerTrigger asChild>{trigger}</DrawerTrigger> : null}
    {isOpen ? <DrawerContent
      style={{ top: "10dvh", right: 0, bottom: 0, left: 0, height: "90dvh", maxHeight: "90dvh", minHeight: "90dvh", marginTop: 0 }}
      className="w-full max-w-none overflow-hidden rounded-t-2xl border-x border-t p-0 text-sm focus:outline-none"
    >
      <ProductExperienceContent
        key={`${activeProduct.id}-${session}-${editingCartItem?.cartItemId ?? "new"}`}
        product={activeProduct}
        dineInOnly={dineInOnly}
        allowOrdering={allowOrdering}
        unavailableAction={unavailableAction}
        editingCartItem={editingCartItem}
        onClose={() => handleOpenChange(false)}
        onSelectProduct={setActiveProduct}
      />
    </DrawerContent> : null}
  </Drawer>;
}

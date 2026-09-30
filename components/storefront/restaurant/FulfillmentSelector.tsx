"use client";

import { useState } from "react";
import { Bike, Clock3, MapPin, ShoppingBag, Store, Utensils } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  validateFulfillmentSelection,
  type FulfillmentContext,
} from "@/lib/storefront/fulfillment-context";
import type {
  StorefrontCapabilities,
  StorefrontFulfillmentType,
} from "@/lib/storefront/storefront-capabilities";

type FulfillmentSelectorProps = {
  context: FulfillmentContext;
  restaurant: Pick<
    StorefrontCapabilities,
    | "restaurantName"
    | "location"
    | "orderingEnabled"
    | "storefrontMode"
    | "isOpen"
    | "isPaused"
  >;
  tableName: string | null;
};

const fulfillmentOptions: Record<
  StorefrontFulfillmentType,
  { label: string; Icon: typeof Bike }
> = {
  delivery: { label: "Delivery", Icon: Bike },
  pickup: { label: "Pickup", Icon: ShoppingBag },
  dine_in: { label: "Dine-in", Icon: Utensils },
};

function FulfillmentContextLine({
  selectedType,
  restaurantName,
  location,
  tableName,
}: {
  selectedType: StorefrontFulfillmentType | null;
  restaurantName: string;
  location: string | null;
  tableName: string | null;
}) {
  if (selectedType === "pickup") {
    return (
      <p className="flex min-w-0 items-start gap-2 text-sm leading-5 text-muted-foreground">
        <MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="min-w-0 break-words">
          Pick up from {restaurantName}{location ? ` · ${location}` : ""}
        </span>
      </p>
    );
  }

  if (selectedType === "dine_in") {
    return (
      <p className="flex min-w-0 items-start gap-2 text-sm leading-5 text-muted-foreground">
        <Utensils className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="min-w-0 break-words">
          {tableName ? `Dine-in · ${tableName}` : `Dine in at ${restaurantName}`}
        </span>
      </p>
    );
  }

  if (selectedType === "delivery") {
    return (
      <p className="flex min-w-0 items-start gap-2 text-sm leading-5 text-muted-foreground">
        <Bike className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>Delivery selected</span>
      </p>
    );
  }

  return null;
}

export function FulfillmentSelector({ context, restaurant, tableName }: FulfillmentSelectorProps) {
  const [selectedType, setSelectedType] = useState<StorefrontFulfillmentType | null>(context.selectedType);
  const availableTypes = context.availableTypes;
  const isQrContext = context.source === "qr";

  if (restaurant.storefrontMode === "digital_menu" || !restaurant.orderingEnabled) {
    return (
      <section aria-labelledby="fulfillment-heading" className="space-y-2">
        <h2 id="fulfillment-heading" className="text-sm font-semibold">Menu access</h2>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">Digital menu</Badge>
          <span className="text-sm text-muted-foreground">
            Browse the menu; online ordering isn’t available here.
          </span>
        </div>
      </section>
    );
  }

  const isMultipleModes = context.isSelectionRequired && availableTypes.length > 1 && !isQrContext;
  const isSingleMode = availableTypes.length === 1 && !isQrContext;

  return (
    <section aria-labelledby="fulfillment-heading" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2 id="fulfillment-heading" className="text-sm font-semibold">
          {isQrContext ? "Your table" : isSingleMode ? "How to order" : "How would you like your order?"}
        </h2>
        {isSingleMode && availableTypes[0] ? (
          <Badge variant="outline" className="font-medium">
            {fulfillmentOptions[availableTypes[0]].label} only
          </Badge>
        ) : null}
      </div>

      {isMultipleModes ? (
        <ToggleGroup
          type="single"
          value={selectedType ?? ""}
          onValueChange={(value) => {
            const selection = validateFulfillmentSelection(value, availableTypes);
            if (selection.isValid) setSelectedType(selection.selectedType);
          }}
          variant="outline"
          spacing={1}
          aria-label="Choose how to receive your order"
          className="grid w-full grid-flow-col auto-cols-fr gap-1"
        >
          {availableTypes.map((type) => {
            const option = fulfillmentOptions[type];
            return (
              <ToggleGroupItem
                key={type}
                value={type}
                aria-label={option.label}
                className="h-11 min-w-0 gap-1 rounded-md border border-border px-1 text-[11px] font-medium text-foreground data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:gap-2 sm:px-3 sm:text-sm"
              >
                <option.Icon className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" aria-hidden="true" />
                <span className="whitespace-nowrap">{option.label}</span>
              </ToggleGroupItem>
            );
          })}
        </ToggleGroup>
      ) : isQrContext ? (
        <div className="flex min-h-11 items-center gap-2 rounded-md border border-border bg-muted/50 px-3 text-sm font-medium text-foreground">
          <Utensils className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <span className="min-w-0 break-words">Dine-in{tableName ? ` · ${tableName}` : ""}</span>
          <Badge variant="outline" className="ml-auto shrink-0">QR table</Badge>
        </div>
      ) : isSingleMode ? null : (
        <div className="flex min-h-11 items-center gap-2 rounded-md border border-border bg-muted/50 px-3 text-sm text-muted-foreground">
          <Store className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Ordering options aren’t available right now.</span>
        </div>
      )}

      <FulfillmentContextLine
        selectedType={isQrContext ? null : selectedType}
        restaurantName={restaurant.restaurantName}
        location={restaurant.location?.trim() || null}
        tableName={tableName}
      />

      {restaurant.isPaused || !restaurant.isOpen ? (
        <Alert className="border-amber-200 bg-amber-50 text-amber-950 [&>svg]:text-amber-800">
          <Clock3 aria-hidden="true" />
          <AlertTitle>
            {restaurant.isPaused ? "Ordering is temporarily paused" : "This restaurant is closed"}
          </AlertTitle>
          <AlertDescription className="text-amber-900/80">
            {restaurant.isPaused
              ? isQrContext
                ? "Your table is confirmed, but orders cannot be placed right now."
                : "You can browse the menu, but orders cannot be placed right now."
              : isQrContext
                ? "Your table is confirmed, but orders cannot be placed while the restaurant is closed."
                : "You can browse the menu, but orders cannot be placed while the restaurant is closed."}
          </AlertDescription>
        </Alert>
      ) : null}
    </section>
  );
}

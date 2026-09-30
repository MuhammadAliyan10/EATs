import type { StorefrontCapabilities, StorefrontFulfillmentType } from "@/lib/storefront/storefront-capabilities";

export type FulfillmentContextSource = "discovery" | "restaurant" | "qr";

export interface FulfillmentContext {
  selectedType: StorefrontFulfillmentType | null;
  availableTypes: StorefrontFulfillmentType[];
  isSelectionRequired: boolean;
  source: FulfillmentContextSource;
  isValid: boolean;
}

export interface ResolveFulfillmentContextInput {
  capabilities: Pick<StorefrontCapabilities, "orderingEnabled" | "storefrontMode" | "availableFulfillmentTypes">;
  source: FulfillmentContextSource;
  /** Untrusted request input. A supplied value must be enabled by the verified capabilities. */
  requestedType?: unknown;
}

const DEFAULT_FULFILLMENT_PREFERENCE: readonly StorefrontFulfillmentType[] = [
  "delivery",
  "pickup",
  "dine_in",
];

/** Validate user-supplied fulfillment against the server-derived enabled modes. */
export function validateFulfillmentSelection(
  requestedType: unknown,
  availableTypes: readonly StorefrontFulfillmentType[],
): { isValid: boolean; selectedType: StorefrontFulfillmentType | null } {
  if (typeof requestedType !== "string") {
    return { isValid: false, selectedType: null };
  }

  const selectedType = availableTypes.find((availableType) => availableType === requestedType);
  return selectedType
    ? { isValid: true, selectedType }
    : { isValid: false, selectedType: null };
}

/** Resolve the current fulfillment context without trusting browser-provided capabilities. */
export function resolveFulfillmentContext({
  capabilities,
  source,
  requestedType,
}: ResolveFulfillmentContextInput): FulfillmentContext {
  const availableTypes = capabilities.orderingEnabled && capabilities.storefrontMode === "commerce"
    ? [...capabilities.availableFulfillmentTypes]
    : [];

  if (requestedType !== undefined && requestedType !== null) {
    const selection = validateFulfillmentSelection(requestedType, availableTypes);
    return {
      ...selection,
      availableTypes,
      isSelectionRequired: false,
      source,
    };
  }

  if (availableTypes.length === 0) {
    return {
      selectedType: null,
      availableTypes,
      isSelectionRequired: false,
      source,
      isValid: true,
    };
  }

  if (source === "qr") {
    return {
      selectedType: null,
      availableTypes,
      isSelectionRequired: true,
      source,
      isValid: true,
    };
  }

  const selectedType = DEFAULT_FULFILLMENT_PREFERENCE.find((type) => availableTypes.includes(type)) ?? null;
  return {
    selectedType,
    availableTypes,
    isSelectionRequired: availableTypes.length > 1,
    source,
    isValid: true,
  };
}

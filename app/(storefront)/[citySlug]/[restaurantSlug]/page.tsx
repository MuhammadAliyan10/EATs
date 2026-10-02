import { notFound } from "next/navigation";
import { resolvePublicRestaurantTenant } from "@/lib/storefront/resolve-public-restaurant-tenant";
import { getStorefrontCapabilities } from "@/lib/storefront/storefront-capabilities";
import { resolveFulfillmentContext } from "@/lib/storefront/fulfillment-context";
import { resolveTableQrContext } from "@/lib/storefront/resolve-table-qr-context";
import { RestaurantIdentity } from "@/components/storefront/restaurant/RestaurantIdentity";
import { MenuNavigation } from "@/components/storefront/restaurant/MenuNavigation";
import { getPublicMenuNavigation } from "@/lib/storefront/public-menu-navigation";
import { FloatingBucket } from "@/components/storefront/bucket/FloatingBucket";

export default async function RestaurantMenuPage({
  params,
  searchParams,
}: {
  params: Promise<{ citySlug: string; restaurantSlug: string }>;
  searchParams: Promise<{ table?: string | string[] }>;
}) {
  const { citySlug, restaurantSlug } = await params;
  const { table: tableToken } = await searchParams;
  const hasTableToken = tableToken !== undefined;
  if (Array.isArray(tableToken)) notFound();

  const tableContext = hasTableToken
    ? await resolveTableQrContext(tableToken, { citySlug, restaurantSlug })
    : null;
  if (hasTableToken && !tableContext) notFound();

  const tenant = tableContext?.tenant ?? await resolvePublicRestaurantTenant(citySlug, restaurantSlug);
  if (!tenant) notFound();
  const capabilities = await getStorefrontCapabilities(tenant);
  if (!capabilities) notFound();
  const fulfillmentContext = resolveFulfillmentContext({
    capabilities,
    source: tableContext ? "qr" : "restaurant",
    ...(tableContext ? { requestedType: "dine_in" } : {}),
  });
  if (tableContext && (
    !capabilities.supportsQrOrdering ||
    !capabilities.supportsDineIn ||
    !fulfillmentContext.isValid ||
    fulfillmentContext.selectedType !== "dine_in"
  )) notFound();
  const menuCategories = await getPublicMenuNavigation(tenant);

  return (
    <div className="min-h-[calc(100svh-3.5rem)] bg-muted/40 text-foreground">
      <RestaurantIdentity
        restaurant={capabilities}
        tableName={tableContext?.tableName ?? null}
        cityHref={`/${citySlug}`}
      />
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 pb-[calc(env(safe-area-inset-bottom)+6rem)] pt-2 sm:gap-8 sm:px-6 lg:px-8">
        <MenuNavigation
          categories={menuCategories}
          themeColor={capabilities.themeColor}
          restaurant={{
            restaurantId: capabilities.restaurantId,
            restaurantName: capabilities.restaurantName,
            restaurantSlug: capabilities.restaurantSlug,
            citySlug: capabilities.citySlug,
            canOrder: capabilities.storefrontMode === "commerce"
              && capabilities.isOpen
              && !capabilities.isPaused
              && fulfillmentContext.availableTypes.length > 0,
            isDigitalMenu: capabilities.storefrontMode === "digital_menu",
            isPaused: capabilities.isPaused,
            isOpen: capabilities.isOpen,
          }}
        />
      </div>
      {capabilities.storefrontMode === "commerce" ? <FloatingBucket /> : null}
    </div>
  );
}

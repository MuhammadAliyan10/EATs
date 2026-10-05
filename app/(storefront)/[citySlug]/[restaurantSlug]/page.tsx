import { notFound } from "next/navigation";
import type { Metadata } from "next";
import Script from "next/script";
import { resolvePublicRestaurantTenant } from "@/lib/storefront/resolve-public-restaurant-tenant";
import { getStorefrontCapabilities } from "@/lib/storefront/storefront-capabilities";
import { resolveFulfillmentContext } from "@/lib/storefront/fulfillment-context";
import { resolveTableQrContext } from "@/lib/storefront/resolve-table-qr-context";
import { RestaurantIdentity } from "@/components/storefront/restaurant/RestaurantIdentity";
import { MenuNavigation } from "@/components/storefront/restaurant/MenuNavigation";
import { getPublicMenuNavigation } from "@/lib/storefront/public-menu-navigation";
import { getCityDealsPage } from "@/server/actions/city-deals";
import { CITY_DEALS_PAGE_SIZE } from "@/lib/storefront/city-deals-types";
import { FloatingBucket } from "@/components/storefront/bucket/FloatingBucket";
import { RestaurantPresenceSections } from "@/components/storefront/restaurant/RestaurantPresenceSections";
import { getPublicRestaurantPresence } from "@/lib/storefront/restaurant-presence";
import { getRestaurantMarketplaceAnnouncements } from "@/lib/storefront/marketplace-content";
import { MarketplaceRestaurantAnnouncements } from "@/components/storefront/home/MarketplaceHomeContent";

type RestaurantRouteProps = {
  params: Promise<{ citySlug: string; restaurantSlug: string }>;
};

function restaurantDirectionsHref(restaurant: {
  latitude: string | null;
  longitude: string | null;
  restaurantName: string;
  location: string | null;
}): string | undefined {
  const latitude = Number(restaurant.latitude);
  const longitude = Number(restaurant.longitude);
  const hasCoordinates = Boolean(restaurant.latitude?.trim() && restaurant.longitude?.trim())
    && Number.isFinite(latitude) && latitude >= -90 && latitude <= 90
    && Number.isFinite(longitude) && longitude >= -180 && longitude <= 180;
  const query = hasCoordinates ? `${latitude},${longitude}` : [restaurant.restaurantName, restaurant.location].filter(Boolean).join(" ");
  return query ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}` : undefined;
}

export async function generateMetadata({ params }: RestaurantRouteProps): Promise<Metadata> {
  const { citySlug, restaurantSlug } = await params;
  const tenant = await resolvePublicRestaurantTenant(citySlug, restaurantSlug);
  if (!tenant) return { title: "Restaurant not found" };
  const capabilities = await getStorefrontCapabilities(tenant);
  if (!capabilities) return { title: "Restaurant not found" };
  const title = `${tenant.restaurantName} in ${tenant.citySlug}`;
  const description = (capabilities.headline?.trim() || capabilities.description?.trim() || `Explore ${tenant.restaurantName}'s menu, location and contact details in ${tenant.citySlug}.`).slice(0, 160);
  const canonical = `/${encodeURIComponent(citySlug)}/${encodeURIComponent(restaurantSlug)}`;
  const image = capabilities.bannerUrl || capabilities.logoUrl || "/og-image.jpg";
  return {
    title,
    description,
    alternates: { canonical },
    openGraph: { type: "website", title, description, url: canonical, siteName: "Eats", images: [{ url: image, alt: `${tenant.restaurantName}` }] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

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
  const [menuCategories, presence, restaurantAnnouncements, restaurantDeals] = await Promise.all([
    getPublicMenuNavigation(tenant),
    getPublicRestaurantPresence(tenant),
    getRestaurantMarketplaceAnnouncements({ id: tenant.restaurantId, citySlug: tenant.citySlug }),
    getCityDealsPage({
      citySlug: tenant.citySlug,
      restaurantSlug: tenant.restaurantSlug,
      search: "",
      types: [],
      smartFilters: {
        product: { spicy: false, sweet: false, vegetarian: false, drinks: false, featured: false, popular: false, isNew: false },
        fulfillment: { delivery: false, pickup: false, dineIn: false },
        availability: { openNow: false },
        location: { nearMe: false },
      },
      cursor: null,
      limit: CITY_DEALS_PAGE_SIZE,
    }),
  ]);
  // Dine-in can add items to the bucket only after a valid table QR has
  // established the table context. A regular restaurant/menu visit is browse-only
  // for dine-in-only restaurants.
  const canOrder = capabilities.storefrontMode === "commerce"
    && capabilities.isOpen
    && !capabilities.isPaused
    && (fulfillmentContext.availableTypes.includes("delivery")
      || fulfillmentContext.availableTypes.includes("pickup")
      || (tableContext !== null && fulfillmentContext.selectedType === "dine_in"));
  const restaurantDetails = {
    ...capabilities,
    description: capabilities.description,
  };
  const schema = {
    "@context": "https://schema.org",
    "@type": "Restaurant",
    name: capabilities.restaurantName,
    url: `https://eatspk.com/${encodeURIComponent(citySlug)}/${encodeURIComponent(restaurantSlug)}`,
    ...(capabilities.headline || capabilities.description ? { description: capabilities.headline?.trim() || capabilities.description?.trim() } : {}),
    ...(capabilities.logoUrl || capabilities.bannerUrl ? { image: [capabilities.bannerUrl, capabilities.logoUrl].filter(Boolean) } : {}),
    ...(capabilities.phoneNumber ? { telephone: capabilities.phoneNumber } : {}),
    ...(capabilities.location ? { address: { "@type": "PostalAddress", streetAddress: capabilities.location, addressLocality: citySlug, addressCountry: "PK" } } : {}),
    ...(capabilities.discoveryTags.length ? { servesCuisine: capabilities.discoveryTags.slice(0, 5) } : {}),
    ...(presence.reviewSummary.count > 0 ? { aggregateRating: { "@type": "AggregateRating", ratingValue: presence.reviewSummary.rating, reviewCount: presence.reviewSummary.count } } : {}),
    ...(capabilities.businessHours?.enabled ? { openingHoursSpecification: Object.entries(capabilities.businessHours.days).flatMap(([day, hours]) => hours.enabled ? [{
      "@type": "OpeningHoursSpecification",
      dayOfWeek: `https://schema.org/${({ sun: "Sunday", mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday" } as const)[day as "sun" | "mon" | "tue" | "wed" | "thu" | "fri" | "sat"]}`,
      opens: hours.opensAt,
      closes: hours.closesAt,
    }] : []) } : {}),
  };

  return (
    <div className="min-h-[calc(100svh-3.5rem)] bg-muted/40 text-foreground">
      <Script id="restaurant-structured-data" type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, "\\u003c") }} />
      <MarketplaceRestaurantAnnouncements sections={restaurantAnnouncements} />
      <RestaurantIdentity
        restaurant={capabilities}
        tableName={tableContext?.tableName ?? null}
        cityHref={`/${citySlug}`}
      />
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-7 px-4 pb-[calc(env(safe-area-inset-bottom)+6.5rem)] pt-5 sm:px-6 lg:px-8">
        <RestaurantPresenceSections restaurant={restaurantDetails} data={presence} canOrder={canOrder} />
        <MenuNavigation
          categories={menuCategories}
          initialDeals={restaurantDeals}
          directionsHref={restaurantDirectionsHref(capabilities)}
          themeColor={capabilities.themeColor}
          restaurant={{
            restaurantId: capabilities.restaurantId,
            restaurantName: capabilities.restaurantName,
            restaurantSlug: capabilities.restaurantSlug,
            citySlug: capabilities.citySlug,
            canOrder,
            isDigitalMenu: capabilities.storefrontMode === "digital_menu",
            isPaused: capabilities.isPaused,
            isOpen: capabilities.isOpen,
            dineInOnly: capabilities.supportsDineIn && !capabilities.supportsDelivery && !capabilities.supportsPickup,
          }}
        />
      </div>

      {capabilities.storefrontMode === "commerce" ? <FloatingBucket liftOnRestaurantRoute /> : null}
    </div>
  );
}

import { Navbar } from "@/components/storefront/layout/Navbar";
import { FloatingBucket } from "@/components/storefront/bucket/FloatingBucket";
import { getPublicStorefrontSettings } from "@/server/actions/storefront";
import { getContrastingForeground } from "@/lib/utils/color";
import { RouteTransitionProvider } from "@/components/ui/route-transition-provider";
import { AnalyticsRuntime } from "@/components/storefront/analytics/AnalyticsRuntime";
import { cookies } from "next/headers";
import { getCustomerSession } from "@/lib/auth/customer-session";

export default async function StorefrontLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cookieStore = await cookies();
  const [{ themeColor }, customer] = await Promise.all([
    getPublicStorefrontSettings(),
    cookieStore.get("eats_customer_mode")?.value === "1" ? getCustomerSession() : Promise.resolve(null),
  ]);
  return (
    <RouteTransitionProvider>
      <div 
        className="min-h-screen flex flex-col font-sans"
        style={{
          "--primary": themeColor,
          "--primary-foreground": getContrastingForeground(themeColor),
          "--ring": themeColor,
        } as React.CSSProperties}
      >
        <Navbar customer={customer ? { fullName: customer.fullName } : null} />
        <div className="flex-1">
          {children}
        </div>
        <FloatingBucket suppressOnRestaurantRoute />
      </div>
      <AnalyticsRuntime />
    </RouteTransitionProvider>
  );
}

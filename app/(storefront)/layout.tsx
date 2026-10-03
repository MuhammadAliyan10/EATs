import { Navbar } from "@/components/storefront/layout/Navbar";
import { FloatingBucket } from "@/components/storefront/bucket/FloatingBucket";
import { getPublicStorefrontSettings } from "@/server/actions/storefront";
import { getContrastingForeground } from "@/lib/utils/color";
import { RouteTransitionProvider } from "@/components/ui/route-transition-provider";
import { AnalyticsRuntime } from "@/components/storefront/analytics/AnalyticsRuntime";

export default async function StorefrontLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { themeColor } = await getPublicStorefrontSettings();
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
        <Navbar />
        <div className="flex-1">
          {children}
        </div>
        <FloatingBucket suppressOnRestaurantRoute />
      </div>
      <AnalyticsRuntime />
    </RouteTransitionProvider>
  );
}

"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import { flushEngagement, getAnalyticsConsentState, requiresAnalyticsConsent, setAnalyticsConsent, startAnalyticsActivity, trackAnalyticsEvent } from "@/lib/analytics/client";

type ConsentState = "unknown" | "granted" | "denied";

export function AnalyticsRuntime() {
  const pathname = usePathname();
  const [consent, setConsent] = useState<ConsentState | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setConsent(getAnalyticsConsentState()), 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const segments = pathname.split("/").filter(Boolean);
    const citySlug = segments[0];
    if (!citySlug || ["admin", "super-admin", "api", "platform", "partner"].includes(citySlug)) return;
    if (segments.length === 1 || ["menu", "restaurants", "deals"].includes(segments[1] ?? "")) {
      trackAnalyticsEvent({ type: "marketplace_view", citySlug });
      const stop = startAnalyticsActivity(pathname);
      return () => { stop(); flushEngagement(); };
    }
  }, [pathname, consent]);

  if (!requiresAnalyticsConsent || consent !== "unknown") return null;
  return <aside className="fixed inset-x-3 bottom-3 z-[100] mx-auto flex max-w-xl flex-col gap-3 rounded-xl border bg-background p-4 shadow-lg sm:flex-row sm:items-center sm:justify-between" aria-label="Analytics privacy choices">
    <p className="text-sm text-muted-foreground">Allow anonymous usage analytics to help Eats and local restaurants improve? Analytics uses a random browser ID and the marketplace city, never your contact details or precise location.</p>
    <div className="flex shrink-0 gap-2">
      <Button type="button" variant="outline" size="sm" onClick={() => { setAnalyticsConsent(false); setConsent("denied"); }}>Essential only</Button>
      <Button type="button" size="sm" onClick={() => { setAnalyticsConsent(true); setConsent("granted"); }}>Allow analytics</Button>
    </div>
  </aside>;
}

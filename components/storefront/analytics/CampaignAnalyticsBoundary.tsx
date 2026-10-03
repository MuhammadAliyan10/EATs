"use client";

import type { ReactNode } from "react";
import { useAnalyticsImpression } from "@/components/storefront/analytics/useAnalyticsImpression";
import { setCampaignAttribution, trackAnalyticsEvent } from "@/lib/analytics/client";

export function CampaignAnalyticsBoundary({ campaignId, citySlug, children }: { campaignId: string; citySlug: string; children: ReactNode }) {
  const ref = useAnalyticsImpression<HTMLDivElement>({ type: "campaign_impression", campaignId, citySlug });
  const onClick = () => { setCampaignAttribution(campaignId); trackAnalyticsEvent({ type: "campaign_clicked", campaignId, citySlug }); };
  return <div ref={ref} onClick={onClick} className="w-full">{children}</div>;
}

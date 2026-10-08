"use client";

import { useEffect, useRef } from "react";
import { trackAnalyticsEvent } from "@/lib/analytics/client";
import { recordAnonymousItemImpression } from "@/lib/customer/anonymous-profile";

type Impression =
  | { type: "restaurant_impression"; citySlug: string; restaurantId: string }
  | { type: "item_impression"; citySlug: string; restaurantId: string; itemId: string }
  | { type: "campaign_impression"; citySlug: string; campaignId: string; restaurantId?: string };

export function useAnalyticsImpression<T extends HTMLElement>(event: Impression) {
  const elementRef = useRef<T>(null);
  const eventRef = useRef(event);
  useEffect(() => { eventRef.current = event; }, [event]);
  const key = Object.values(event).join(":");
  useEffect(() => {
    const element = elementRef.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    let recorded = false;
    const observer = new IntersectionObserver((entries) => {
      if (recorded || !entries.some((entry) => entry.isIntersecting && entry.intersectionRatio >= 0.35)) return;
      recorded = true;
      const current = eventRef.current;
      trackAnalyticsEvent(current);
      if (current.type === "item_impression") recordAnonymousItemImpression(current.itemId, current.citySlug);
      observer.disconnect();
    }, { threshold: [0.35] });
    observer.observe(element);
    return () => observer.disconnect();
  }, [key]);
  return elementRef;
}

import { normalizeSearchQuery, type AnalyticsClientEvent } from "@/lib/analytics/events";

type SharedIdentity = Pick<AnalyticsClientEvent, "eventId" | "visitorId" | "sessionId" | "customerCacheId" | "source" | "utmSource" | "utmMedium" | "utmCampaign">;
type TrackInput = AnalyticsClientEvent extends infer Event
  ? Event extends AnalyticsClientEvent
    ? Omit<Event, keyof SharedIdentity>
    : never
  : never;

const ENDPOINT = "/api/analytics/events";
const VISITOR_KEY = "eats.analytics.visitor.v1";
const VISITOR_CREATED_KEY = "eats.analytics.visitor-created.v1";
const SESSION_KEY = "eats.analytics.session.v1";
const CAMPAIGN_KEY = "eats.analytics.campaign.v1";
const CONSENT_KEY = "eats.analytics.consent.v1";
const SESSION_TIMEOUT_MS = 30 * 60_000;
const MAX_BATCH_SIZE = 20;
const FLUSH_AFTER_MS = 8_000;
const isDevelopmentBuild = process.env.NODE_ENV !== "production";
const analyticsEnabled = !isDevelopmentBuild && process.env.NEXT_PUBLIC_ANALYTICS_ENABLED !== "false";
// Analytics is non-essential. Require an affirmative visitor choice by default;
// the deployment may disable analytics entirely, but must not silently opt visitors in.
const consentRequired = true;

let queue: AnalyticsClientEvent[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let sessionState: { id: string; lastActivity: number; source: AnalyticsClientEvent["source"]; utmSource?: string; utmMedium?: string; utmCampaign?: string } | null = null;
let engagementStartedAt = 0;
let engagementTotalMs = 0;
let engagementPath = "";
let engagementRestaurantId: string | undefined;
let engagementWasActive = false;
let activityListening = false;
let engagementTimer: ReturnType<typeof setInterval> | null = null;
let fallbackIdentity: { visitorId: string; sessionId: string; lastActivity: number; source: AnalyticsClientEvent["source"] } | null = null;
let consentOverride: boolean | null = null;
const seenImpressions = new Set<string>();
const seenMarketplaceViews = new Set<string>();

function customerCacheId(): string | undefined {
  const value = document.cookie.split(";").map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith("eats_customer_cache="))?.slice("eats_customer_cache=".length);
  return value && /^[\da-f-]{36}$/i.test(value) ? value : undefined;
}

export const requiresAnalyticsConsent = consentRequired;

function uuid(): string {
  return crypto.randomUUID();
}

function hasConsent(): boolean {
  if (!consentRequired) return true;
  if (consentOverride !== null) return consentOverride;
  try { return localStorage.getItem(CONSENT_KEY) === "granted"; } catch { return false; }
}

export function setAnalyticsConsent(granted: boolean) {
  if (typeof window === "undefined") return;
  consentOverride = granted;
  try { localStorage.setItem(CONSENT_KEY, granted ? "granted" : "denied"); } catch { /* Storage can be disabled by the browser. */ }
  if (!granted) {
    queue = [];
    try { localStorage.removeItem(VISITOR_KEY); localStorage.removeItem(VISITOR_CREATED_KEY); } catch { /* Ignore unavailable storage. */ }
    try { sessionStorage.removeItem(SESSION_KEY); sessionStorage.removeItem(CAMPAIGN_KEY); } catch { /* Ignore unavailable storage. */ }
    sessionState = null;
    fallbackIdentity = null;
    engagementTotalMs = 0;
    engagementStartedAt = 0;
    engagementWasActive = false;
    if (engagementTimer) clearInterval(engagementTimer);
    engagementTimer = null;
  }
}

export function getAnalyticsConsentState(): "unknown" | "granted" | "denied" {
  if (typeof window === "undefined" || !consentRequired) return "granted";
  if (consentOverride !== null) return consentOverride ? "granted" : "denied";
  let value: string | null = null;
  try { value = localStorage.getItem(CONSENT_KEY); } catch { return "unknown"; }
  return value === "granted" || value === "denied" ? value : "unknown";
}

function inferSource(): AnalyticsClientEvent["source"] {
  const url = new URL(window.location.href);
  const utmSource = (url.searchParams.get("utm_source") ?? "").toLowerCase();
  if (url.searchParams.has("table") || url.searchParams.get("source") === "qr") return "qr";
  if (url.searchParams.has("utm_campaign")) return "campaign";
  if (/instagram|facebook|tiktok|whatsapp|snapchat|x\.com|twitter/.test(utmSource)) return "social";
  if (url.searchParams.has("q") || url.searchParams.has("search")) return "search";
  const referrer = document.referrer;
  if (!referrer) return "direct";
  try {
    const referrerUrl = new URL(referrer);
    if (referrerUrl.hostname === window.location.hostname) return sessionState?.source ?? "marketplace";
    if (/instagram|facebook|tiktok|whatsapp|snapchat|x\.com|twitter/.test(referrerUrl.hostname)) return "social";
    return "external";
  } catch {
    return "unknown";
  }
}

function safeUtm(value: string | null) {
  const normalized = value?.trim().toLocaleLowerCase().slice(0, 60) ?? "";
  if (!normalized || /^[\d\s()+.-]+$/.test(normalized) || /@/.test(normalized) || !/^[a-z0-9._-]+$/.test(normalized)) return undefined;
  return normalized;
}

function getIdentity() {
  try {
  let visitorId = localStorage.getItem(VISITOR_KEY);
  const createdAt = Number(localStorage.getItem(VISITOR_CREATED_KEY));
  if (!visitorId || !/^[\da-f-]{36}$/i.test(visitorId) || !Number.isFinite(createdAt) || Date.now() - createdAt > 400 * 24 * 60 * 60_000) {
    visitorId = uuid();
    localStorage.setItem(VISITOR_KEY, visitorId);
    localStorage.setItem(VISITOR_CREATED_KEY, String(Date.now()));
    sessionStorage.removeItem("eats.analytics.impressions.v1");
    sessionStorage.removeItem("eats.analytics.marketplace-views.v1");
    seenImpressions.clear();
    seenMarketplaceViews.clear();
  }
  const now = Date.now();
  const stored = sessionStorage.getItem(SESSION_KEY);
  if (!sessionState && stored) {
    try {
      const parsed = JSON.parse(stored) as { id?: string; lastActivity?: number; source?: AnalyticsClientEvent["source"]; utmSource?: string; utmMedium?: string; utmCampaign?: string };
      if (parsed.id && /^[\da-f-]{36}$/i.test(parsed.id) && typeof parsed.lastActivity === "number" && now - parsed.lastActivity < SESSION_TIMEOUT_MS) {
        sessionState = { id: parsed.id, lastActivity: parsed.lastActivity, source: parsed.source ?? "unknown", utmSource: parsed.utmSource, utmMedium: parsed.utmMedium, utmCampaign: parsed.utmCampaign };
      }
    } catch { /* Start a fresh session when the stored value is malformed. */ }
  }
  if (!sessionState || now - sessionState.lastActivity >= SESSION_TIMEOUT_MS) sessionState = { id: uuid(), lastActivity: now, source: inferSource() };
  sessionState.lastActivity = now;
  const source = inferSource();
  if (source !== "direct" && source !== "unknown") sessionState.source = source;
  const url = new URL(window.location.href);
  sessionState.utmSource = safeUtm(url.searchParams.get("utm_source")) ?? sessionState.utmSource;
  sessionState.utmMedium = safeUtm(url.searchParams.get("utm_medium")) ?? sessionState.utmMedium;
  sessionState.utmCampaign = safeUtm(url.searchParams.get("utm_campaign")) ?? sessionState.utmCampaign;
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(sessionState));
  let campaignId: string | undefined;
  try {
    const touch = JSON.parse(sessionStorage.getItem(CAMPAIGN_KEY) ?? "null") as { campaignId?: string; sessionId?: string } | null;
    if (touch?.sessionId === sessionState.id && touch.campaignId && /^[\da-f-]{36}$/i.test(touch.campaignId)) campaignId = touch.campaignId;
    else if (touch) sessionStorage.removeItem(CAMPAIGN_KEY);
  } catch { /* Ignore malformed campaign attribution. */ }
  fallbackIdentity = null;
  const cacheId = customerCacheId();
  return { visitorId, sessionId: sessionState.id, source: sessionState.source, ...(cacheId ? { customerCacheId: cacheId } : {}), ...(sessionState.utmSource ? { utmSource: sessionState.utmSource } : {}), ...(sessionState.utmMedium ? { utmMedium: sessionState.utmMedium } : {}), ...(sessionState.utmCampaign ? { utmCampaign: sessionState.utmCampaign } : {}), ...(campaignId ? { campaignId } : {}) };
  } catch {
    // Analytics must never break storefront use when browser storage is unavailable.
    const now = Date.now();
    if (!fallbackIdentity || now - fallbackIdentity.lastActivity >= SESSION_TIMEOUT_MS) fallbackIdentity = { visitorId: fallbackIdentity?.visitorId ?? uuid(), sessionId: uuid(), lastActivity: now, source: inferSource() };
    fallbackIdentity.lastActivity = now;
    const cacheId = customerCacheId();
    return { visitorId: fallbackIdentity.visitorId, sessionId: fallbackIdentity.sessionId, source: fallbackIdentity.source, ...(cacheId ? { customerCacheId: cacheId } : {}) };
  }
}

export function getAnalyticsContext() {
  if (typeof window === "undefined" || !analyticsEnabled || !hasConsent()) return null;
  return getIdentity();
}

export function setCampaignAttribution(campaignId: string) {
  if (typeof window === "undefined" || !analyticsEnabled || !hasConsent() || !/^[\da-f-]{36}$/i.test(campaignId)) return;
  const identity = getIdentity();
  try {
    sessionStorage.setItem(CAMPAIGN_KEY, JSON.stringify({ campaignId, sessionId: identity.sessionId }));
    if (sessionState) sessionState.source = "campaign";
    if (sessionState) sessionStorage.setItem(SESSION_KEY, JSON.stringify(sessionState));
  } catch { /* Campaign attribution is optional and must not block navigation. */ }
}

export function trackSearchPerformed(citySlug: string, query: string, resultCount: number) {
  if (typeof window === "undefined" || !analyticsEnabled || !hasConsent()) return;
  getIdentity();
  if (sessionState) {
    sessionState.source = "search";
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(sessionState));
  }
  trackAnalyticsEvent({ type: "search_performed", citySlug, query, resultCount });
}

function scheduleFlush() {
  if (queue.length >= MAX_BATCH_SIZE) {
    void flushAnalyticsEvents();
    return;
  }
  if (flushTimer) return;
  flushTimer = setTimeout(() => { flushTimer = null; void flushAnalyticsEvents(); }, FLUSH_AFTER_MS);
}

export function trackAnalyticsEvent(input: TrackInput) {
  if (typeof window === "undefined" || !analyticsEnabled || !hasConsent()) return;
  const identity = getIdentity();
  if (input.type === "marketplace_view") {
    const dedupeKey = `${identity.sessionId}:${input.citySlug}`;
    if (seenMarketplaceViews.has(dedupeKey)) return;
    try {
      const persisted = JSON.parse(sessionStorage.getItem("eats.analytics.marketplace-views.v1") ?? "[]") as string[];
      if (persisted.includes(dedupeKey)) return;
      sessionStorage.setItem("eats.analytics.marketplace-views.v1", JSON.stringify([...persisted.slice(-199), dedupeKey]));
    } catch { /* In-memory de-duplication remains available if sessionStorage is blocked. */ }
    seenMarketplaceViews.add(dedupeKey);
  }
  if (input.type.endsWith("impression")) {
    const dimensions = ["restaurantId" in input ? input.restaurantId : "", "itemId" in input ? input.itemId : "", "campaignId" in input ? input.campaignId : ""].join(":");
    const dedupeKey = `${identity.sessionId}:${input.type}:${input.citySlug}:${dimensions}`;
    if (seenImpressions.has(dedupeKey)) return;
    try {
      const persisted = JSON.parse(sessionStorage.getItem("eats.analytics.impressions.v1") ?? "[]") as string[];
      if (persisted.includes(dedupeKey)) return;
      sessionStorage.setItem("eats.analytics.impressions.v1", JSON.stringify([...persisted.slice(-199), dedupeKey]));
    } catch { /* In-memory de-duplication remains available if sessionStorage is blocked. */ }
    seenImpressions.add(dedupeKey);
  }
  let event: AnalyticsClientEvent;
  try {
    event = { ...identity, ...input, eventId: uuid() } as AnalyticsClientEvent;
    if (event.type === "search_performed") {
      const query = normalizeSearchQuery(event.query);
      if (!query) return;
      event = { ...event, query };
    }
  } catch {
    return;
  }
  queue.push(event);
  scheduleFlush();
}

export async function flushAnalyticsEvents() {
  if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
  if (!queue.length || !analyticsEnabled || !hasConsent()) return;
  const batch = queue.splice(0, MAX_BATCH_SIZE);
  const body = JSON.stringify({ events: batch });
  try {
    const sent = navigator.sendBeacon?.(ENDPOINT, new Blob([body], { type: "application/json" })) ?? false;
    if (!sent) {
      const response = await fetch(ENDPOINT, { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true, credentials: "same-origin" });
      if (!response.ok) queue = [...batch, ...queue].slice(-MAX_BATCH_SIZE * 2);
    }
  } catch {
    queue = [...batch, ...queue].slice(-MAX_BATCH_SIZE * 2);
  }
  if (queue.length) scheduleFlush();
}

function isActive() {
  return document.visibilityState === "visible" && document.hasFocus();
}

function accumulateEngagement() {
  const now = Date.now();
  if (engagementStartedAt && engagementWasActive) engagementTotalMs += Math.max(0, Math.min(now - engagementStartedAt, 30_000));
  engagementWasActive = isActive();
  engagementStartedAt = engagementWasActive ? now : 0;
}

export function startAnalyticsActivity(pathname: string, restaurantId?: string) {
  if (typeof window === "undefined" || !analyticsEnabled || !hasConsent()) return () => {};
  if (engagementPath && engagementPath !== pathname) flushEngagement();
  engagementPath = pathname;
  engagementRestaurantId = restaurantId;
  if (engagementTimer) clearInterval(engagementTimer);
  engagementTimer = setInterval(accumulateEngagement, 15_000);
  if (!activityListening) {
    activityListening = true;
    document.addEventListener("visibilitychange", accumulateEngagement);
    window.addEventListener("focus", accumulateEngagement);
    window.addEventListener("blur", accumulateEngagement);
    window.addEventListener("pagehide", () => { accumulateEngagement(); flushEngagement(); void flushAnalyticsEvents(); });
    document.addEventListener("pointerdown", () => { if (isActive()) { engagementStartedAt = Date.now(); engagementWasActive = true; } }, { passive: true });
  }
  if (!engagementStartedAt && isActive()) engagementStartedAt = Date.now();
  return () => {
    if (engagementPath !== pathname) return;
    flushEngagement(restaurantId);
    engagementPath = "";
    engagementRestaurantId = undefined;
    if (engagementTimer) clearInterval(engagementTimer);
    engagementTimer = null;
  };
}

export function flushEngagement(restaurantId = engagementRestaurantId) {
  accumulateEngagement();
  const seconds = Math.floor(engagementTotalMs / 1000);
  if (seconds > 0) {
    const segments = engagementPath.split("/").filter(Boolean);
    const citySlug = segments[0];
    if (citySlug) trackAnalyticsEvent({ type: "engagement_summary", citySlug, ...(restaurantId ? { restaurantId } : {}), engagedSeconds: Math.min(seconds, 1800) });
  }
  engagementTotalMs = 0;
  engagementStartedAt = isActive() ? Date.now() : 0;
}

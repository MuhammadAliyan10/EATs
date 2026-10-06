import { ingestAnalyticsBatch, isAnalyticsBot } from "@/server/analytics/ingest";
import { consumePublicAttemptDecision } from "@/lib/auth/rate-limit";
import { readLimitedBody } from "@/lib/http/read-limited-body";

export const runtime = "nodejs";
const MAX_BODY_BYTES = 24 * 1024;

export async function POST(request: Request) {
  if (process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_ANALYTICS_ENABLED === "false") return new Response(null, { status: 204 });
  const startedAt = performance.now();
  const origin = request.headers.get("origin");
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite === "cross-site" || !origin || !request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return new Response(null, { status: 204 });
  try {
    if (new URL(origin).host !== new URL(request.url).host) return new Response(null, { status: 204 });
  } catch {
    return new Response(null, { status: 204 });
  }
  const userAgent = request.headers.get("user-agent") ?? "";
  if (isAnalyticsBot(userAgent, request.headers)) return new Response(null, { status: 204 });
  try {
    const rateLimit = await consumePublicAttemptDecision("analytics");
    if (!rateLimit.allowed) return new Response(null, {
      status: 429,
      headers: { "Retry-After": String(rateLimit.retryAfterSeconds), "Cache-Control": "no-store" },
    });
    const body = await readLimitedBody(request, MAX_BODY_BYTES);
    if (!body.ok) return new Response(null, { status: body.reason === "too-large" ? 413 : 400 });
    let payload: unknown;
    try { payload = JSON.parse(body.text) as unknown; } catch { return new Response(null, { status: 400 }); }
    const result = await ingestAnalyticsBatch(payload, userAgent);
    const durationMs = Math.round(performance.now() - startedAt);
    if (durationMs > 500) console.warn(`[analytics] ingestion duration ${durationMs}ms; accepted=${result.accepted}`);
    return new Response(null, { status: 204 });
  } catch {
    console.error("[analytics] batch ingestion failed");
    return new Response(null, { status: 503 });
  }
}

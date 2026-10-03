import { ingestAnalyticsBatch, isAnalyticsBot } from "@/server/analytics/ingest";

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
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > MAX_BODY_BYTES) return new Response(null, { status: 413 });

  try {
    const body = await request.text();
    if (new TextEncoder().encode(body).byteLength > MAX_BODY_BYTES) return new Response(null, { status: 413 });
    const result = await ingestAnalyticsBatch(JSON.parse(body) as unknown, userAgent);
    const durationMs = Math.round(performance.now() - startedAt);
    if (durationMs > 500) console.warn(`[analytics] ingestion duration ${durationMs}ms; accepted=${result.accepted}`);
    return new Response(null, { status: 204 });
  } catch (error) {
    console.error("[analytics] batch ingestion failed", error instanceof Error ? error.message : "unknown error");
    // Analytics is best-effort. A failed event batch never becomes a customer-facing failure.
    return new Response(null, { status: 204 });
  }
}

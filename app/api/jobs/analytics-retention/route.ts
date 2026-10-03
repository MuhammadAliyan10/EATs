import { NextResponse } from "next/server";
import { verifySignatureAppRouter } from "@upstash/qstash/nextjs";
import { purgeExpiredAnalytics } from "@/server/analytics/retention";

export const dynamic = "force-dynamic";

async function handler() {
  const start = Date.now();
  const deleted = await purgeExpiredAnalytics();
  console.info("[analytics-retention] completed", { ...deleted, durationMs: Date.now() - start });
  return NextResponse.json({ ok: true, deleted, durationMs: Date.now() - start });
}

export const POST = verifySignatureAppRouter(handler);

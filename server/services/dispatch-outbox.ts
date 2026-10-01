import { Client } from "@upstash/qstash";

/** Coalesced durable wake-up; PostgreSQL remains the source of pending work. */
export async function dispatchOutbox(restaurantId: string, continuationKey?: string, delaySeconds?: number) {
  const token = process.env.QSTASH_TOKEN;
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null);
  if (!token || !baseUrl) throw new Error("Outbox dispatcher is not configured.");
  const key = continuationKey ?? String(Math.floor(Date.now() / 15_000));
  await new Client({ token }).publishJSON({
    url: `${baseUrl.replace(/\/$/, "")}/api/jobs/process-outbox`,
    body: { trigger: "outbox_pending", restaurantId },
    deduplicationId: `outbox-${restaurantId}-${key}`,
    ...(delaySeconds && delaySeconds > 0 ? { delay: delaySeconds } : {}),
  });
}

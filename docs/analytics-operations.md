# Eats analytics operations

## Environment and rollout

- Set `ANALYTICS_HASH_SECRET` to a dedicated random secret of at least 32 characters. `JWT_SECRET` is accepted as a compatibility fallback, but a separate analytics key is preferred because it can be rotated independently.
- Set `NEXT_PUBLIC_ANALYTICS_ENABLED=false` to disable collection. Collection is production-only.
- Set `NEXT_PUBLIC_ANALYTICS_REQUIRE_CONSENT=true` where deployment policy requires opt-in. The UI only emits events after consent is granted.
- Apply the generated Drizzle migrations through the normal deployment migration job before enabling collection. The code does not apply migrations at runtime.

## Retention schedule

`POST /api/jobs/analytics-retention` runs the retention cleanup and requires a valid QStash signature. Configure one daily QStash schedule against the production URL after deployment. This repository defines the verified endpoint but does not create a schedule in an external QStash account.

Retention windows:

- Raw search events: 30 days.
- Other raw events: 90 days.
- Search-query aggregates: 30 days.
- Other daily aggregates, daily pseudonymous identities, and visitor hashes: 400 days.

The QStash signing keys are the existing `QSTASH_CURRENT_SIGNING_KEY` and `QSTASH_NEXT_SIGNING_KEY` settings in `.env.example`.

## Reporting definitions

- Sessions expire after 30 minutes of inactivity.
- Browser device class comes from a transient user-agent classification; full user-agent strings are not persisted.
- Visit-to-order conversion is authoritative order creations divided by restaurant page visits.
- Item conversion is ordered quantity divided by item views and only ranked after five item views.
- GMV is the sum of order totals excluding rejected, cancelled, and waste orders. It is an operational order value, not net revenue or paid revenue.
- Returning visitors are visitors in the selected period who also have an event in the preceding 400 days.
- Search-to-visit is reported as attributed visit and search counts, not as a click rate, because the current event model does not establish a unique search-result click event.

## Operational limits

The event endpoint is best-effort and batches up to 20 events or flushes after eight seconds. A failed analytics write does not fail a customer request. Keep a deployment-level request rate limit on `/api/analytics/events`; the application intentionally does not persist IP addresses for rate limiting. Retention scheduling, database migrations, deployment rate limiting, and production query/latency measurement require deployment account access and cannot be completed from local code alone.

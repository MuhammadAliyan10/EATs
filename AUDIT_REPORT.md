# Codebase Audit Report

**Project:** Eats restaurant ordering and operations platform
**Review date:** 2026-09-29
**Review type:** Static code review of the checked-out repository; no production environment, database, deployment settings, or live integrations were accessed.

## Executive assessment

This is an ambitious, feature-rich app with a real product surface: public restaurant discovery and ordering, kitchen/waiter/rider workflows, tenant administration, finance, inventory, WhatsApp ordering, and platform administration. The project has a useful foundation in TypeScript, Drizzle, Zod, signed JWT cookies, password hashing, database-backed catalog pricing, an order state machine, and QStash-signed worker routes.

My honest assessment is that it looks like a capable product prototype moving toward production, but I would **not yet trust it with multiple independent restaurants' customer and financial data**. The most urgent problems are inconsistent tenant boundaries and authorization at server-action boundaries, plus webhook signature validation that fails open. These are fixable, but they deserve attention before adding more features or onboarding tenants.

### Severity overview

| Priority | Count | Meaning |
|---|---:|---|
| Critical | 0 confirmed | No confirmed unauthenticated remote code execution or equivalent found in this static pass. |
| High | 5 | Plausible unauthorized access, cross-tenant exposure, or operational integrity risk. |
| Medium | 5 | Meaningful hardening, reliability, or product-quality gaps. |

## High priority findings

### H1. WhatsApp webhook authentication is optional in practice

**Evidence:** [`app/api/whatsapp/webhook/route.ts:27`](app/api/whatsapp/webhook/route.ts:27)

The POST handler checks the Meta signature only when both `WHATSAPP_APP_SECRET` and the signature header are truthy. If the secret is missing, or a caller omits the signature header, the request continues into JSON parsing and message ingestion. The comment says validation is conditional, and the control flow confirms that unsigned requests are accepted. This can let an outside caller enqueue forged inbound messages and drive WhatsApp processing/API costs.

**Fix:** Reject requests if the secret or signature is missing, compare signatures with a timing-safe comparison, validate the expected body shape, and fail startup/deployment health checks when the secret is unset.

### H2. Tenant boundaries are not applied consistently to customer and rider data

**Evidence:** [`server/actions/customers.ts:8`](server/actions/customers.ts:8), [`server/actions/customers.ts:35`](server/actions/customers.ts:35), [`server/actions/riders.ts:10`](server/actions/riders.ts:10), [`server/actions/riders.ts:58`](server/actions/riders.ts:58)

The customer query filters only on `role = customer`, so an authorized tenant manager can read customer names, emails, phone numbers, order counts, and lifetime spend across all restaurants. Customer activation changes accept any user ID. Rider queries and rider cash settlement also omit the session restaurant filter; settlement updates every matching rider order regardless of tenant. `updateRiderStatus` and `toggleRiderActive` accept arbitrary user IDs without tenant ownership checks.

**Fix:** Add tenant predicates to every read and mutation and verify the target user/order belongs to the caller's restaurant. Add tests that create two tenants and attempt cross-tenant reads and updates.

### H3. Revocation checks are claimed but are not part of the common authorization path

**Evidence:** [`lib/auth/session.ts:99`](lib/auth/session.ts:99), [`proxy.ts:40`](proxy.ts:40), [`lib/auth/verify-session.ts:12`](lib/auth/verify-session.ts:12), [`app/admin/layout.tsx:6`](app/admin/layout.tsx:6)

`requireRole` reads and trusts the signed token but does not query `sessionVersion` or `isActive`. Its comment says Proxy performs the DB check, but `proxy.ts` only verifies the JWT signature and role. The DB-backed helper exists, but is used selectively; the admin layout itself calls `getSession`. As a result, deactivating a user or incrementing their session version does not reliably revoke their access to server actions until token expiry (seven days), and route protection is inconsistent.

**Fix:** Enforce active-user/session-version verification within a shared server-side authorization guard used by every protected action, or use a carefully designed short-lived session/revocation strategy. Do not rely on Proxy as the sole authorization layer; Next.js's installed Proxy guide explicitly frames it as an optimistic check.

### H4. Inventory mutations are authorized with read permission

**Evidence:** [`server/actions/inventory.ts:26`](server/actions/inventory.ts:26), [`server/actions/inventory.ts:63`](server/actions/inventory.ts:63), [`server/actions/inventory.ts:94`](server/actions/inventory.ts:94)

Create/update, stock adjustment, and deletion all call `requireManagerPermission("inventory", "read")`. A manager granted read-only inventory access can therefore change stock and delete inventory records. In contrast, the neighboring inventory read function correctly uses `read`; mutation functions should require `create`, `update`, and `delete` as appropriate.

**Fix:** Use operation-specific permissions, validate inputs on the server, and retain the existing tenant predicate on every mutation.

### H5. Store settings use a global key space, so tenant settings can collide or overwrite each other

**Evidence:** [`server/actions/settings.ts:31`](server/actions/settings.ts:31), [`server/actions/settings.ts:62`](server/actions/settings.ts:62), [`server/actions/settings.ts:76`](server/actions/settings.ts:76)

Store status and bulk setting reads/writes locate rows by `key` only, despite each row carrying a `restaurantId`. A manager from one restaurant may update another tenant's existing setting with the same key; `getAllSettings` returns all settings without authentication or tenant filtering. The current storefront cache is also a single global `store-status` cache entry. This design is unsafe as soon as more than one tenant uses the app and may expose settings that were not intended to be public.

**Fix:** Scope lookup, upsert, cache tags, and invalidation by restaurant ID. Require authorization for admin settings reads; expose a separate explicit allowlist for public settings.

## Medium priority findings

### M1. Checkout trusts client-selected catalog IDs and accepts incompletely validated cart data

**Evidence:** [`server/actions/checkout.ts:43`](server/actions/checkout.ts:43), [`server/actions/checkout.ts:64`](server/actions/checkout.ts:64), [`server/actions/checkout.ts:200`](server/actions/checkout.ts:200), [`lib/validations/checkout.ts:3`](lib/validations/checkout.ts:3)

Prices are recalculated from the database, which is a good safeguard, but catalog and deal lookups are not constrained by restaurant ID, deals are fetched by name without checking active status, and the server does not validate the full `cartItems` shape, positive bounded quantities, or that add-ons/variants are currently available. This makes cross-tenant catalog references possible and gives malformed requests room to create incorrect orders or excessive work. The order itself is assigned to the single `STORE_CONSTANTS.RESTAURANT_ID`, so current multi-tenant behavior is incomplete rather than tenant-routed.

**Fix:** Validate a strict cart schema, cap line count and quantity, resolve catalog entries against the restaurant derived from trusted route/context, require active/available records, and look deals up by ID plus restaurant rather than mutable display name.

### M2. Presigned uploads do not enforce the stated size limit and are available to any restaurant session

**Evidence:** [`server/actions/upload.ts:8`](server/actions/upload.ts:8), [`server/actions/upload.ts:14`](server/actions/upload.ts:14), [`server/actions/upload.ts:28`](server/actions/upload.ts:28)

The 1 MB check validates a caller-supplied `fileSize` parameter, not the bytes uploaded to object storage. A caller can request a URL while claiming a small size and upload a larger object. The action also checks only for a session with `restaurantId`, not a menu-management permission, and the filename is only whitespace-normalized.

**Fix:** Restrict the action to authorized menu editors; enforce content length using an upload policy or server-mediated upload; generate the object key server-side from a UUID; and inspect actual content type before making assets public.

### M3. Login and public mutation endpoints have no visible abuse controls

**Evidence:** [`server/actions/auth.ts:26`](server/actions/auth.ts:26), [`server/actions/auth.ts:124`](server/actions/auth.ts:124), [`lib/validations/auth.ts:3`](lib/validations/auth.ts:3), [`server/actions/checkout.ts:15`](server/actions/checkout.ts:15)

I found no rate limiter in the staff/platform login or public checkout paths. The login schema accepts six-character passwords, while the super-admin UI asks for eight characters when creating users; that policy mismatch weakens the effective minimum. Public checkout, reviews, and paid OCR processing are also candidates for automated abuse. No action-level rate limiting was evident in the reviewed paths.

**Fix:** Add IP/account-aware throttling and progressive delays to login, protect expensive endpoints, align password policy at creation and login, and alert on repeated failures.

### M4. Coupon limits and order creation are not one atomic operation

**Evidence:** [`server/actions/checkout.ts:228`](server/actions/checkout.ts:228), [`server/actions/checkout.ts:272`](server/actions/checkout.ts:272), [`server/actions/coupons.ts:84`](server/actions/coupons.ts:84)

Order plus order items are transactional, but coupon usage increments afterward in a separate read-then-write. Concurrent orders can exceed `maxUses`, and a successful order can survive a failed usage increment. The increment itself can overwrite a concurrent increment because it writes a value calculated from an earlier read.

**Fix:** Reserve/consume coupon capacity with a conditional atomic database update in the same transaction as order creation.

### M5. Operational visibility and automated verification are thin

**Evidence:** [`package.json:5`](package.json:5)

The package scripts expose lint and build but no test, type-check, or CI workflow was found in the repository scan. Errors are mostly written with `console.error`; there is no evident structured request correlation, alerting, or audit trail for important stock changes. `server/actions/inventory.ts:81` explicitly leaves stock adjustment audit logging as a future comment. This will make production incidents and financial disputes harder to investigate.

**Fix:** Add targeted authorization/tenant-isolation and order-pricing tests first, run type-check/build in CI, and log actor, tenant, before/after values, and correlation IDs for sensitive operations.

## Performance and maintainability

- The app has useful tenant/status indexes and several explicit caches. The database pool is capped at eight connections in [`database/db.ts`](database/db.ts), a sensible guard for a small deployment, but serverless concurrency and Neon pooler configuration should be measured under real load.
- Live-order queries limit results to 100, but include nested items. Keep an eye on payload size and query plans as tenants grow.
- Public storefront cache helpers are a good start, but cache keys/tags need tenant scoping to avoid stale or shared data in a multi-tenant deployment.
- The UI surface is very broad. The client bundle and hydration cost could be significant in admin dashboards with charting, maps, drag-and-drop, and animation dependencies. Measure route-level bundle size and Core Web Vitals before optimizing speculatively.
- The README describes `hooks/`, `services/`, and other architecture directories that are not present in the repository, and it still calls the product a “front-end repository” despite extensive server and database code. Updating it would help new contributors understand the actual system.
- There are many `any` annotations and large action modules. This is not by itself a vulnerability, but it reduces the compiler's ability to catch mistakes at precisely the authorization/data boundaries that need the strongest guarantees.

## Product and feature opinion

The feature breadth is impressive for a small codebase. It already represents real workflows rather than a simple marketing site, especially the order operations, register/settlement, staff permissions, inventory, tenant analytics, and WhatsApp queue. Several engineering choices show good instincts: password hashes use bcrypt, session cookies are HTTP-only and SameSite=Lax, worker endpoints use QStash signature verification, checkout prices are mostly resolved server-side, and order rows/items are inserted transactionally.

The product's main weakness is consistency. It presents multi-tenant concepts, fine-grained permissions, session revocation, auditability, and robust queueing, but some code paths bypass those guarantees. I would focus the next engineering cycle on making the trust boundaries uniform before expanding the feature set.

## Recommended order of work

1. Make the WhatsApp webhook fail closed and add request shape validation.
2. Perform a tenant-isolation pass across every server action; start with customers, riders, settings, orders, coupons, deals, and staff IDs.
3. Centralize authorization so every mutation checks both role/permission and current user status/session version.
4. Correct inventory permissions and add audit logging for finance, inventory, and account changes.
5. Add schema validation, rate limits, and atomic idempotency/coupon handling to public order flows.
6. Add tests around tenant boundaries, permission matrices, checkout pricing, duplicate delivery, and webhook signature behavior.

## Scope and limitations

This report is based on static inspection. I did not run tests, lint, a production build, dependency audit, database migrations, or live security scans. I did not inspect the contents of `.env`. Findings are based on source behavior and should be confirmed against actual deployed configuration and schema state before treating absent runtime controls as definitively absent.

## Admin and super-admin remediation update

After the initial audit, I applied fixes limited to admin/super-admin workflows and shared authorization they depend on. These changes cover server-side session revocation (including suspended tenants), login throttling, staff and platform account revocation on role/status changes, tenant-scoped settings and dashboard analytics/cache keys, a tenant-scoped exceptions log, operation-specific permission checks, server-side validation for admin mutations, safer finance/register/settlement transitions, protected activity logging, and upload/OCR authorization. Admins can now configure timezone-aware weekly hours and holiday closures, temporarily pause orders with automatic resume, export filtered order reports, and respond to customer reviews. Super-admins get tenant setup-readiness signals and reason-captured, audited, visibly flagged support impersonation. Platform user removal is now reversible deactivation. The normal admin settings use a tenant-scoped table; the legacy `store_settings` table shape used by WhatsApp is preserved by the migrations.

The initial audit findings remain a record of what was found before remediation, not a current open-issues list. Checkout pricing/idempotency, tracking, waiter and rider-app findings were not comprehensively changed, and the WhatsApp webhook finding is unchanged. I did not add external-payment refund processing or ingredient-level food costing: those depend on payment-provider contracts and restaurant-specific recipe data and would be misleading to simulate. The admin deal form now uses an explicit form type, platform account creation enforces the same 12-character minimum as the server, and settlement ledger, balance, and audit record commit atomically. Type checking and `git diff --check` are run for this implementation; tests and migrations are not run. Apply migrations `0049` through `0052` using the normal deployment process before relying on the auth throttling, tenant settings, review-response fields, and stricter RBAC default.

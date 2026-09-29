# Admin Orders Audit

**Scope:** `/admin/orders` and directly connected flows: live-order retrieval, status and payment mutations, manual order creation/editing, table transfer, item voiding, order history, role/session data, and the order schema. WhatsApp order handling is excluded.

**Audit date:** 2026-09-29
**Method:** Read-only source review. No code changes, load tests, database inspection, or production traffic measurements were performed. Findings below are based on the repository code; runtime impact should be confirmed in a representative staging environment.

> **Implementation status:** This audit records the pre-fix state. The directly related order flow findings have since been addressed in the current working tree; consult the code diff for the implementation. TypeScript passes. The production build compiles and type-checks, but static generation currently fails on the storefront homepage because its database query cannot connect in this environment. No production database was changed.

## Executive assessment

The orders area has useful foundations: most order-level writes use tenant scoping and an `orderVersion` concurrency check; manual-order pricing for regular menu items is recomputed from the database; order creation writes the order and its items in a transaction; and order history is tenant-scoped and paginated.

It is **not ready to be treated as a dependable, multi-tenant operational source of truth yet**. The most urgent issues are server actions that can mutate records without verifying tenant ownership, manual order creation that trusts deal prices and does not scope catalog/shift reads to the session restaurant, and order states/actions that can disappear from or diverge from the board. Several mutations also resolve with `success: false`, which the client treats as successful completion.

The board’s polling and 100-order cap are reasonable initial choices for a small restaurant, but the cap can hide active work and the shared polling/cache design weakens the intended idle-load reduction. I found structural performance risks, but cannot quantify their effect without production-like profiling.

## Prioritized findings

### P1 — Fix before relying on this for production operations

#### 1. Manual order creation does not consistently enforce tenant ownership or trusted pricing

In `server/actions/live-orders.ts`, `createManualOrder`:

- The open-register-shift lookup filters only by status, not by `session.restaurantId`. An open shift belonging to another restaurant can satisfy the gate.
- Menu items, variants, and add-ons are fetched by submitted IDs without a restaurant predicate. A server action is a public request boundary; UI filtering does not establish ownership.
- Deal lines are identified by a client-controlled `deal-...` string. The code accepts the submitted deal name and unit price rather than loading the deal and validating its restaurant, active window, availability, price, and selected items on the server. A caller can forge a deal or its price.
- Submitted variant/add-on IDs are searched across the requested items’ combined result sets, rather than proving that each selected variant/add-on belongs to that particular menu item. Missing IDs are silently ignored in some cases.
- Submitted table and waiter IDs are not revalidated against the active restaurant before order creation.
- `users.phone` is globally unique (`database/schema.ts`). Customer upsert conflicts on phone and returns the existing user even if it belongs to a different restaurant. This can associate an order with another tenant’s customer record.

**Impact:** tenant data can be referenced across restaurants, order totals can be forged for deals, and restaurant policy checks can be bypassed. This is the highest-risk area in this audit.

**Direction:** derive all prices, deal contents, and associations on the server. Every lookup and write should be constrained by the verified restaurant; validate item-to-variant/add-on/deal relationships and ensure customer identity semantics are intentionally global or tenant-specific. Scope the open shift to the tenant.

#### 2. Item status action updates by item ID alone

`updateOrderItemStatus(itemId, newStatus)` requires the general order-update permission but updates `order_items` using only the submitted item ID. It does not join/check the owning order’s restaurant, validate the runtime status, apply the order/item state rules, or bump the parent order’s version.

**Impact:** a permitted user who obtains another tenant’s item ID can change its status; normal board concurrency/history can miss the change.

**Direction:** load/lock the parent order under the session tenant, validate the allowed transition and runtime input, then write status and audit/history in one transaction. If this action is unused, remove it rather than leaving an exposed alternate write path.

#### 3. Table transfer has no tenant, order-version, or operational checks

`server/actions/tables.ts:transferTable` loads the target table by ID alone, then updates the order by ID alone. It does not check that either record belongs to the caller’s restaurant, that the order is dine-in and active, that the target table is active/available, or that the submitted order version is current. It does not verify an affected row.

**Impact:** cross-restaurant table assignment/order mutation and lost updates; two open orders may end up assigned to the same table.

**Direction:** validate tenant ownership for both records, order type/status/version, and table availability within a transaction. Use a database-safe occupancy rule if concurrent transfers are possible, and return a typed conflict when the table/order changed.

#### 4. The server trusts client-side order state for some transitions and does not consistently record status history

Most order status changes use `updateLiveOrderStatus` with a version check and a transition helper, which is a good baseline. However, `updateOrderItemStatus` bypasses parent state/version checks; the add-items flow can move an order directly to `approved` based on a category-name heuristic; and status-changing paths do not appear to consistently write `order_status_history` (the add-items special case does write it).

The archive action is intended for delivered orders in the UI, but its server boundary should independently enforce that status. Payment marking should likewise reject invalid terminal/already-paid states. These restrictions must live in actions, not only in rendered controls.

**Impact:** board state, receipts, history, and concurrent staff actions can disagree; direct server-action calls can reach states unavailable through the UI.

**Direction:** establish one authoritative server-side state transition path for order and item states, including audit-history writes and version handling. Define allowed payment/archive operations explicitly and enforce them in the action.

#### 5. `delayed` orders are fetched but have no board column

The live-orders query includes all nonterminal statuses, including `delayed`. The admin columns omit `delayed`; kitchen columns omit it too. Consequently, a delayed order can be returned by the server but not appear in any visible column. The card has a delayed-specific next-status branch, but an order already in this state cannot be reached through the board.

**Impact:** a live order may be operationally invisible and un-actionable.

**Direction:** add an explicit delayed/needs-attention view with a clear recovery action, or deliberately map delayed orders into a visible column with a visible delay indicator. Cover every enum state in a board-state mapping.

#### 6. Client treats structured action failures as success in several mutations

Several card mutations call actions that return `{ success: false, error/message }` instead of throwing, but the client relies on React Query’s `onError`. React Query invokes `onSuccess` for any resolved promise, including a failure-shaped result. For table transfer, the client’s success handler invalidates and can show success without checking `res.success`. Other optimistic actions can close dialogs or remove cards, then silently revert after invalidation.

The item-void dialog collects a reason and an `isWaste` flag, but the call to `removeOrderItem` passes only order ID, version, and item ID. The server action deletes the item and does not persist the collected reason/waste data.

**Impact:** staff can be told an operation succeeded when it failed; void reason and waste accountability are lost.

**Direction:** use one consistent action result convention. Convert unsuccessful results into thrown/typed mutation errors before success handling, preserve the dialog on failure, and persist void reason/waste/audit information atomically. Avoid hard-deleting operational evidence when a void record is needed.

#### 7. Orders page derives role from a legacy cookie and defaults to admin

`app/admin/orders/page.tsx` reads `cc_admin_session` directly and falls back to `admin`. Current session management uses `cc_session` and has a server-side `getSession()` validation path. This page can therefore pass the wrong role to the board for valid manager sessions, and the fallback overstates privileges in the client UI.

**Impact:** role-specific actions, discount UX, and late-stage editing controls can be wrong or misleading. Most corresponding server actions have authorization checks, but UI role state should not be inferred from a stale cookie or defaulted to the highest privilege.

**Direction:** get the role from the canonical validated session helper and fail closed when no valid session exists. Treat client role only as presentation; enforce each action on the server.

#### 8. The live board silently truncates at 100 orders

`getLiveOrders` returns the newest 100 matching rows, without a cursor or overflow indicator. Search and type filtering are then performed client-side, so older active orders cannot be found through the board search. Under a burst, outage recovery, or long shift, old pending/in-progress orders can disappear from the operator’s view.

**Impact:** staff may miss work while assuming the board is complete.

**Direction:** either guarantee a small bounded active set with an explicit overflow/attention indicator and an “older active orders” path, or introduce cursor-based retrieval. Do not rely on client-side filtering to search beyond a server cap.

### P2 — High-value reliability and performance improvements

#### 9. Role/restaurant are absent from the shared React Query key

The board and sidebar share `["live-orders"]`; the key does not include restaurant or session identity. Server responses are tenant-scoped in most places, but a long-lived query client can briefly show cached data after account/restaurant context changes until refetch completes.

The sidebar also observes the same query without an explicit interval, while the board has adaptive polling. This makes polling behavior harder to reason about and can defeat the board’s intended idle interval depending on query observer behavior.

**Direction:** include tenant/session identity in the query key, clear sensitive caches on sign-out or tenant switch, and centralize the live-order query/polling policy so the sidebar only derives a count from the board cache.

#### 10. Board mutations optimistically replace or roll back the entire list

The status and card actions snapshot and replace the entire `live-orders` cache. Concurrent changes to different orders can overwrite one another during optimistic updates or rollback. Several optimistic handlers also assume a particular cached result shape through broad casts.

**Impact:** temporary stale or reverted cards during simultaneous staff use; increased debugging complexity.

**Direction:** use a shared, typed cache shape and patch only the affected order. On conflict/failure, invalidate/refetch that order/list and show the server’s conflict message. Keep optimistic behavior only for actions where rollback is reliable.

#### 11. New-order alerts are count-based and use inconsistent status definitions

Alerts compare counts rather than order IDs, so a new order arriving while another order leaves the counted status can produce no sound. Kitchen notification logic watches `preparing`, although newly accepted orders enter `approved`; admin notification logic watches `pending`, so manually created approved orders are not announced. Local storage is read in the state initializer during client rendering, which can cause server/client initial-state mismatch, and storage access is not protected from browser storage errors.

**Direction:** detect unseen order IDs/status transitions and choose notification rules by role and business flow. Initialize browser-only preferences after mount and handle unavailable storage.

#### 12. Manual-order schema allows unsafe numeric inputs and lacks idempotency

The server schema accepts fractional/very large quantities, negative delivery fees/discounts, and client fields that are not needed as trusted inputs. The order table has nonnegative database checks, but these do not replace request validation and can turn bad input into a generic database failure. The schema also has no clear upper bounds. The database supports an order idempotency key, but manual creation does not appear to use one; retries/double submissions can create duplicate orders. The order ID uses a short random suffix, so collisions are possible and should be handled with a retry or stronger identifier.

**Direction:** validate integer quantities and bounded money values, require discount to be within the subtotal and authorized role limit, reject malformed item relationships, disable duplicate submission, and use an idempotency key for retry-safe creation.

#### 13. Search updates the URL on every keystroke and searches only loaded orders

The search setter calls `router.replace` for each typed character. `useDeferredValue` delays local filtering but does not debounce URL navigation. This can create unnecessary router work and make typing feel less responsive. Combined with the server cap, it is also incomplete search.

**Direction:** debounce URL synchronization, keep immediate input state local, and search server-side if the result set is paginated.

#### 14. Order-card complexity multiplies per visible order

Each card owns several mutation hooks and substantial local/dialog state; manual-order dialogs are embedded in card actions. The manual dialog uses multiple `form.watch` subscriptions in its main component, so cart/field edits can rerender the full POS dialog. Query keys may deduplicate network requests, but each mounted observer/component still adds React state and render work.

**Impact:** likely render/memory overhead as visible order count grows; the current 100-order cap makes worst-case load plausible. This is a structural concern, not a measured performance defect.

**Direction:** profile with realistic order/item counts first. Then move shared mutations to the board, isolate detail/edit UI so it mounts only when opened, and use targeted `useWatch` subscriptions for individual POS sections. Avoid adding virtualization until profiling shows card DOM/render cost is a bottleneck.

#### 15. Polling makes order freshness bounded by 15–60 seconds

The board polls every 15 seconds when certain statuses are present and otherwise every 60 seconds; background polling is disabled. This is simple and avoids introducing real-time infrastructure, but it puts a hard upper bound on discovery latency while visible and can delay updates while a tab is in the background.

**Direction:** first make query ownership/polling consistent and measure database/query load. If operational latency requires faster updates at scale, add a supported server push mechanism only after the polling path and event authorization are sound.

#### 16. Item voiding and status history need stronger audit semantics

Item removal is destructive and the UI’s reason/waste values are discarded. For financial, inventory, and staff accountability, order changes should retain who changed what, when, and why. Status history exists in the schema, but it is not consistently used across transitions.

**Direction:** create durable void/correction events and consistently write status history in the same transaction as the mutation. Keep customer receipts and totals derived from the resulting order state.

### P3 — Product completeness / fit and finish

#### 17. Operational exception paths need one clear home

The code has delivered orders visible for a short window and order history separately, but the delayed status has no board home, failed action states are not always surfaced, and the 100-row cap has no attention signal. Operators need a straightforward way to find late, stuck, unassigned, unpaid, and conflicted orders without relying on memory or dense terminology.

**Direction:** define a small “Needs attention” concept driven by concrete conditions (late ETA, no rider before dispatch, unpaid completion, stale status, failed mutation). Keep the board language plain and avoid adding a broad rule engine.

#### 18. Board controls need consistent pending/disabled and mobile interaction behavior

Some card actions close the sheet immediately after requesting a mutation, and buttons do not all consistently disable while an action is pending. The entire card is draggable with interactive controls nested inside it; touch, keyboard, and focus behavior should be checked against actual devices and assistive technology.

**Direction:** use a visible drag handle, retain the details panel until a mutation succeeds, prevent duplicate actions, and verify keyboard/touch operation. Keep the large primary action easy to reach on narrow kitchen screens.

## Recommended order of work

1. Close tenant boundaries and server-side pricing/relationship validation in manual creation, item status updates, and table transfer.
2. Make every action enforce valid order/payment/item transitions, tenant ownership, version expectations, and durable history/audit writes.
3. Make every valid order state visible and give capped results an explicit overflow path.
4. Normalize action result handling so failure cannot trigger success UI; persist void reason/waste.
5. Fix role resolution and scope query keys/polling to the authenticated tenant.
6. Add request bounds and idempotent manual-order creation.
7. Profile realistic live-board volume, then reduce card/dialog render work and tune polling based on measured load.
8. Run a workflow-focused verification pass after fixes: duplicate submit/retry, two staff editing one order, cross-tenant IDs, every state transition, delayed order recovery, invalid deal/variant/add-on/table IDs, table contention, failed network response, and 100+ active orders.

## Positive foundations to preserve

- Most order mutations use a restaurant predicate and order-version comparison.
- Regular manual-order item prices are taken from the database rather than trusting the submitted unit price.
- Manual order and line creation use a transaction.
- Order history checks restaurant context, validates filters with Zod, and paginates results.
- The order schema has tenant/status/date indexes and nonnegative total/fee/discount checks.
- The live-order action projects only the fields needed by the board rather than returning every order column.

## Files reviewed

- `app/admin/orders/page.tsx`
- `components/features/admin/orders/kanban-board.tsx`
- `components/features/admin/orders/kanban-card.tsx`
- `components/features/admin/orders/manual-order-dialog.tsx`
- `components/features/admin/app-sidebar.tsx`
- `server/actions/live-orders.ts`
- `server/actions/tables.ts`
- `server/actions/order-history.ts`
- `database/schema.ts`
- Session/permission helpers and order-state logic referenced by these flows

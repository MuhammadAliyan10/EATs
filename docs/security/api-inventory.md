# API Boundary Inventory

Date: 2026-10-03. Static discovery was rerun after removing four unreferenced legacy actions. This is a complete boundary-name inventory, but classification and per-action control review are not complete; do not interpret a pending status as approved or safe.

## Counts

- Server Action exports: 196
- Route-handler methods: 8 across 7 route files
- Total inventoried boundaries: 204

## Route handlers

| Method and path | Class | Existing controls / review notes |
|---|---|---|
| `POST /api/analytics/events` | Public abuse-prone | Analytics ingestion; streamed 24 KiB cap; 600 requests/15 min/address; bodyless success and empty denial/error statuses |
| `POST /api/jobs/analytics-retention` | Internal QStash | Signature wrapper; retention job |
| `POST /api/jobs/keep-alive` | Internal QStash | Signature wrapper; database ping |
| `POST /api/jobs/process-outbox` | Internal QStash | Signature wrapper; bounded batch of 4; retries/dispatch |
| `POST /api/jobs/process-whatsapp` | Internal QStash | Signature wrapper; WhatsApp message processor |
| `POST /api/jobs/sweep-webhooks` | Internal QStash | Signature wrapper; retries up to 50 pending messages |
| `GET /api/whatsapp/webhook` | External provider verification | Meta challenge/token verification; fails 503 when verification secret is missing |
| `POST /api/whatsapp/webhook` | External signed webhook | Constant-time HMAC comparison; streamed 128 KiB cap; JSON/content-type/schema bounds; configured callback origin only; retries persisted idempotently |

## Server Actions

Server Actions are callable application boundaries, not conventional HTTP endpoints. Next.js owns their transport/status handling, so application error codes and expected failures must be returned as discriminated results or thrown in a way the caller handles; a custom HTTP status cannot be set from an action. Each exported action must still authenticate/authorize and validate all client-controlled input.

### PUBLIC READ (14; initial classification, reassessment pending)

| Action | Module | Review status |
|---|---|---|
| `getCityDealsPage` | `server/actions/city-deals.ts` | Pending per-action verification |
| `getCityDealsByIds` | `server/actions/city-deals.ts` | Pending per-action verification |
| `getCityDealsSmartOptions` | `server/actions/city-deals.ts` | Pending per-action verification |
| `getCityDealDetail` | `server/actions/city-deals.ts` | Pending per-action verification |
| `getMoreCityDealSlotChoices` | `server/actions/city-deals.ts` | Pending per-action verification |
| `getCityHomeLocationOrder` | `server/actions/city-home-location.ts` | Pending per-action verification |
| `getCityMenuPage` | `server/actions/city-menu.ts` | Pending per-action verification |
| `getCityMenuSmartOptions` | `server/actions/city-menu.ts` | Pending per-action verification |
| `getCityMenuTags` | `server/actions/city-menu.ts` | Pending per-action verification |
| `getCityMenuReviews` | `server/actions/city-menu.ts` | Pending per-action verification |
| `getCityMenuCustomization` | `server/actions/city-menu.ts` | Pending per-action verification |
| `getCrossSellDrinks` | `server/actions/cross-sell.ts` | Pending per-action verification |
| `loadRestaurantDirectory` | `server/actions/storefront-directory.ts` | Pending per-action verification |
| `getPublicStorefrontSettings` | `server/actions/storefront.ts` | Pending per-action verification |

### PUBLIC SENSITIVE / ABUSE-PRONE (13; initial classification, reassessment pending)

| Action | Module | Review status |
|---|---|---|
| `findCityByLocation` | `server/actions/storefront.ts` | Coordinate bounds + 60/15 min/address limiter added; no HTTP status (Server Action) |
| `loginStaff` | `server/actions/auth.ts` | Login limit retained; dummy bcrypt path and uniform inactive/invalid response added |
| `loginAdmin` | `server/actions/auth.ts` | Pending per-action verification |
| `loginPlatformAdmin` | `server/actions/auth.ts` | Login limit retained; dummy bcrypt path and uniform invalid response added |
| `submitOrder` | `server/actions/checkout.ts` | Existing strict schema + authoritative transaction/idempotency; 20/15 min/address limiter added |
| `searchCityHome` | `server/actions/city-home-search.ts` | Pending per-action verification |
| `validateCoupon` | `server/actions/coupons.ts` | Strict schema + 40/15 min/address limiter; authoritative checkout revalidation retained |
| `calculateCouponDiscount` | `server/actions/coupons.ts` | Strict shape; cart cap 100; calculation remains non-authoritative |
| `submitReview` | `server/actions/product.ts` | Strict input, active item/category/restaurant ownership, 5/15 min/address limiter |
| `getPublicCheckoutContext` | `server/actions/public-checkout.ts` | Strict top-level/route/QR schema + 60/15 min/address limiter; safe generic outage result |
| `getPublicDeliveryQuote` | `server/actions/public-checkout.ts` | Strict finite coordinate bounds + 60/15 min/address limiter; safe generic outage result |
| `getOrderTrackingStatus` | `server/actions/tracking.ts` | UUID opaque token + 30/15 min/address limiter; status history bounded |
| `getRecentOrderTrackingStatuses` | `server/actions/tracking.ts` | UUID list max 10 + 30/15 min/address limiter; status history bounded |

### AUTHENTICATED CUSTOMER / PORTAL (3)

| Action | Module | Review status |
|---|---|---|
| `getCurrentSession` | `server/actions/auth.ts` | Pending per-action verification |
| `logoutStaff` | `server/actions/auth.ts` | Pending per-action verification |
| `logoutAdmin` | `server/actions/auth.ts` | Pending per-action verification |

### RESTAURANT TENANT (113; initial classification, reassessment pending)

| Action | Module | Review status |
|---|---|---|
| `getPublicDeals` | `server/actions/deals.ts` | Tenant guard added; derives restaurant and requires orders:create |
| `getDealMenuOptions` | `server/actions/storefront.ts` | Tenant guard added; derives restaurant and requires menu:read; DTO minimized |
| `getActivityLogs` | `server/actions/activity.ts` | Pending per-action verification |
| `getRestaurantAnalytics` | `server/actions/analytics-reports.ts` | Pending per-action verification |
| `getCategoriesWithItemCount` | `server/actions/categories.ts` | Pending per-action verification |
| `upsertCategory` | `server/actions/categories.ts` | Pending per-action verification |
| `toggleCategoryStatus` | `server/actions/categories.ts` | Pending per-action verification |
| `deleteCategory` | `server/actions/categories.ts` | Pending per-action verification |
| `getReceiptSettings` | `server/actions/cms.ts` | Pending per-action verification |
| `updateReceiptSettings` | `server/actions/cms.ts` | Pending per-action verification |
| `listCoupons` | `server/actions/coupons.ts` | Pending per-action verification |
| `getCouponMenuItems` | `server/actions/coupons.ts` | Pending per-action verification |
| `createCoupon` | `server/actions/coupons.ts` | Pending per-action verification |
| `updateCoupon` | `server/actions/coupons.ts` | Pending per-action verification |
| `deleteCoupon` | `server/actions/coupons.ts` | Pending per-action verification |
| `getCustomers` | `server/actions/customers.ts` | Pending per-action verification |
| `setCustomerPhoneBlocked` | `server/actions/customers.ts` | Pending per-action verification |
| `getAllDeals` | `server/actions/deals.ts` | Pending per-action verification |
| `createDeal` | `server/actions/deals.ts` | Pending per-action verification |
| `updateDeal` | `server/actions/deals.ts` | Pending per-action verification |
| `deleteDeal` | `server/actions/deals.ts` | Pending per-action verification |
| `getFinancialSummary` | `server/actions/finance.ts` | Pending per-action verification |
| `getRegisterState` | `server/actions/finance.ts` | Pending per-action verification |
| `openRegister` | `server/actions/finance.ts` | Pending per-action verification |
| `closeRegister` | `server/actions/finance.ts` | Pending per-action verification |
| `getRegisterCloseData` | `server/actions/finance.ts` | Pending per-action verification |
| `markOrderPaid` | `server/actions/finance.ts` | Pending per-action verification |
| `getInventoryItems` | `server/actions/inventory.ts` | Pending per-action verification |
| `upsertInventoryItem` | `server/actions/inventory.ts` | Pending per-action verification |
| `adjustStockQuantity` | `server/actions/inventory.ts` | Pending per-action verification |
| `deleteInventoryItem` | `server/actions/inventory.ts` | Pending per-action verification |
| `restoreInventoryItem` | `server/actions/inventory.ts` | Pending per-action verification |
| `getInventoryTransactions` | `server/actions/inventory.ts` | Pending per-action verification |
| `getLiveOrders` | `server/actions/live-orders.ts` | Pending per-action verification |
| `updateLiveOrderStatus` | `server/actions/live-orders.ts` | Pending per-action verification |
| `archiveLiveOrder` | `server/actions/live-orders.ts` | Pending per-action verification |
| `updateOrderItemStatus` | `server/actions/live-orders.ts` | Pending per-action verification |
| `appendItemsToOrder` | `server/actions/live-orders.ts` | Pending per-action verification |
| `markOrderPaid` | `server/actions/live-orders.ts` | Pending per-action verification |
| `getAvailableRiders` | `server/actions/live-orders.ts` | Pending per-action verification |
| `assignRiderToOrder` | `server/actions/live-orders.ts` | Pending per-action verification |
| `getMenuForManualOrder` | `server/actions/live-orders.ts` | Pending per-action verification |
| `getStaffWaiters` | `server/actions/live-orders.ts` | Pending per-action verification |
| `createManualOrder` | `server/actions/live-orders.ts` | Pending per-action verification |
| `addItemsToExistingOrder` | `server/actions/live-orders.ts` | Pending per-action verification |
| `cancelLiveOrder` | `server/actions/live-orders.ts` | Pending per-action verification |
| `updateTableNumber` | `server/actions/live-orders.ts` | Pending per-action verification |
| `removeOrderItem` | `server/actions/live-orders.ts` | Pending per-action verification |
| `rejectLiveOrder` | `server/actions/live-orders.ts` | Pending per-action verification |
| `getMenuStats` | `server/actions/menu.ts` | Pending per-action verification |
| `getPaginatedMenu` | `server/actions/menu.ts` | Pending per-action verification |
| `upsertMenuItem` | `server/actions/menu.ts` | Pending per-action verification |
| `toggleItemAvailability` | `server/actions/menu.ts` | Pending per-action verification |
| `bulkToggleCategoryAvailability` | `server/actions/menu.ts` | Pending per-action verification |
| `deleteMenuItem` | `server/actions/menu.ts` | Pending per-action verification |
| `updateMenuItemPrice` | `server/actions/menu.ts` | Pending per-action verification |
| `getCategories` | `server/actions/menu.ts` | Pending per-action verification |
| `getPOSMenuData` | `server/actions/menu.ts` | Pending per-action verification |
| `processOCRReceipt` | `server/actions/ocr-inventory.ts` | Pending per-action verification |
| `commitInventoryInvoice` | `server/actions/ocr-inventory.ts` | Pending per-action verification |
| `getOrderHistory` | `server/actions/order-history.ts` | Pending per-action verification |
| `exportOrderHistoryCsv` | `server/actions/order-history.ts` | Pending per-action verification |
| `getOrderDetails` | `server/actions/order-history.ts` | Pending per-action verification |
| `markOrderPaidFromHistory` | `server/actions/order-history.ts` | Pending per-action verification |
| `getOutboxMessages` | `server/actions/outbox.ts` | Pending per-action verification |
| `retryMessage` | `server/actions/outbox.ts` | Pending per-action verification |
| `queueBroadcast` | `server/actions/outbox.ts` | Pending per-action verification |
| `getRestaurantReviews` | `server/actions/reviews.ts` | Pending per-action verification |
| `respondToReview` | `server/actions/reviews.ts` | Pending per-action verification |
| `getRiderActiveOrders` | `server/actions/rider.ts` | Pending per-action verification |
| `markOrderDelivered` | `server/actions/rider.ts` | Pending per-action verification |
| `getRiders` | `server/actions/riders.ts` | Pending per-action verification |
| `settleRiderCash` | `server/actions/riders.ts` | Pending per-action verification |
| `updateRiderStatus` | `server/actions/riders.ts` | Pending per-action verification |
| `toggleRiderActive` | `server/actions/riders.ts` | Pending per-action verification |
| `createRider` | `server/actions/riders.ts` | Pending per-action verification |
| `updateRider` | `server/actions/riders.ts` | Pending per-action verification |
| `removeRider` | `server/actions/riders.ts` | Pending per-action verification |
| `getStoreStatus` | `server/actions/settings.ts` | Authenticated admin/manager; derives restaurant from session |
| `toggleStoreStatus` | `server/actions/settings.ts` | Pending per-action verification |
| `pauseStoreFor` | `server/actions/settings.ts` | Pending per-action verification |
| `saveBusinessHours` | `server/actions/settings.ts` | Pending per-action verification |
| `getBusinessHours` | `server/actions/settings.ts` | Pending per-action verification |
| `getAllSettings` | `server/actions/settings.ts` | Pending per-action verification |
| `bulkUpdateSettings` | `server/actions/settings.ts` | Pending per-action verification |
| `updateRestaurantProfile` | `server/actions/settings.ts` | Pending per-action verification |
| `updateAdminProfile` | `server/actions/settings.ts` | Pending per-action verification |
| `changeAdminPassword` | `server/actions/settings.ts` | Pending per-action verification |
| `getShiftDetails` | `server/actions/shift-history.ts` | Pending per-action verification |
| `getCurrentShift` | `server/actions/shifts.ts` | Pending per-action verification |
| `openShift` | `server/actions/shifts.ts` | Pending per-action verification |
| `closeShift` | `server/actions/shifts.ts` | Pending per-action verification |
| `getStaff` | `server/actions/staff.ts` | Pending per-action verification |
| `toggleStaffStatus` | `server/actions/staff.ts` | Pending per-action verification |
| `createStaff` | `server/actions/staff.ts` | Pending per-action verification |
| `updateStaffPermissions` | `server/actions/staff.ts` | Pending per-action verification |
| `createRestaurantTableCategory` | `server/actions/tables.ts` | Pending per-action verification |
| `updateRestaurantTableCategory` | `server/actions/tables.ts` | Pending per-action verification |
| `deleteRestaurantTableCategory` | `server/actions/tables.ts` | Pending per-action verification |
| `deleteRestaurantTable` | `server/actions/tables.ts` | Pending per-action verification |
| `getRestaurantTables` | `server/actions/tables.ts` | Pending per-action verification |
| `saveRestaurantTable` | `server/actions/tables.ts` | Pending per-action verification |
| `getOrCreateTableQrLink` | `server/actions/tables.ts` | Pending per-action verification |
| `regenerateTableQrLink` | `server/actions/tables.ts` | Pending per-action verification |
| `getTablesWithStatus` | `server/actions/tables.ts` | Pending per-action verification |
| `transferTable` | `server/actions/tables.ts` | Pending per-action verification |
| `seedTables` | `server/actions/tables.ts` | Pending per-action verification |
| `getPresignedUploadUrl` | `server/actions/upload.ts` | Pending per-action verification |
| `getSuperAdminRestaurantImageUploadUrl` | `server/actions/upload.ts` | Pending per-action verification |
| `getMarketplaceImageUploadUrl` | `server/actions/upload.ts` | Pending per-action verification |
| `discardUnattachedRestaurantProfileImage` | `server/actions/upload.ts` | Pending per-action verification |
| `getWaiterFloorData` | `server/actions/waiter.ts` | Pending per-action verification |
| `getWaiterActiveOrders` | `server/actions/waiter.ts` | Pending per-action verification |

### SUPER ADMIN (53)

| Action | Module | Review status |
|---|---|---|
| `getSuperAdminTrafficReport` | `server/actions/analytics-reports.ts` | Pending per-action verification |
| `getActivityFeed` | `server/actions/super-admin/activity.ts` | Pending per-action verification |
| `getCities` | `server/actions/super-admin/cities.ts` | Pending per-action verification |
| `getCityDetail` | `server/actions/super-admin/cities.ts` | Pending per-action verification |
| `getCityRestaurantCandidates` | `server/actions/super-admin/cities.ts` | Pending per-action verification |
| `createCity` | `server/actions/super-admin/cities.ts` | Pending per-action verification |
| `updateCity` | `server/actions/super-admin/cities.ts` | Pending per-action verification |
| `setCityActive` | `server/actions/super-admin/cities.ts` | Pending per-action verification |
| `moveRestaurantToCity` | `server/actions/super-admin/cities.ts` | Pending per-action verification |
| `getMarketplaceCMS` | `server/actions/super-admin/cms.ts` | Pending per-action verification |
| `searchMarketplaceEntities` | `server/actions/super-admin/cms.ts` | Pending per-action verification |
| `saveMarketplaceContent` | `server/actions/super-admin/cms.ts` | Pending per-action verification |
| `duplicateMarketplaceContent` | `server/actions/super-admin/cms.ts` | Pending per-action verification |
| `getCoverageData` | `server/actions/super-admin/coverage.ts` | Pending per-action verification |
| `getPlatformRevenueStats` | `server/actions/super-admin/finance.ts` | Pending per-action verification |
| `getTransactionHistory` | `server/actions/super-admin/history.ts` | Pending per-action verification |
| `getPlatformFeeHistory` | `server/actions/super-admin/history.ts` | Pending per-action verification |
| `getMatrixAnalytics` | `server/actions/super-admin/matrix.ts` | Pending per-action verification |
| `getMatrixTabAnalytics` | `server/actions/super-admin/matrix.ts` | Pending per-action verification |
| `onboardNewTenant` | `server/actions/super-admin/onboarding.ts` | Pending per-action verification |
| `updateTenantFeatures` | `server/actions/super-admin/onboarding.ts` | Pending per-action verification |
| `getPlatformOrders` | `server/actions/super-admin/orders.ts` | Pending per-action verification |
| `getPlatformOrderDetails` | `server/actions/super-admin/orders.ts` | Pending per-action verification |
| `getRestaurantDirectory` | `server/actions/super-admin/restaurants.ts` | Pending per-action verification |
| `getLaunchReadinessDirectory` | `server/actions/super-admin/restaurants.ts` | Pending per-action verification |
| `getRestaurantCities` | `server/actions/super-admin/restaurants.ts` | Pending per-action verification |
| `createManagedRestaurant` | `server/actions/super-admin/restaurants.ts` | Pending per-action verification |
| `getManagedRestaurant` | `server/actions/super-admin/restaurants.ts` | Pending per-action verification |
| `getRestaurantReadinessForFeatures` | `server/actions/super-admin/restaurants.ts` | Pending per-action verification |
| `setRestaurantAdminStatus` | `server/actions/super-admin/restaurants.ts` | Pending per-action verification |
| `addRestaurantAdmin` | `server/actions/super-admin/restaurants.ts` | Pending per-action verification |
| `updateRestaurantProfile` | `server/actions/super-admin/restaurants.ts` | Pending per-action verification |
| `updateRestaurantCommercial` | `server/actions/super-admin/restaurants.ts` | Pending per-action verification |
| `updateRestaurantFulfillment` | `server/actions/super-admin/restaurants.ts` | Pending per-action verification |
| `updateRestaurantPayments` | `server/actions/super-admin/restaurants.ts` | Pending per-action verification |
| `updateRestaurantBusinessHours` | `server/actions/super-admin/restaurants.ts` | Pending per-action verification |
| `toggleRestaurantStatus` | `server/actions/super-admin/restaurants.ts` | Pending per-action verification |
| `getSystemSettings` | `server/actions/super-admin/settings.ts` | Pending per-action verification |
| `saveSystemSettings` | `server/actions/super-admin/settings.ts` | Pending per-action verification |
| `getTenantBalances` | `server/actions/super-admin/settlements.ts` | Pending per-action verification |
| `recordTenantFeeCollection` | `server/actions/super-admin/settlements.ts` | Pending per-action verification |
| `getTenantAnalytics` | `server/actions/super-admin/tenant-analytics.ts` | Pending per-action verification |
| `getGlobalUsers` | `server/actions/super-admin/users.ts` | Pending per-action verification |
| `getGlobalUserDetail` | `server/actions/super-admin/users.ts` | Pending per-action verification |
| `getAllRestaurantsForSelect` | `server/actions/super-admin/users.ts` | Pending per-action verification |
| `createAdminUser` | `server/actions/super-admin/users.ts` | Pending per-action verification |
| `updateUserRole` | `server/actions/super-admin/users.ts` | Pending per-action verification |
| `toggleUserActive` | `server/actions/super-admin/users.ts` | Pending per-action verification |
| `transferUserRestaurant` | `server/actions/super-admin/users.ts` | Pending per-action verification |
| `revokeAllSessions` | `server/actions/super-admin/users.ts` | Pending per-action verification |
| `impersonateTenantAdmin` | `server/actions/super-admin/users.ts` | Pending per-action verification |
| `exitImpersonation` | `server/actions/super-admin/users.ts` | Pending per-action verification |
| `getDashboardMetrics` | `server/actions/super-admin.ts` | Pending per-action verification |

## Review limitations

The inventory contains every discovered boundary name, but most of the 196 Server Action rows remain marked pending. The request/response shape, permission, object scope, mutation semantics, bound, status/error mapping, idempotency, rate-limit class, sensitive fields, and tests still need per-action confirmation. This audit must not be reported as complete while any row remains pending. Internal job routes and provider webhooks intentionally retain provider-specific plain-text/empty responses; a generic JSON envelope would break those protocols.

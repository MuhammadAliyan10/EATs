// database/schema.ts
import {
  pgTable,
  uuid,
  varchar,
  integer,
  text,
  boolean,
  timestamp,
  date,
  pgEnum,
  jsonb,
  index,
  real,
  unique,
  uniqueIndex,
  primaryKey,
  check,
  numeric,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { DEFAULT_RESTAURANT_FEATURES, type RestaurantFeatures } from "@/lib/restaurant-features";
import { relations } from "drizzle-orm";
import { DEFAULT_RBAC_MATRIX, type RBACMatrix } from "@/lib/auth/rbac";

// -----------------------------------------------------------------------------
// Platform-level Enums
// -----------------------------------------------------------------------------
export const subscriptionTierEnum = pgEnum("subscription_tier", ["starter", "pro", "enterprise"]);
export const ledgerEntryTypeEnum  = pgEnum("ledger_entry_type",  ["commission", "fixed_fee", "settlement", "refund", "adjustment"]);
export const legalAcceptanceContextEnum = pgEnum("legal_acceptance_context", ["customer_signup", "checkout", "restaurant_admin"]);
export const legalAcceptanceActionEnum = pgEnum("legal_acceptance_action", ["accepted", "acknowledged"]);

// -----------------------------------------------------------------------------
// Cities (Public marketplace locations)
// -----------------------------------------------------------------------------
export const cities = pgTable("cities", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: varchar("name", { length: 120 }).notNull(),
  slug: text("slug").notNull().unique(),
  country: varchar("country", { length: 80 }).default("Pakistan").notNull(),
  region: varchar("region", { length: 120 }),
  priority: integer("priority").default(0).notNull(),
  mapRegionCode: text("map_region_code").unique(),
  isActive: boolean("is_active").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// -----------------------------------------------------------------------------
// Restaurants (Tenant Root)
// -----------------------------------------------------------------------------
export const restaurants = pgTable("restaurants", {
  id:                     uuid("id").defaultRandom().primaryKey(),
  name:                   text("name").notNull(),
  slug:                   text("slug").notNull().unique(),
  latitude:               numeric("latitude",               { precision: 10, scale: 7 }).notNull(),
  longitude:              numeric("longitude",              { precision: 10, scale: 7 }).notNull(),
  baseDeliveryFee:        integer("base_delivery_fee").default(50).notNull(),
  baseDeliveryDistanceKm: numeric("base_delivery_distance_km", { precision: 4, scale: 1 }).default("2.0").notNull(),
  extraFeePerKm:          integer("extra_fee_per_km").default(20).notNull(),
  maxDeliveryRadiusKm:    numeric("max_delivery_radius_km", { precision: 4, scale: 1 }).default("7.0").notNull(),
  citySlug:               text("city_slug").default("sillanwalieats").notNull().references(() => cities.slug, { onUpdate: "cascade", onDelete: "restrict" }),
  isActive:               boolean("is_active").default(true).notNull(),
  contactName:            varchar("contact_name", { length: 120 }),
  contactPhone:           varchar("contact_phone", { length: 20 }),
  commissionRate:         numeric("commission_rate", { precision: 4, scale: 2 }).default("0.00").notNull(),
  fixedFeePerOrder:       integer("fixed_fee_per_order").default(0).notNull(),
  currentBalance:         integer("current_balance").default(0).notNull(),
  subscriptionTier:       subscriptionTierEnum("subscription_tier").default("starter").notNull(),
  
  // Profile Fields
  logoUrl:                text("logo_url"),
  bannerUrl:              text("banner_url"),
  menuImages:             text("menu_images").array().default(sql`'{}'::text[]`).notNull(),
  discoveryKeywords:      text("discovery_keywords").array().default(sql`'{}'::text[]`).notNull(),
  themeColor:             varchar("theme_color", { length: 7 }).default("#FF5733").notNull(),
  headline:               text("headline"),
  description:            text("description"),
  location:               text("location"),
  phoneNumber:            varchar("phone_number", { length: 20 }),
  contactEmail:           varchar("contact_email", { length: 255 }),
  socialLinks:            jsonb("social_links"),
  averageRating:          real("average_rating").default(0),
  reviewCount:            integer("review_count").default(0),
  features:               jsonb("features").$type<RestaurantFeatures>().default(DEFAULT_RESTAURANT_FEATURES).notNull(),
  paymentOptions:         jsonb("payment_options").$type<{
    cashOnDelivery: boolean;
    jazzCash: { enabled: boolean; accountTitle: string; accountNumber: string };
    easyPaisa: { enabled: boolean; accountTitle: string; accountNumber: string };
    bankTransfer: { enabled: boolean; accountTitle: string; accountNumber: string; bankName: string; iban: string };
  }>().default({
    cashOnDelivery: true,
    jazzCash: { enabled: false, accountTitle: "", accountNumber: "" },
    easyPaisa: { enabled: false, accountTitle: "", accountNumber: "" },
    bankTransfer: { enabled: false, accountTitle: "", accountNumber: "", bankName: "", iban: "" },
  }).notNull(),
  receiptSettings:        jsonb("receipt_settings").$type<{
    showLogo:              boolean;
    showAddress:           boolean;
    showCustomerDetails:   boolean;
    showQrCode:            boolean;
    showFooterText:        boolean;
    customFooterText:      string;
    layoutOrder:           string[];
  }>().default({
    showLogo: true,
    showAddress: true,
    showCustomerDetails: true,
    showQrCode: true,
    showFooterText: true,
    customFooterText: "Thank you!",
    layoutOrder: ["header", "orderInfo", "customerInfo", "items", "totals", "footer"],
  }),
  createdAt:              timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
  cityActiveIdx: index("restaurants_city_active_idx").on(table.citySlug, table.isActive),
  discoveryKeywordsGinIdx: index("restaurants_discovery_keywords_gin_idx").using("gin", table.discoveryKeywords),
}));

// -----------------------------------------------------------------------------
// Enums
// -----------------------------------------------------------------------------
export const userRoleEnum = pgEnum("user_role", [
  "admin",
  "manager",
  "kitchen",
  "waiter",
  "rider",
  "customer",
]);

export const orderStatusEnum = pgEnum("order_status", [
  "pending",
  "approved",
  "preparing",
  "ready_for_pickup",
  "delayed",
  "out_for_delivery",
  "delivered",
  "rejected",
  "cancelled",
]);

export const orderTypeEnum = pgEnum("order_type", ["delivery", "pickup", "dine_in"]);

export const orderItemStatusEnum = pgEnum("order_item_status", [
  "pending",
  "preparing",
  "served"
]);

export const orderSourceEnum = pgEnum("order_source", [
  "website",
  "whatsapp",
  "qr",
  "admin",
  "system"
]);

export const analyticsEventTypeEnum = pgEnum("analytics_event_type", [
  "marketplace_view", "search_performed", "restaurant_impression", "restaurant_view",
  "item_impression", "item_view", "add_to_cart", "checkout_started", "order_completed",
  "campaign_impression", "campaign_clicked", "phone_clicked", "location_clicked", "social_clicked",
  "engagement_summary",
]);
export const analyticsSourceEnum = pgEnum("analytics_source", ["marketplace", "search", "direct", "qr", "social", "campaign", "external", "unknown"]);
export const analyticsDeviceEnum = pgEnum("analytics_device", ["mobile", "desktop", "tablet", "other"]);
export const customerAccountStatusEnum = pgEnum("customer_account_status", ["active", "suspended"]);
export const customerOtpPurposeEnum = pgEnum("customer_otp_purpose", ["signup", "password_reset"]);
export const customerPreferenceHorizonEnum = pgEnum("customer_preference_horizon", ["recent", "long_term"]);

export const outboundMessageStatusEnum = pgEnum("outbound_message_status", [
  "pending",
  "sending",
  "sent",
  "failed",
  "retry"
]);

export const whatsappSessionStateEnum = pgEnum("whatsapp_session_state", [
  "language_selection",
  "macro_selection",
  "deal_builder",
  "active_order_menu",
  "reorder_menu",
  "greeting",
  "category_selection",
  "item_selection",
  "cart_review",
  "checkout",
  "previous_details_prompt",
  "name_input",
  "address_input",
  "alt_phone_input",
  "order_confirmation",
  "order_created",
  "cart_edit",
  "human_handoff",
  "cancelled",
  "expired",
  "session_reset_confirm",
]);

export const whatsappMessageDirectionEnum = pgEnum("whatsapp_message_direction", [
  "inbound",
  "outbound",
]);

export const whatsappMessageStatusEnum = pgEnum("whatsapp_message_status", [
  "pending",
  "sent",
  "delivered",
  "read",
  "failed",
  "processed",
]);

export const paymentMethodEnum = pgEnum("payment_method", [
  "COD",
  "Cash",
  "Card",
  "JazzCash",
  "EasyPaisa",
  "Bank",
]);

export const paymentStatusEnum = pgEnum("payment_status", [
  "unpaid",
  "paid",
  "refunded",
  "collected_by_rider",
]);

export const riderStatusEnum = pgEnum("rider_status", [
  "available",
  "busy",
  "offline",
]);

export const dealTypeEnum = pgEnum("deal_type", ["combo", "event"]);

export const discountTypeEnum = pgEnum("discount_type", ["flat", "percent"]);

// -----------------------------------------------------------------------------
// Tables
// -----------------------------------------------------------------------------
export const users = pgTable(
  "users",
  {
    id:             uuid("id").defaultRandom().primaryKey(),
    name:           varchar("name", { length: 120 }).notNull(),
    phone:          varchar("phone", { length: 20 }).notNull().unique(),
    email:          varchar("email", { length: 255 }).unique(),
    phoneNumber:    varchar("phone_number", { length: 20 }),
    profilePictureUrl: text("profile_picture_url"),
    passwordHash:   text("password_hash"),
    role:           userRoleEnum("role").default("customer").notNull(),
    restaurantId:   uuid("restaurant_id").references(() => restaurants.id).notNull(),
    age:            integer("age"),
    isActive:       boolean("is_active").default(true),
    // Instant-revocation: increment this on deactivate/permission change
    sessionVersion: integer("session_version").default(1).notNull(),
    createdAt:      timestamp("created_at").defaultNow(),
    updatedAt:      timestamp("updated_at").defaultNow(),
  },
  (table) => ({
    phoneIdx:   index("users_phone_idx").on(table.phone),
    roleIdx:    index("users_role_idx").on(table.role),
    activeIdx:  index("users_is_active_idx").on(table.isActive),
    tenantIdx:  index("users_tenant_idx").on(table.restaurantId),
  })
);

// Customer identity is kept separate from tenant staff accounts. Customer
// phone values use the canonical local Pakistani mobile form (03xxxxxxxxx).
export const customerAccounts = pgTable("customer_accounts", {
  id: uuid("id").defaultRandom().primaryKey(),
  fullName: varchar("full_name", { length: 120 }).notNull(),
  phone: varchar("phone", { length: 11 }).notNull(),
  passwordHash: text("password_hash").notNull(),
  phoneVerifiedAt: timestamp("phone_verified_at", { withTimezone: true }),
  status: customerAccountStatusEnum("status").default("active").notNull(),
  sessionVersion: integer("session_version").default(1).notNull(),
  homeCityId: uuid("home_city_id").references(() => cities.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  phoneUnique: uniqueIndex("customer_accounts_phone_unq").on(table.phone),
  homeCityIdx: index("customer_accounts_home_city_idx").on(table.homeCityId),
}));

export const customerOtpChallenges = pgTable("customer_otp_challenges", {
  id: uuid("id").defaultRandom().primaryKey(),
  phone: varchar("phone", { length: 11 }).notNull(),
  purpose: customerOtpPurposeEnum("purpose").notNull(),
  codeHash: varchar("code_hash", { length: 64 }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  resendAvailableAt: timestamp("resend_available_at", { withTimezone: true }).notNull(),
  attempts: integer("attempts").default(0).notNull(),
  consumedAt: timestamp("consumed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  phonePurposeIdx: index("customer_otp_phone_purpose_idx").on(table.phone, table.purpose, table.createdAt),
  createdAtIdx: index("customer_otp_created_at_idx").on(table.createdAt),
  expiryIdx: index("customer_otp_expiry_idx").on(table.expiresAt),
  attemptsCheck: check("customer_otp_attempts_nonnegative", sql`${table.attempts} >= 0 AND ${table.attempts} <= 5`),
}));

export const customerAddresses = pgTable("customer_addresses", {
  id: uuid("id").defaultRandom().primaryKey(),
  customerAccountId: uuid("customer_account_id").references(() => customerAccounts.id, { onDelete: "cascade" }).notNull(),
  label: varchar("label", { length: 40 }).notNull(),
  address: varchar("address", { length: 500 }).notNull(),
  citySlug: text("city_slug").references(() => cities.slug, { onUpdate: "cascade", onDelete: "restrict" }),
  latitude: numeric("latitude", { precision: 10, scale: 7 }),
  longitude: numeric("longitude", { precision: 10, scale: 7 }),
  instructions: varchar("instructions", { length: 300 }),
  isDefault: boolean("is_default").default(false).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  ownerIdx: index("customer_addresses_owner_idx").on(table.customerAccountId, table.createdAt),
  oneDefaultPerOwner: uniqueIndex("customer_addresses_one_default_unq").on(table.customerAccountId).where(sql`${table.isDefault}`),
  coordinatesCheck: check("customer_addresses_coordinates_pair", sql`(${table.latitude} IS NULL) = (${table.longitude} IS NULL)`),
}));

export const discoveryTags = pgTable("discovery_tags", {
  slug: varchar("slug", { length: 40 }).primaryKey(),
  label: varchar("label", { length: 60 }).notNull().unique(),
  group: varchar("group", { length: 30 }).notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  sortOrder: integer("sort_order").default(0).notNull(),
}, (table) => ({ activeOrderIdx: index("discovery_tags_active_order_idx").on(table.isActive, table.sortOrder) }));

export const restaurantDiscoveryTags = pgTable("restaurant_discovery_tags", {
  restaurantId: uuid("restaurant_id").references(() => restaurants.id, { onDelete: "cascade" }).notNull(),
  tagSlug: varchar("tag_slug", { length: 40 }).references(() => discoveryTags.slug, { onDelete: "restrict" }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  pk: primaryKey({ columns: [table.restaurantId, table.tagSlug] }),
  tagRestaurantIdx: index("restaurant_discovery_tags_tag_restaurant_idx").on(table.tagSlug, table.restaurantId),
}));

export const customerExplicitInterests = pgTable("customer_explicit_interests", {
  customerAccountId: uuid("customer_account_id").references(() => customerAccounts.id, { onDelete: "cascade" }).notNull(),
  tagSlug: varchar("tag_slug", { length: 40 }).references(() => discoveryTags.slug, { onDelete: "restrict" }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  pk: primaryKey({ columns: [table.customerAccountId, table.tagSlug] }),
  tagOwnerIdx: index("customer_explicit_interests_tag_owner_idx").on(table.tagSlug, table.customerAccountId),
}));

// These are compact decayed counters, not click/event rows. Application code
// caps each account to the current taxonomy and updates only meaningful signals.
export const customerPreferenceSignals = pgTable("customer_preference_signals", {
  customerAccountId: uuid("customer_account_id").references(() => customerAccounts.id, { onDelete: "cascade" }).notNull(),
  tagSlug: varchar("tag_slug", { length: 40 }).references(() => discoveryTags.slug, { onDelete: "cascade" }).notNull(),
  horizon: customerPreferenceHorizonEnum("horizon").notNull(),
  weight: real("weight").default(0).notNull(),
  lastSignalAt: timestamp("last_signal_at", { withTimezone: true }).notNull(),
}, (table) => ({
  pk: primaryKey({ columns: [table.customerAccountId, table.tagSlug, table.horizon] }),
  tagHorizonIdx: index("customer_preference_signals_tag_horizon_idx").on(table.tagSlug, table.horizon, table.weight),
  signalAgeIdx: index("customer_preference_signals_last_signal_idx").on(table.lastSignalAt),
  weightCheck: check("customer_preference_signals_weight_bounded", sql`${table.weight} >= 0 AND ${table.weight} <= 100`),
}));

export const customerFavoriteRestaurants = pgTable("customer_favorite_restaurants", {
  customerAccountId: uuid("customer_account_id").references(() => customerAccounts.id, { onDelete: "cascade" }).notNull(),
  restaurantId: uuid("restaurant_id").references(() => restaurants.id, { onDelete: "cascade" }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  pk: primaryKey({ columns: [table.customerAccountId, table.restaurantId] }),
  restaurantOwnerIdx: index("customer_favorite_restaurants_restaurant_idx").on(table.restaurantId, table.customerAccountId),
}));

export const customerAccountMerges = pgTable("customer_account_merges", {
  anonymousVisitorHash: varchar("anonymous_visitor_hash", { length: 64 }).primaryKey(),
  customerAccountId: uuid("customer_account_id").references(() => customerAccounts.id, { onDelete: "cascade" }).notNull(),
  mergedAt: timestamp("merged_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({ customerIdx: index("customer_account_merges_customer_idx").on(table.customerAccountId, table.mergedAt), mergedAtIdx: index("customer_account_merges_merged_at_idx").on(table.mergedAt) }));

// -----------------------------------------------------------------------------
// Platform Admins (Decoupled Super-Admin)
// -----------------------------------------------------------------------------
export const platformAdmins = pgTable("platform_admins", {
  id:             uuid("id").defaultRandom().primaryKey(),
  name:           varchar("name", { length: 120 }).notNull(),
  email:          varchar("email", { length: 255 }).notNull().unique(),
  passwordHash:   text("password_hash").notNull(),
  isActive:       boolean("is_active").default(true).notNull(),
  sessionVersion: integer("session_version").default(1).notNull(),
  createdAt:      timestamp("created_at").defaultNow().notNull(),
  updatedAt:      timestamp("updated_at").defaultNow().notNull(),
});

// Legacy table retained for a rollback-safe Upstash cutover. No application
// path reads or writes it; drop it in a later migration after old deployments
// have drained and the Redis limiter has completed its production soak.
export const authRateLimits = pgTable("auth_rate_limits", {
  key:             varchar("key", { length: 64 }).primaryKey(),
  windowStartedAt: timestamp("window_started_at", { withTimezone: true }).defaultNow().notNull(),
  attemptCount:    integer("attempt_count").default(0).notNull(),
});

// Granular permission flags per manager (admin has all, kitchen/waiter/rider have none)
export const staffPermissions = pgTable("staff_permissions", {
  id:                    uuid("id").defaultRandom().primaryKey(),
  userId:                uuid("user_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull()
    .unique(),
  permissions:           jsonb("permissions").$type<RBACMatrix>().notNull().default(DEFAULT_RBAC_MATRIX),
  maxDiscountPercentage: integer("max_discount_percentage").default(0).notNull(),
  updatedAt:             timestamp("updated_at").defaultNow(),
});

// Audit log — every destructive or elevated action is written here
export const activityLog = pgTable(
  "activity_log",
  {
    id:         uuid("id").defaultRandom().primaryKey(),
    restaurantId: uuid("restaurant_id").references(() => restaurants.id, { onDelete: "restrict" }),
    userId:     uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    action:     varchar("action", { length: 100 }).notNull(), // e.g. "order.approved"
    targetType: varchar("target_type", { length: 50 }),       // "order", "menu_item"
    targetId:   varchar("target_id", { length: 100 }),
    metadata:   jsonb("metadata"),
    createdAt:  timestamp("created_at").defaultNow().notNull(),
  },
  (table) => ({
    userIdIdx:       index("activity_log_user_id_idx").on(table.userId),
    restaurantCreatedIdx: index("activity_log_restaurant_created_idx").on(table.restaurantId, table.createdAt),
    createdTypeIdx:  index("activity_log_created_type_idx").on(table.createdAt, table.targetType),
  })
);

export const riderProfiles = pgTable("rider_profiles", {
  id:             uuid("id").defaultRandom().primaryKey(),
  userId:         uuid("user_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull()
    .unique(),
  vehicleType:    varchar("vehicle_type", { length: 50 }).default("bike"),
  vehiclePlate:   varchar("vehicle_plate", { length: 50 }),
  status:         riderStatusEnum("status").default("offline"),
  currentOrderId: varchar("current_order_id", { length: 12 }),
});

export const customerPhoneBlocks = pgTable("customer_phone_blocks", {
  id: uuid("id").defaultRandom().primaryKey(),
  restaurantId: uuid("restaurant_id").references(() => restaurants.id, { onDelete: "cascade" }).notNull(),
  phone: varchar("phone", { length: 20 }).notNull(),
  customerName: varchar("customer_name", { length: 120 }),
  reason: varchar("reason", { length: 300 }),
  blockedBy: uuid("blocked_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
  tenantPhoneUnique: unique("customer_phone_blocks_tenant_phone_unique").on(table.restaurantId, table.phone),
  tenantIdx: index("customer_phone_blocks_tenant_idx").on(table.restaurantId),
}));

export const categories = pgTable(
  "categories",
  {
    id:            uuid("id").defaultRandom().primaryKey(),
    // Tenant key — enforced NOT NULL after Classy Crave seed backfill
    restaurantId:  uuid("restaurant_id").references(() => restaurants.id).notNull(),
    name:          varchar("name", { length: 100 }).notNull(),
    slug:          varchar("slug", { length: 100 }).notNull(),
    description:   text("description"),
    sortOrder:     integer("sort_order").default(0),
    isActive:      boolean("is_active").default(true),
    isArchived:    boolean("is_archived").default(false).notNull(),
    isGlobalAddon: boolean("is_global_addon").default(false),
    createdAt:     timestamp("created_at").defaultNow(),
  },
  (table) => ({
    tenantSlugUnique: uniqueIndex("categories_tenant_slug_unique").on(table.restaurantId, table.slug),
    tenantIdx: index("categories_tenant_idx").on(table.restaurantId),
  })
);

export const menuItems = pgTable(
  "menu_items",
  {
    id:              uuid("id").defaultRandom().primaryKey(),
    // Tenant key — enforced NOT NULL after Classy Crave seed backfill
    restaurantId:    uuid("restaurant_id").references(() => restaurants.id).notNull(),
    categoryId:      uuid("category_id")
      .references(() => categories.id, { onDelete: "cascade" })
      .notNull(),
    name:            varchar("name", { length: 150 }).notNull(),
    slug:            varchar("slug", { length: 150 }).notNull().unique(),
    description:     text("description"),
    basePrice:       integer("base_price").notNull(),
    imageUrl:        varchar("image_url", { length: 500 }),
    isAvailable:     boolean("is_available").default(true),
    isFeatured:      boolean("is_featured").default(false),
    isArchived:      boolean("is_archived").default(false).notNull(),
    tags:            jsonb("tags").$type<{
      isSpicy?:   boolean;
      isVeg?:     boolean;
      isNew?:     boolean;
      isPopular?: boolean;
      isSweet?:   boolean;
      isDrink?:   boolean;
    }>(),
    preparationTime: integer("preparation_time"),
    createdAt:       timestamp("created_at").defaultNow(),
    updatedAt:       timestamp("updated_at").defaultNow(),
  },
  (table) => ({
    tenantIdx:    index("menu_items_tenant_idx").on(table.restaurantId),
    categoryIdx:  index("menu_items_category_id_idx").on(table.categoryId),
    availableIdx: index("menu_items_is_available_idx").on(table.isAvailable),
    cityCatalogIdx: index("menu_items_city_catalog_idx").on(table.restaurantId, table.isArchived, table.isAvailable, table.categoryId, table.id),
    tagsGinIdx: index("menu_items_tags_gin_idx").using("gin", table.tags),
  })
);

export const menuItemDiscoveryTags = pgTable("menu_item_discovery_tags", {
  menuItemId: uuid("menu_item_id").references(() => menuItems.id, { onDelete: "cascade" }).notNull(),
  tagSlug: varchar("tag_slug", { length: 40 }).references(() => discoveryTags.slug, { onDelete: "restrict" }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  pk: primaryKey({ columns: [table.menuItemId, table.tagSlug] }),
  tagItemIdx: index("menu_item_discovery_tags_tag_item_idx").on(table.tagSlug, table.menuItemId),
}));

export const customerFavoriteItems = pgTable("customer_favorite_items", {
  customerAccountId: uuid("customer_account_id").references(() => customerAccounts.id, { onDelete: "cascade" }).notNull(),
  menuItemId: uuid("menu_item_id").references(() => menuItems.id, { onDelete: "cascade" }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  pk: primaryKey({ columns: [table.customerAccountId, table.menuItemId] }),
  itemOwnerIdx: index("customer_favorite_items_item_idx").on(table.menuItemId, table.customerAccountId),
}));

export const itemVariants = pgTable("item_variants", {
  id:          uuid("id").defaultRandom().primaryKey(),
  menuItemId:  uuid("menu_item_id")
    .references(() => menuItems.id, { onDelete: "cascade" })
    .notNull(),
  name:        varchar("name", { length: 50 }).notNull(),
  price:       integer("price").notNull(),
  isAvailable: boolean("is_available").default(true),
  isArchived:  boolean("is_archived").default(false).notNull(),
});

export const itemAddOns = pgTable("item_add_ons", {
  id:          uuid("id").defaultRandom().primaryKey(),
  menuItemId:  uuid("menu_item_id")
    .references(() => menuItems.id, { onDelete: "cascade" })
    .notNull(),
  name:        varchar("name", { length: 100 }).notNull(),
  price:       integer("price").notNull(),
  isAvailable: boolean("is_available").default(true),
  isArchived:  boolean("is_archived").default(false).notNull(),
});

export const inventoryItems = pgTable("inventory_items", {
  id:                uuid("id").defaultRandom().primaryKey(),
  restaurantId:      uuid("restaurant_id").notNull(),
  itemName:          varchar("item_name", { length: 255 }).notNull(),
  sku:               varchar("sku", { length: 100 }).unique(),
  stockQuantity:     integer("stock_quantity").notNull().default(0),
  unit:              varchar("unit", { length: 50 }).notNull(),
  lowStockThreshold: integer("low_stock_threshold").notNull().default(10),
  costPerUnit:       integer("cost_per_unit").default(0).notNull(), // PKR rupees per inventory unit
  supplierName:      varchar("supplier_name", { length: 150 }),
  lastRestockedAt:   timestamp("last_restocked_at"),
  isArchived:        boolean("is_archived").default(false).notNull(),
  archivedAt:        timestamp("archived_at"),
}, (table) => ({
  tenantArchiveIdx: index("inventory_items_tenant_archived_idx").on(table.restaurantId, table.isArchived, table.itemName),
  quantityNonnegative: check("inventory_items_quantity_nonnegative", sql`stock_quantity >= 0`),
  costNonnegative: check("inventory_items_cost_nonnegative", sql`cost_per_unit >= 0`),
}));

export const inventoryTransactionTypeEnum = pgEnum("inventory_transaction_type", [
  "restock",
  "consumption",
  "adjustment",
  "waste"
]);

export const inventoryImports = pgTable("inventory_imports", {
  id: uuid("id").defaultRandom().primaryKey(),
  restaurantId: uuid("restaurant_id").references(() => restaurants.id).notNull(),
  idempotencyKey: varchar("idempotency_key", { length: 100 }).notNull(),
  vendorName: varchar("vendor_name", { length: 100 }).notNull().default(""),
  invoiceNumber: varchar("invoice_number", { length: 50 }),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
  intentUnique: uniqueIndex("inventory_imports_tenant_intent_unique").on(table.restaurantId, table.idempotencyKey),
  invoiceIdentityUnique: uniqueIndex("inventory_imports_tenant_invoice_unique")
    .on(table.restaurantId, table.vendorName, table.invoiceNumber)
    .where(sql`invoice_number IS NOT NULL`),
  tenantCreatedIdx: index("inventory_imports_tenant_created_idx").on(table.restaurantId, table.createdAt),
}));

export const inventoryTransactions = pgTable("inventory_transactions", {
  id:              uuid("id").defaultRandom().primaryKey(),
  restaurantId:    uuid("restaurant_id").notNull(),
  inventoryItemId: uuid("inventory_item_id")
    .references(() => inventoryItems.id, { onDelete: "restrict" })
    .notNull(),
  importId:        uuid("import_id").references(() => inventoryImports.id, { onDelete: "restrict" }),
  itemNameSnapshot: varchar("item_name_snapshot", { length: 255 }).notNull(),
  unitSnapshot:     varchar("unit_snapshot", { length: 50 }).notNull(),
  createdBy:        uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  type:            inventoryTransactionTypeEnum("type").notNull(),
  quantityDelta:   integer("quantity_delta").notNull(),
  unitCost:        integer("unit_cost").default(0).notNull(),
  referenceId:     varchar("reference_id", { length: 255 }), // OCR Invoice # or Order ID
  createdAt:       timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
  itemCreatedIdx: index("inventory_transactions_tenant_item_created_idx").on(table.restaurantId, table.inventoryItemId, table.createdAt),
  importIdx: index("inventory_transactions_import_idx").on(table.importId),
  quantityNonzero: check("inventory_transactions_quantity_nonzero", sql`quantity_delta <> 0`),
  costNonnegative: check("inventory_transactions_unit_cost_nonnegative", sql`unit_cost >= 0`),
}));


// -----------------------------------------------------------------------------
// Deals — fixed combos and event-based discounts
// -----------------------------------------------------------------------------
export const deals = pgTable(
  "deals",
  {
    id:            uuid("id").defaultRandom().primaryKey(),
    restaurantId:  uuid("restaurant_id").references(() => restaurants.id).notNull(),
    name:          varchar("name", { length: 150 }).notNull(),
    description:   text("description"),
    imageUrl:      varchar("image_url", { length: 500 }),
    dealType:      dealTypeEnum("deal_type").default("combo").notNull(),
    eventLabel:    varchar("event_label", { length: 100 }),
    originalPrice: integer("original_price").notNull(),
    dealPrice:     integer("deal_price").notNull(),
    validFrom:  timestamp("valid_from"),
    validUntil: timestamp("valid_until"),
    isActive:   boolean("is_active").default(true).notNull(),
    isArchived: boolean("is_archived").default(false).notNull(),
    createdAt:  timestamp("created_at").defaultNow(),
    updatedAt:  timestamp("updated_at").defaultNow(),
  },
  (table) => ({
    activeIdx:     index("deals_is_active_idx").on(table.isActive),
    validUntilIdx: index("deals_valid_until_idx").on(table.validUntil),
    archivedIdx:   index("deals_is_archived_idx").on(table.isArchived),
    tenantIdx:     index("deals_tenant_idx").on(table.restaurantId),
  })
);

export const dealDiscoveryTags = pgTable("deal_discovery_tags", {
  dealId: uuid("deal_id").references(() => deals.id, { onDelete: "cascade" }).notNull(),
  tagSlug: varchar("tag_slug", { length: 40 }).references(() => discoveryTags.slug, { onDelete: "restrict" }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  pk: primaryKey({ columns: [table.dealId, table.tagSlug] }),
  tagDealIdx: index("deal_discovery_tags_tag_deal_idx").on(table.tagSlug, table.dealId),
}));

export const dealSlots = pgTable(
  "deal_slots",
  {
    id:            uuid("id").defaultRandom().primaryKey(),
    dealId:        uuid("deal_id").references(() => deals.id, { onDelete: "cascade" }).notNull(),
    slotName:      varchar("slot_name", { length: 150 }).notNull(), // e.g., "1x Medium Pizza"
    quantity:      integer("quantity").default(1).notNull(),

    // Optional: Fixed Menu Item for this slot (e.g., specific "Zinger Burger")
    menuItemId:    uuid("menu_item_id").references(() => menuItems.id, { onDelete: "set null" }),

    // Optional: Category for dynamic choice (e.g., Any "Pizza")
    categoryId:    uuid("category_id").references(() => categories.id, { onDelete: "set null" }),

    // Optional: Required Variant Name (e.g., "Medium" for pizzas, or "1.5 Ltr" for drinks)
    requiredVariantName: varchar("required_variant_name", { length: 100 }),

    // NEW: Support for fixed text-only items (e.g., "8 Boneless Strips" when not in menu)
    isTextOnly:    boolean("is_text_only").default(false).notNull(),
    fallbackDisplayName: varchar("fallback_display_name", { length: 150 }),
    fallbackUnitPrice: integer("fallback_unit_price"), // in cents

    createdAt:     timestamp("created_at").defaultNow(),
  },
  (table) => ({
    dealIdx:       index("deal_slots_deal_id_idx").on(table.dealId),
  })
);

// -----------------------------------------------------------------------------
// Coupons
// -----------------------------------------------------------------------------
export const coupons = pgTable(
  "coupons",
  {
    id:                uuid("id").defaultRandom().primaryKey(),
    restaurantId:      uuid("restaurant_id").references(() => restaurants.id).notNull(),
    code:              varchar("code", { length: 50 }).notNull().unique(),
    description:       varchar("description", { length: 255 }),
    discountType:      discountTypeEnum("discount_type").notNull(),
    discountValue:     integer("discount_value").notNull(),
    applicableItemIds: jsonb("applicable_item_ids").$type<string[]>(),
    minOrderAmount:    integer("min_order_amount").default(0),
    maxUses:           integer("max_uses"),
    usedCount:         integer("used_count").default(0).notNull(),
    validFrom:         timestamp("valid_from"),
    validUntil:        timestamp("valid_until"),
    isActive:          boolean("is_active").default(true).notNull(),
    createdAt:         timestamp("created_at").defaultNow(),
  },
  (table) => ({
    codeIdx:   index("coupons_code_idx").on(table.code),
    activeIdx: index("coupons_is_active_idx").on(table.isActive),
    tenantIdx: index("coupons_tenant_idx").on(table.restaurantId),
  })
);

// -----------------------------------------------------------------------------
// Restaurant Tables
// -----------------------------------------------------------------------------
export const hallTypeEnum  = pgEnum("hall_type",   ["general", "family"]);
export const tableZoneEnum = pgEnum("table_zone",  ["general", "outdoor", "family"]);

export const restaurantTableCategories = pgTable("restaurant_table_categories", {
  id:           uuid("id").defaultRandom().primaryKey(),
  restaurantId: uuid("restaurant_id").references(() => restaurants.id, { onDelete: "cascade" }).notNull(),
  name:         varchar("name", { length: 40 }).notNull(),
  createdAt:    timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
  tenantNameUnique: unique("restaurant_table_categories_tenant_name_unique").on(table.restaurantId, table.name),
  tenantIdx: index("restaurant_table_categories_tenant_idx").on(table.restaurantId),
}));

export const restaurantTables = pgTable("restaurant_tables", {
  id:           uuid("id").defaultRandom().primaryKey(),
  restaurantId: uuid("restaurant_id").references(() => restaurants.id).notNull(),
  categoryId:   uuid("category_id").references(() => restaurantTableCategories.id, { onDelete: "restrict" }).notNull(),
  name:         varchar("name", { length: 50 }).notNull(),
  capacity:     integer("capacity").default(4).notNull(),
  isActive:     boolean("is_active").default(true).notNull(),
  hallType:     hallTypeEnum("hall_type").default("general").notNull(),
  /** Fine-grained zone: 'general' (T1-8) | 'outdoor' (T9-12) | 'family' (T13-19).
   *  outdoor shares hallType=general so it appears in the General Hall selector,
   *  but is visually labelled as OutDoor. */
  tableZone:    tableZoneEnum("table_zone").default("general").notNull(),
  qrToken:      varchar("qr_token", { length: 43 }),
}, (table) => ({
  tenantIdx:    index("restaurant_tables_tenant_idx").on(table.restaurantId),
  qrTokenUnique: uniqueIndex("restaurant_tables_qr_token_unique").on(table.qrToken),
}));

/** A dine-in service stays open independently of any one kitchen/order batch. */
export const restaurantTableSessions = pgTable("restaurant_table_sessions", {
  id: uuid("id").defaultRandom().primaryKey(),
  restaurantId: uuid("restaurant_id").references(() => restaurants.id, { onDelete: "cascade" }).notNull(),
  tableId: uuid("table_id").references(() => restaurantTables.id, { onDelete: "restrict" }).notNull(),
  openedBy: uuid("opened_by").references(() => users.id, { onDelete: "set null" }),
  closedBy: uuid("closed_by").references(() => users.id, { onDelete: "set null" }),
  isOpen: boolean("is_open").default(true).notNull(),
  openedAt: timestamp("opened_at").defaultNow().notNull(),
  closedAt: timestamp("closed_at"),
}, (table) => ({
  tenantTableIdx: index("restaurant_table_sessions_tenant_table_idx").on(table.restaurantId, table.tableId),
  oneOpenSessionPerTable: uniqueIndex("restaurant_table_sessions_one_open_per_table_uq")
    .on(table.tableId).where(sql`${table.isOpen} = true`),
}));

// -----------------------------------------------------------------------------
// Orders
// -----------------------------------------------------------------------------
export const orders = pgTable(
  "orders",
  {
    id:                  varchar("id", { length: 12 }).primaryKey(),
    // Tenant key — enforced NOT NULL after Classy Crave seed backfill
    restaurantId:        uuid("restaurant_id").references(() => restaurants.id).notNull(),
    trackingToken:       varchar("tracking_token", { length: 50 }).notNull().unique(),
    customerId:          uuid("customer_id").references(() => users.id, { onDelete: "set null" }),
    customerAccountId:   uuid("customer_account_id").references(() => customerAccounts.id, { onDelete: "set null" }),
    riderId:             uuid("rider_id").references(() => users.id, { onDelete: "set null" }),
    // FK to the waiter/staff user who took the order (replaces plain waiterName string)
    waiterId:            uuid("waiter_id").references(() => users.id, { onDelete: "set null" }),
    createdById:         uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    customerName:        varchar("customer_name", { length: 120 }).notNull(),
    customerPhone:       varchar("customer_phone", { length: 20 }),
    orderType:           orderTypeEnum("order_type").default("delivery").notNull(),
    tableId:             uuid("table_id").references(() => restaurantTables.id, { onDelete: "set null" }),
    tableSessionId:      uuid("table_session_id").references(() => restaurantTableSessions.id, { onDelete: "set null" }),
    batchNumber:         integer("batch_number").default(1).notNull(),
    tableNumber:         varchar("table_number", { length: 20 }),
    // Legacy plain string kept for backward compat / display when waiterId is null
    waiterName:          varchar("waiter_name", { length: 120 }),
    deliveryAddress:     text("delivery_address"),
    deliveryNotes:       text("delivery_notes"),
    // Customer pinpoint (legacy real columns, kept for compat)
    latitude:            real("latitude"),
    longitude:           real("longitude"),
    // Dynamic delivery snapshot — high-precision numerics for distance calculations
    deliveryLatitude:    numeric("delivery_latitude",    { precision: 10, scale: 7 }),
    deliveryLongitude:   numeric("delivery_longitude",   { precision: 10, scale: 7 }),
    deliveryDistanceKm:  numeric("delivery_distance_km", { precision: 5,  scale: 2 }),
    status:              orderStatusEnum("status").default("pending").notNull(),
    source:              orderSourceEnum("source").default("website").notNull(),
    delayReason:         text("delay_reason"),
    rejectionReason:     text("rejection_reason"),
    paymentMethod:       paymentMethodEnum("payment_method").default("COD").notNull(),
    paymentStatus:       paymentStatusEnum("payment_status").default("unpaid").notNull(),
    subtotal:            integer("subtotal").notNull(),
    deliveryFee:         integer("delivery_fee").default(0).notNull(),
    discountAmount:      integer("discount_amount").default(0).notNull(),
    couponCode:          varchar("coupon_code", { length: 50 }),
    estimatedReadyAt:    timestamp("estimated_ready_at"),
    totalAmount:         integer("total_amount").notNull(),
    orderVersion:        integer("order_version").default(1).notNull(),
    idempotencyKey:      varchar("idempotency_key", { length: 100 }).unique(),
    checkoutSessionId:   varchar("checkout_session_id", { length: 100 }).unique(),
    createdAt:           timestamp("created_at").defaultNow(),
    updatedAt:           timestamp("updated_at").defaultNow(),
    voidReason:          varchar("void_reason", { length: 255 }),
    isWaste:             boolean("is_waste").default(false).notNull(),
  },
  (table) => ({
    tenantIdx:        index("orders_tenant_idx").on(table.restaurantId),
    tenantCreatedIdx: index("orders_tenant_created_idx").on(table.restaurantId, table.createdAt),
    tenantStatusCreatedIdx: index("orders_tenant_status_created_idx").on(table.restaurantId, table.status, table.createdAt),
    statusIdx:        index("orders_status_idx").on(table.status),
    orderTypeIdx:     index("orders_order_type_idx").on(table.orderType),
    customerPhoneIdx: index("orders_customer_phone_idx").on(table.customerPhone),
    customerAccountCreatedIdx: index("orders_customer_account_created_idx").on(table.customerAccountId, table.createdAt),
    createdAtIdx:     index("orders_created_at_idx").on(table.createdAt),
    updatedAtIdx:     index("orders_updated_at_idx").on(table.updatedAt),
    statusCreatedIdx: index("orders_status_created_idx").on(table.status, table.createdAt),
    riderIdIdx:       index("orders_rider_id_idx").on(table.riderId),
    waiterIdIdx:      index("orders_waiter_id_idx").on(table.waiterId),
    tableIdIdx:       index("orders_table_id_idx").on(table.tableId),
    tableSessionIdx:  index("orders_table_session_idx").on(table.restaurantId, table.tableSessionId, table.createdAt),
    sessionBatchUnique: uniqueIndex("orders_table_session_batch_uq").on(table.tableSessionId, table.batchNumber),
    batchNumberCheck: check("orders_batch_number_positive", sql`"batch_number" >= 1`),
    subtotalCheck:    check("orders_subtotal_nonneg", sql`"subtotal" >= 0`),
    deliveryFeeCheck: check("orders_delivery_fee_nonneg", sql`"delivery_fee" >= 0`),
    discountCheck:    check("orders_discount_amount_nonneg", sql`"discount_amount" >= 0`),
    totalCheck:       check("orders_total_amount_nonneg", sql`"total_amount" >= 0`),
  })
);
export const orderItems = pgTable(
  "order_items",
  {
    id:                  uuid("id").defaultRandom().primaryKey(),
    orderId:             varchar("order_id", { length: 12 })
      .references(() => orders.id, { onDelete: "cascade" })
      .notNull(),
    // Removed .notNull() here so deals can be inserted without crashing
    menuItemId:          uuid("menu_item_id")
      .references(() => menuItems.id, { onDelete: "restrict" }),
    variantId:           uuid("variant_id").references(() => itemVariants.id, { onDelete: "set null" }),
    itemName:            varchar("item_name", { length: 150 }).notNull(),
    variantName:         varchar("variant_name", { length: 50 }),
    quantity:            integer("quantity").notNull(),
    unitPrice:           integer("unit_price").notNull(),
    subtotal:            integer("subtotal").notNull(),
    status:              orderItemStatusEnum("status").default("pending").notNull(),
    roundNumber:         integer("round_number").default(1).notNull(),
    selectedAddOns:      jsonb("selected_add_ons"),
    specialInstructions: text("special_instructions"),
    // NEW: Immutable snapshot of deal selections (if this is a deal item)
    dealSelections:      jsonb("deal_selections").$type<{
      slotIndex: number;
      slotId?: string;
      type: "fixed_text" | "fixed_menu" | "variable";
      name: string;
      menuItemId?: string;
      variantId?: string;
      variantName?: string;
      quantity: number;
    }[]>(),
  },
  (table) => ({
    orderIdIdx:    index("order_items_order_id_idx").on(table.orderId),
    menuItemIdIdx: index("order_items_menu_item_id_idx").on(table.menuItemId),
    // Enforce positive quantity and price at DB level — Zod is the first gate,
    // this check constraint is the final safety net against any bypass.
    qtyCheck:   check("order_items_qty_positive",   sql`"quantity" > 0`),
    priceCheck: check("order_items_price_nonneg",   sql`"unit_price" >= 0`),
  })
);

// Immutable evidence for a particular published document version. subjectId is
// retained as a non-FK audit key so deleting an account/order does not erase
// evidence; nullable foreign keys are convenience links and are never updated.
export const legalAcceptances = pgTable("legal_acceptances", {
  id: uuid("id").defaultRandom().primaryKey(),
  documentKey: varchar("document_key", { length: 60 }).notNull(),
  documentVersion: varchar("document_version", { length: 40 }).notNull(),
  contentHash: varchar("content_hash", { length: 64 }).notNull(),
  action: legalAcceptanceActionEnum("action").notNull(),
  context: legalAcceptanceContextEnum("context").notNull(),
  subjectId: varchar("subject_id", { length: 140 }).notNull(),
  customerAccountId: uuid("customer_account_id").references(() => customerAccounts.id, { onDelete: "set null" }),
  orderId: varchar("order_id", { length: 12 }).references(() => orders.id, { onDelete: "set null" }),
  restaurantId: uuid("restaurant_id").references(() => restaurants.id, { onDelete: "set null" }),
  acceptedByUserId: uuid("accepted_by_user_id").references(() => users.id, { onDelete: "set null" }),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  subjectDocumentUnique: uniqueIndex("legal_acceptances_subject_document_uq").on(table.subjectId, table.documentKey, table.documentVersion, table.context, table.action),
  customerContextIdx: index("legal_acceptances_customer_context_idx").on(table.customerAccountId, table.context, table.acceptedAt),
  restaurantContextIdx: index("legal_acceptances_restaurant_context_idx").on(table.restaurantId, table.context, table.acceptedAt),
  orderContextIdx: index("legal_acceptances_order_context_idx").on(table.orderId, table.context),
  hashCheck: check("legal_acceptances_sha256_check", sql`${table.contentHash} ~ '^[0-9a-f]{64}$'`),
  versionCheck: check("legal_acceptances_version_nonempty", sql`length(trim(${table.documentVersion})) > 0`),
  contextLinksCheck: check("legal_acceptances_context_links_check", sql`(
    (${table.context} = 'customer_signup' AND ${table.orderId} IS NULL AND ${table.restaurantId} IS NULL AND ${table.acceptedByUserId} IS NULL)
    OR (${table.context} = 'checkout' AND ${table.orderId} IS NOT NULL AND ${table.restaurantId} IS NULL AND ${table.acceptedByUserId} IS NULL)
    OR (${table.context} = 'restaurant_admin' AND ${table.orderId} IS NULL AND ${table.customerAccountId} IS NULL)
  )`),
}));
export const storeSettings = pgTable("store_settings", {
  key:          varchar("key", { length: 100 }).primaryKey(),
  restaurantId: uuid("restaurant_id").references(() => restaurants.id).notNull(),
  value:        text("value").notNull(),
  updatedAt:    timestamp("updated_at").defaultNow(),
}, (table) => ({
  tenantIdx:    index("store_settings_tenant_idx").on(table.restaurantId),
}));

// Tenant-scoped application settings are kept separate from legacy integration
// settings so existing WhatsApp configuration keeps its original key semantics.
export const tenantSettings = pgTable("tenant_settings", {
  key:          varchar("key", { length: 100 }).notNull(),
  restaurantId: uuid("restaurant_id").references(() => restaurants.id).notNull(),
  value:        text("value").notNull(),
  updatedAt:    timestamp("updated_at").defaultNow(),
}, (table) => ({
  pk:        primaryKey({ columns: [table.restaurantId, table.key] }),
  tenantIdx: index("tenant_settings_tenant_idx").on(table.restaurantId),
}));

export const platformSettings = pgTable("platform_settings", {
  key:       varchar("key", { length: 100 }).primaryKey(),
  value:     text("value").notNull(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

/** Platform-curated storefront merchandising. Restaurant-owned content stays in tenant tables. */
export const marketplaceContent = pgTable("marketplace_content", {
  id: uuid("id").defaultRandom().primaryKey(),
  type: varchar("type", { length: 24 }).notNull(), // hero, banner, collection, announcement
  collectionType: varchar("collection_type", { length: 24 }), // restaurants, items, deals
  internalName: varchar("internal_name", { length: 120 }).notNull(),
  title: varchar("title", { length: 100 }).notNull(),
  subtitle: varchar("subtitle", { length: 180 }),
  message: varchar("message", { length: 500 }),
  imageUrl: varchar("image_url", { length: 500 }),
  mobileImageUrl: varchar("mobile_image_url", { length: 500 }),
  ctaLabel: varchar("cta_label", { length: 40 }),
  ctaType: varchar("cta_type", { length: 24 }), // none, restaurant, restaurants, menu, deals, search
  ctaRestaurantId: uuid("cta_restaurant_id").references(() => restaurants.id, { onDelete: "set null" }),
  targetRestaurantId: uuid("target_restaurant_id").references(() => restaurants.id, { onDelete: "cascade" }),
  citySlug: text("city_slug").references(() => cities.slug, { onDelete: "restrict", onUpdate: "cascade" }), // null = global
  capability: varchar("capability", { length: 16 }).default("all").notNull(), // all, delivery, pickup, dine_in
  status: varchar("status", { length: 16 }).default("draft").notNull(),
  priority: integer("priority").default(0).notNull(),
  sectionOrder: integer("section_order").default(0).notNull(),
  startsAt: timestamp("starts_at", { withTimezone: true }),
  endsAt: timestamp("ends_at", { withTimezone: true }),
  createdBy: uuid("created_by").references(() => platformAdmins.id, { onDelete: "set null" }),
  updatedBy: uuid("updated_by").references(() => platformAdmins.id, { onDelete: "set null" }),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  liveCityIdx: index("marketplace_content_live_city_idx").on(table.citySlug, table.status, table.type, table.startsAt, table.endsAt),
  listingIdx: index("marketplace_content_listing_idx").on(table.type, table.status, table.updatedAt),
  cityOrderIdx: index("marketplace_content_city_order_idx").on(table.citySlug, table.sectionOrder),
  targetRestaurantIdx: index("marketplace_content_target_restaurant_idx").on(table.targetRestaurantId, table.status, table.startsAt, table.endsAt),
  datesValid: check("marketplace_content_dates_valid", sql`${table.endsAt} is null or ${table.startsAt} is null or ${table.endsAt} > ${table.startsAt}`),
  statusValid: check("marketplace_content_status_valid", sql`${table.status} in ('draft', 'scheduled', 'published', 'archived')`),
  typeValid: check("marketplace_content_type_valid", sql`${table.type} in ('hero', 'banner', 'collection', 'announcement')`),
  collectionTypeValid: check("marketplace_content_collection_type_valid", sql`(${table.type} = 'collection' and ${table.collectionType} in ('restaurants', 'items', 'deals')) or (${table.type} <> 'collection' and ${table.collectionType} is null)`),
  ctaTypeValid: check("marketplace_content_cta_type_valid", sql`${table.ctaType} is null or ${table.ctaType} in ('restaurant', 'restaurants', 'menu', 'deals')`),
  capabilityValid: check("marketplace_content_capability_valid", sql`${table.capability} in ('all', 'delivery', 'pickup', 'dine_in')`),
}));

export const marketplaceContentEntries = pgTable("marketplace_content_entries", {
  id: uuid("id").defaultRandom().primaryKey(),
  contentId: uuid("content_id").references(() => marketplaceContent.id, { onDelete: "cascade" }).notNull(),
  entityType: varchar("entity_type", { length: 16 }).notNull(),
  restaurantId: uuid("restaurant_id").references(() => restaurants.id, { onDelete: "set null" }),
  menuItemId: uuid("menu_item_id").references(() => menuItems.id, { onDelete: "set null" }),
  dealId: uuid("deal_id").references(() => deals.id, { onDelete: "set null" }),
  sortOrder: integer("sort_order").default(0).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  contentOrderIdx: index("marketplace_content_entries_order_idx").on(table.contentId, table.sortOrder),
  oneEntity: check("marketplace_content_entries_one_entity", sql`num_nonnulls(${table.restaurantId}, ${table.menuItemId}, ${table.dealId}) <= 1`),
  entityTypeValid: check("marketplace_content_entries_entity_type_valid", sql`${table.entityType} in ('restaurant', 'item', 'deal')`),
  restaurantUnique: uniqueIndex("marketplace_content_entries_restaurant_unique").on(table.contentId, table.restaurantId),
  itemUnique: uniqueIndex("marketplace_content_entries_item_unique").on(table.contentId, table.menuItemId),
  dealUnique: uniqueIndex("marketplace_content_entries_deal_unique").on(table.contentId, table.dealId),
}));

export const reviews = pgTable("reviews", {
  id:           uuid("id").defaultRandom().primaryKey(),
  menuItemId:   uuid("menu_item_id")
    .references(() => menuItems.id, { onDelete: "cascade" })
    .notNull(),
  customerName: varchar("customer_name", { length: 120 }).notNull(),
  customerAccountId: uuid("customer_account_id").references(() => customerAccounts.id, { onDelete: "set null" }),
  orderItemId: uuid("order_item_id").references(() => orderItems.id, { onDelete: "set null" }),
  verifiedPurchase: boolean("verified_purchase").default(false).notNull(),
  rating:       numeric("rating", { precision: 2, scale: 1, mode: "number" }).notNull(),
  comment:      text("comment"),
  adminResponse: text("admin_response"),
  respondedAt:   timestamp("responded_at"),
  createdAt:    timestamp("created_at").defaultNow(),
}, (table) => ({
  menuItemIdx: index("reviews_menu_item_idx").on(table.menuItemId),
  itemVerifiedCreatedIdx: index("reviews_item_verified_created_idx").on(table.menuItemId, table.verifiedPurchase, table.createdAt),
  oneVerifiedReviewPerCustomerItem: uniqueIndex("reviews_customer_item_verified_unq").on(table.customerAccountId, table.menuItemId).where(sql`${table.verifiedPurchase} AND ${table.customerAccountId} IS NOT NULL`),
  oneReviewPerOrderItem: uniqueIndex("reviews_order_item_unq").on(table.orderItemId).where(sql`${table.orderItemId} IS NOT NULL`),
  ratingRange: check("reviews_rating_range", sql`${table.rating} BETWEEN 1 AND 5`),
  verifiedIdentityRequired: check("reviews_verified_identity_required", sql`NOT ${table.verifiedPurchase} OR (${table.customerAccountId} IS NOT NULL AND ${table.orderItemId} IS NOT NULL)`),
}));

export const restaurantReviews = pgTable("restaurant_reviews", {
  id: uuid("id").defaultRandom().primaryKey(),
  restaurantId: uuid("restaurant_id").references(() => restaurants.id, { onDelete: "restrict" }).notNull(),
  customerAccountId: uuid("customer_account_id").references(() => customerAccounts.id, { onDelete: "restrict" }).notNull(),
  orderId: varchar("order_id", { length: 12 }).references(() => orders.id, { onDelete: "restrict" }).notNull(),
  rating: integer("rating").notNull(),
  comment: varchar("comment", { length: 2000 }),
  adminResponse: varchar("admin_response", { length: 2000 }),
  respondedAt: timestamp("responded_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  customerRestaurantUnq: uniqueIndex("restaurant_reviews_customer_restaurant_unq").on(table.customerAccountId, table.restaurantId),
  orderReviewUnq: uniqueIndex("restaurant_reviews_order_unq").on(table.orderId),
  restaurantCreatedIdx: index("restaurant_reviews_restaurant_created_idx").on(table.restaurantId, table.createdAt),
  restaurantVerifiedRatingIdx: index("restaurant_reviews_verified_rating_idx").on(table.restaurantId, table.rating, table.createdAt),
  ratingRange: check("restaurant_reviews_rating_range", sql`${table.rating} BETWEEN 1 AND 5`),
}));

// -----------------------------------------------------------------------------
// WhatsApp & State Tracking
// -----------------------------------------------------------------------------
export const orderStatusHistory = pgTable("order_status_history", {
  id:         uuid("id").defaultRandom().primaryKey(),
  orderId:    varchar("order_id", { length: 12 })
    .references(() => orders.id, { onDelete: "cascade" })
    .notNull(),
  fromStatus: varchar("from_status", { length: 50 }),
  toStatus:   varchar("to_status", { length: 50 }).notNull(),
  source:     orderSourceEnum("source").default("system").notNull(),
  changedBy:  uuid("changed_by").references(() => users.id, { onDelete: "set null" }),
  createdAt:  timestamp("created_at").defaultNow().notNull(),
});

export const whatsappMessages = pgTable("whatsapp_messages", {
  id:                  uuid("id").defaultRandom().primaryKey(),
  whatsappMessageId:   varchar("whatsapp_message_id", { length: 100 }).unique(),
  restaurantId:        varchar("restaurant_id", { length: 50 }).default("default").notNull(),
  phone:               varchar("phone", { length: 20 }).notNull(),
  direction:           whatsappMessageDirectionEnum("direction").notNull(),
  status:              whatsappMessageStatusEnum("status").default("pending").notNull(),
  payload:             jsonb("payload"),
  processedAt:         timestamp("processed_at"),
  attemptCount:        integer("attempt_count").default(0).notNull(),
  lastAttemptAt:       timestamp("last_attempt_at"),
  createdAt:           timestamp("created_at").defaultNow().notNull(),
});

export const whatsappSessions = pgTable(
  "whatsapp_sessions",
  {
    id:              uuid("id").defaultRandom().primaryKey(),
    // Legacy varchar restaurantId kept as discriminator; new FK is tenantRestaurantId
    restaurantId:    varchar("restaurant_id", { length: 50 }).default("default").notNull(),
    // Tenant FK — enforced NOT NULL after Classy Crave seed backfill
    tenantRestaurantId: uuid("tenant_restaurant_id").references(() => restaurants.id).notNull(),
    phone:           varchar("phone", { length: 20 }).notNull(),
    state:           whatsappSessionStateEnum("state").default("greeting").notNull(),
    cart:            jsonb("cart").$type<{ menuItemId: string; variantId?: string; quantity: number }[]>(),
    tempData:        jsonb("temp_data"),
    language:        varchar("language", { length: 10 }).default("en").notNull(),
    version:         integer("version").default(1).notNull(),
    lockedAt:        timestamp("locked_at"),
    expiresAt:       timestamp("expires_at"),
    createdAt:       timestamp("created_at").defaultNow().notNull(),
    updatedAt:       timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    uniqueSession: unique("whatsapp_sessions_rest_phone_unq").on(table.restaurantId, table.phone),
  })
);

// -----------------------------------------------------------------------------
// Outbound Messages (Outbox Pattern)
// -----------------------------------------------------------------------------
export const outboundMessages = pgTable(
  "outbound_messages",
  {
    id:            uuid("id").defaultRandom().primaryKey(),
    restaurantId:  uuid("restaurant_id").references(() => restaurants.id, { onDelete: "cascade" }),
    phone:         varchar("phone", { length: 20 }).notNull(),
    payload:       jsonb("payload").notNull(),
    status:        outboundMessageStatusEnum("status").default("pending").notNull(),
    attempts:      integer("attempts").default(0).notNull(),
    lastError:     text("last_error"),
    nextRetryAt:   timestamp("next_retry_at"),
    metaMessageId: varchar("meta_message_id", { length: 255 }),
    createdAt:     timestamp("created_at").defaultNow().notNull(),
    updatedAt:     timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => ({
    statusIdx:    index("outbound_messages_status_idx").on(table.status),
    nextRetryIdx: index("outbound_messages_next_retry_idx").on(table.nextRetryAt),
    tenantCreatedIdx: index("outbound_messages_tenant_created_idx").on(table.restaurantId, table.createdAt),
    tenantStatusIdx: index("outbound_messages_tenant_status_idx").on(table.restaurantId, table.status, table.nextRetryAt),
  })
);

// Marketing permission is separate from order updates and legal acceptance.
// Store only explicit restaurant-specific WhatsApp opt-ins and later withdrawals.
export const whatsappMarketingPreferences = pgTable("whatsapp_marketing_preferences", {
  id: uuid("id").defaultRandom().primaryKey(),
  restaurantId: uuid("restaurant_id").references(() => restaurants.id, { onDelete: "cascade" }).notNull(),
  phone: varchar("phone", { length: 20 }).notNull(),
  optedIn: boolean("opted_in").default(true).notNull(),
  optedInAt: timestamp("opted_in_at", { withTimezone: true }).defaultNow().notNull(),
  optedOutAt: timestamp("opted_out_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  restaurantPhoneUnique: uniqueIndex("whatsapp_marketing_preferences_restaurant_phone_uq").on(table.restaurantId, table.phone),
  optedInAudienceIdx: index("whatsapp_marketing_preferences_audience_idx").on(table.restaurantId, table.optedIn, table.optedInAt),
  stateCheck: check("whatsapp_marketing_preferences_state_check", sql`(${table.optedIn} = true AND ${table.optedOutAt} IS NULL) OR (${table.optedIn} = false AND ${table.optedOutAt} IS NOT NULL)`),
}));

export const tenantBillingLedger = pgTable("tenant_billing_ledger", {
  id:           uuid("id").defaultRandom().primaryKey(),
  restaurantId: uuid("restaurant_id").references(() => restaurants.id).notNull(),
  orderId:      varchar("order_id", { length: 12 }), // Nullable
  entryType:    ledgerEntryTypeEnum("entry_type").default("commission").notNull(),
  amount:       integer("amount").notNull(), 
  balanceAfter: integer("balance_after").notNull(),
  description:  text("description").notNull(),
  createdAt:    timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
  tenantIdx: index("tenant_billing_ledger_tenant_idx").on(table.restaurantId),
}));

// -----------------------------------------------------------------------------
// Privacy-limited customer analytics. No operational PII or foreign keys are
// stored here; historical aggregates survive restaurant/item archival.
// -----------------------------------------------------------------------------
export const analyticsEvents = pgTable("analytics_events", {
  eventId: uuid("event_id").primaryKey(),
  type: analyticsEventTypeEnum("type").notNull(),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).defaultNow().notNull(),
  visitorHash: varchar("visitor_hash", { length: 64 }),
  sessionHash: varchar("session_hash", { length: 64 }),
  citySlug: varchar("city_slug", { length: 120 }).notNull().default(""),
  restaurantId: uuid("restaurant_id"),
  itemId: uuid("item_id"),
  campaignId: uuid("campaign_id"),
  orderId: varchar("order_id", { length: 12 }),
  source: analyticsSourceEnum("source").notNull().default("unknown"),
  deviceClass: analyticsDeviceEnum("device_class").notNull().default("other"),
  metadata: jsonb("metadata").$type<Record<string, string | number | boolean>>().notNull().default({}),
  isDevelopment: boolean("is_development").notNull().default(false),
  aggregatedAt: timestamp("aggregated_at", { withTimezone: true }),
}, (table) => ({
  occurredIdx: index("analytics_events_occurred_idx").on(table.occurredAt),
  pendingIdx: index("analytics_events_pending_idx").on(table.occurredAt).where(sql`${table.aggregatedAt} is null`),
  restaurantOccurredIdx: index("analytics_events_restaurant_occurred_idx").on(table.restaurantId, table.occurredAt),
  cityOccurredIdx: index("analytics_events_city_occurred_idx").on(table.citySlug, table.occurredAt),
  typeOccurredIdx: index("analytics_events_type_occurred_idx").on(table.type, table.occurredAt),
  orderCompletedUnq: uniqueIndex("analytics_events_order_completed_unq").on(table.orderId).where(sql`${table.type} = 'order_completed' and ${table.orderId} is not null`),
}));

export const analyticsDailyAggregates = pgTable("analytics_daily_aggregates", {
  day: varchar("day", { length: 10 }).notNull(),
  citySlug: varchar("city_slug", { length: 120 }).notNull().default(""),
  restaurantId: varchar("restaurant_id", { length: 36 }).notNull().default(""),
  itemId: varchar("item_id", { length: 36 }).notNull().default(""),
  campaignId: varchar("campaign_id", { length: 36 }).notNull().default(""),
  searchTerm: varchar("search_term", { length: 80 }).notNull().default(""),
  type: analyticsEventTypeEnum("type").notNull(),
  source: analyticsSourceEnum("source").notNull(),
  deviceClass: analyticsDeviceEnum("device_class").notNull(),
  eventCount: integer("event_count").notNull().default(0),
  zeroResultCount: integer("zero_result_count").notNull().default(0),
  engagedSeconds: integer("engaged_seconds").notNull().default(0),
}, (table) => ({
  grainUnique: uniqueIndex("analytics_daily_aggregates_grain_unq").on(table.day, table.citySlug, table.restaurantId, table.itemId, table.campaignId, table.searchTerm, table.type, table.source, table.deviceClass),
  restaurantDayIdx: index("analytics_daily_aggregates_restaurant_day_idx").on(table.restaurantId, table.day),
  cityDayIdx: index("analytics_daily_aggregates_city_day_idx").on(table.citySlug, table.day),
  typeDayIdx: index("analytics_daily_aggregates_type_day_idx").on(table.type, table.day),
  dayIdx: index("analytics_daily_aggregates_day_idx").on(table.day),
}));

/** Day-scoped pseudonymous identities support exact distinct visitor/session reports. Purge after 13 months. */
export const analyticsDailyIdentities = pgTable("analytics_daily_identities", {
  id: uuid("id").defaultRandom().primaryKey(),
  day: varchar("day", { length: 10 }).notNull(),
  citySlug: varchar("city_slug", { length: 120 }).notNull().default(""),
  restaurantId: varchar("restaurant_id", { length: 36 }).notNull().default(""),
  identityType: varchar("identity_type", { length: 10 }).notNull(),
  source: analyticsSourceEnum("source").notNull().default("unknown"),
  identityHash: varchar("identity_hash", { length: 64 }).notNull(),
}, (table) => ({
  identityUnq: uniqueIndex("analytics_daily_identities_unq").on(table.day, table.citySlug, table.restaurantId, table.identityType, table.source, table.identityHash),
  dayIdx: index("analytics_daily_identities_day_idx").on(table.day, table.identityType),
  restaurantDayIdx: index("analytics_daily_identities_restaurant_day_idx").on(table.restaurantId, table.day, table.identityType),
}));

export const analyticsVisitors = pgTable("analytics_visitors", {
  visitorHash: varchar("visitor_hash", { length: 64 }).primaryKey(),
  firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull(),
}, (table) => ({ lastSeenIdx: index("analytics_visitors_last_seen_idx").on(table.lastSeenAt) }));

// -----------------------------------------------------------------------------
// Relations
// -----------------------------------------------------------------------------
// ─── Restaurants Relations ─────────────────────────────────────────────────────
export const restaurantsRelations = relations(restaurants, ({ many }) => ({
  categories:          many(categories),
  tableCategories:     many(restaurantTableCategories),
  menuItems:           many(menuItems),
  orders:              many(orders),
  registerShifts:      many(registerShifts),
  tenantBillingLedger: many(tenantBillingLedger),
}));

export const tenantBillingLedgerRelations = relations(tenantBillingLedger, ({ one }) => ({
  restaurant: one(restaurants, { fields: [tenantBillingLedger.restaurantId], references: [restaurants.id] }),
}));

export const usersRelations = relations(users, ({ many, one }) => ({
  customerOrders:      many(orders, { relationName: "customerOrders" }),
  createdOrders:       many(orders, { relationName: "orderCreators" }),
  assignedDeliveries:  many(orders, { relationName: "riderDeliveries" }),
  waitedOrders:        many(orders, { relationName: "waiterOrders" }),
  riderProfile:        one(riderProfiles, { fields: [users.id], references: [riderProfiles.userId] }),
  staffPermissions:    one(staffPermissions, { fields: [users.id], references: [staffPermissions.userId] }),
  activityLogs:        many(activityLog),
  restaurant:          one(restaurants, { fields: [users.restaurantId], references: [restaurants.id] }),
}));



export const dealsRelations = relations(deals, ({ many }) => ({
  slots: many(dealSlots),
}));

export const dealSlotsRelations = relations(dealSlots, ({ one }) => ({
  deal: one(deals, {
    fields: [dealSlots.dealId],
    references: [deals.id],
  }),
  menuItem: one(menuItems, {
    fields: [dealSlots.menuItemId],
    references: [menuItems.id],
  }),
  category: one(categories, {
    fields: [dealSlots.categoryId],
    references: [categories.id],
  }),
}));

export const staffPermissionsRelations = relations(staffPermissions, ({ one }) => ({
  user: one(users, { fields: [staffPermissions.userId], references: [users.id] }),
}));

export const activityLogRelations = relations(activityLog, ({ one }) => ({
  user: one(users, { fields: [activityLog.userId], references: [users.id] }),
}));

export const riderProfilesRelations = relations(riderProfiles, ({ one }) => ({
  user: one(users, { fields: [riderProfiles.userId], references: [users.id] }),
}));

export const categoriesRelations = relations(categories, ({ many, one }) => ({
  restaurant: one(restaurants, { fields: [categories.restaurantId], references: [restaurants.id] }),
  menuItems:  many(menuItems),
}));

export const menuItemsRelations = relations(menuItems, ({ one, many }) => ({
  restaurant: one(restaurants, { fields: [menuItems.restaurantId], references: [restaurants.id] }),
  category:   one(categories,  { fields: [menuItems.categoryId],   references: [categories.id] }),
  variants:   many(itemVariants),
  addOns:     many(itemAddOns),
  orderItems: many(orderItems),
  reviews:    many(reviews),
}));

export const itemVariantsRelations = relations(itemVariants, ({ one }) => ({
  menuItem: one(menuItems, { fields: [itemVariants.menuItemId], references: [menuItems.id] }),
}));

export const itemAddOnsRelations = relations(itemAddOns, ({ one }) => ({
  menuItem: one(menuItems, { fields: [itemAddOns.menuItemId], references: [menuItems.id] }),
}));

export const ordersRelations = relations(orders, ({ one, many }) => ({
  restaurant: one(restaurants, { fields: [orders.restaurantId], references: [restaurants.id] }),
  customer:   one(users, { fields: [orders.customerId], references: [users.id], relationName: "customerOrders" }),
  creator:    one(users, { fields: [orders.createdById], references: [users.id], relationName: "orderCreators" }),
  rider:      one(users, { fields: [orders.riderId],    references: [users.id], relationName: "riderDeliveries" }),
  waiter:     one(users, { fields: [orders.waiterId],   references: [users.id], relationName: "waiterOrders" }),
  table:      one(restaurantTables, { fields: [orders.tableId], references: [restaurantTables.id] }),
  tableSession: one(restaurantTableSessions, { fields: [orders.tableSessionId], references: [restaurantTableSessions.id] }),
  items:      many(orderItems),
}));

export const restaurantTableCategoriesRelations = relations(restaurantTableCategories, ({ one, many }) => ({
  restaurant: one(restaurants, { fields: [restaurantTableCategories.restaurantId], references: [restaurants.id] }),
  tables: many(restaurantTables),
}));

export const restaurantTablesRelations = relations(restaurantTables, ({ one, many }) => ({
  category: one(restaurantTableCategories, { fields: [restaurantTables.categoryId], references: [restaurantTableCategories.id] }),
  orders: many(orders),
  sessions: many(restaurantTableSessions),
}));

export const restaurantTableSessionsRelations = relations(restaurantTableSessions, ({ one, many }) => ({
  restaurant: one(restaurants, { fields: [restaurantTableSessions.restaurantId], references: [restaurants.id] }),
  table: one(restaurantTables, { fields: [restaurantTableSessions.tableId], references: [restaurantTables.id] }),
  openedByUser: one(users, { fields: [restaurantTableSessions.openedBy], references: [users.id], relationName: "tableSessionOpeners" }),
  closedByUser: one(users, { fields: [restaurantTableSessions.closedBy], references: [users.id], relationName: "tableSessionClosers" }),
  orders: many(orders),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order:    one(orders,       { fields: [orderItems.orderId],    references: [orders.id] }),
  menuItem: one(menuItems,    { fields: [orderItems.menuItemId], references: [menuItems.id] }),
  variant:  one(itemVariants, { fields: [orderItems.variantId],  references: [itemVariants.id] }),
}));

export const reviewsRelations = relations(reviews, ({ one }) => ({
  menuItem: one(menuItems, { fields: [reviews.menuItemId], references: [menuItems.id] }),
}));

export const inventoryItemsRelations = relations(inventoryItems, ({ many }) => ({
  transactions: many(inventoryTransactions),
}));

export const inventoryTransactionsRelations = relations(inventoryTransactions, ({ one }) => ({
  inventoryItem: one(inventoryItems, { fields: [inventoryTransactions.inventoryItemId], references: [inventoryItems.id] }),
}));

export const shiftStatusEnum = pgEnum("shift_status", ["open", "closed"]);

export const registerShifts = pgTable(
  "register_shifts",
  {
    id:            uuid("id").defaultRandom().primaryKey(),
    // Tenant key — enforced NOT NULL after Classy Crave seed backfill
    restaurantId:  uuid("restaurant_id").references(() => restaurants.id).notNull(),
    openedById:    uuid("opened_by_id").references(() => users.id, { onDelete: "restrict" }).notNull(),
    closedById:    uuid("closed_by_id").references(() => users.id, { onDelete: "set null" }),
    openedAt:      timestamp("opened_at").defaultNow().notNull(),
    closedAt:      timestamp("closed_at"),
    startingFloat: integer("starting_float").default(0).notNull(),
    expectedCash:  integer("expected_cash").default(0).notNull(),
    actualCash:    integer("actual_cash"),
    variance:      integer("variance"),
    status:        shiftStatusEnum("status").default("open").notNull(),
    notes:         text("notes"),
  },
  (table) => ({
    statusIdx:   index("register_shifts_status_idx").on(table.status),
    openedAtIdx: index("register_shifts_opened_at_idx").on(table.openedAt),
    oneOpenShiftPerRestaurant: uniqueIndex("register_shifts_one_open_per_restaurant")
      .on(table.restaurantId).where(sql`status = 'open'`),
  })
);

export const financialEventTypeEnum = pgEnum("financial_event_type", ["payment", "refund", "adjustment"]);
export const financialEventDirectionEnum = pgEnum("financial_event_direction", ["in", "out"]);

/** Immutable money movement ledger; amounts are integer PKR rupees. */
export const financialEvents = pgTable("financial_events", {
  id: uuid("id").defaultRandom().primaryKey(),
  restaurantId: uuid("restaurant_id").references(() => restaurants.id).notNull(),
  orderId: varchar("order_id", { length: 12 }).references(() => orders.id, { onDelete: "restrict" }),
  shiftId: uuid("shift_id").references(() => registerShifts.id, { onDelete: "restrict" }),
  type: financialEventTypeEnum("type").notNull(),
  direction: financialEventDirectionEnum("direction").notNull(),
  amount: integer("amount").notNull(),
  paymentMethod: paymentMethodEnum("payment_method").notNull(),
  idempotencyKey: varchar("idempotency_key", { length: 150 }).notNull(),
  reference: varchar("reference", { length: 100 }),
  reason: varchar("reason", { length: 255 }),
  recordedBy: uuid("recorded_by").references(() => users.id, { onDelete: "set null" }),
  recordedAt: timestamp("recorded_at").defaultNow().notNull(),
}, (table) => ({
  idempotencyUnique: uniqueIndex("financial_events_tenant_idempotency_unique").on(table.restaurantId, table.idempotencyKey),
  onePaymentPerOrder: uniqueIndex("financial_events_one_payment_per_order_unique").on(table.restaurantId, table.orderId)
    .where(sql`type = 'payment' AND order_id IS NOT NULL`),
  shiftIdx: index("financial_events_tenant_shift_idx").on(table.restaurantId, table.shiftId),
  orderIdx: index("financial_events_tenant_order_idx").on(table.restaurantId, table.orderId),
  recordedIdx: index("financial_events_tenant_recorded_idx").on(table.restaurantId, table.recordedAt),
  amountCheck: check("financial_events_amount_positive", sql`amount > 0`),
}));

// -----------------------------------------------------------------------------
// Super Admin subscription billing. This ledger is intentionally separate from
// restaurant order financial events and tenant settlement balances.
// -----------------------------------------------------------------------------
export const billingSubscriptionStatusEnum = pgEnum("billing_subscription_status", ["trial", "active", "past_due", "cancelled"]);
export const billingInvoiceStatusEnum = pgEnum("billing_invoice_status", ["draft", "pending", "partially_paid", "paid", "waived", "cancelled"]);
export const billingPaymentMethodEnum = pgEnum("billing_payment_method", ["cash", "bank_transfer", "jazzcash", "easypaisa", "other"]);
export const billingPaymentKindEnum = pgEnum("billing_payment_kind", ["payment", "reversal"]);

export const billingPlans = pgTable("billing_plans", {
  slug: varchar("slug", { length: 32 }).primaryKey(),
  name: varchar("name", { length: 80 }).notNull(),
  monthlyPrice: integer("monthly_price").default(0).notNull(),
  setupFee: integer("setup_fee").default(0).notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  priceCheck: check("billing_plans_prices_nonnegative", sql`${table.monthlyPrice} >= 0 AND ${table.setupFee} >= 0`),
}));

export const restaurantSubscriptions = pgTable("restaurant_subscriptions", {
  id: uuid("id").defaultRandom().primaryKey(),
  restaurantId: uuid("restaurant_id").references(() => restaurants.id, { onDelete: "restrict" }).notNull().unique(),
  planSlug: varchar("plan_slug", { length: 32 }).references(() => billingPlans.slug, { onUpdate: "cascade", onDelete: "restrict" }).notNull(),
  status: billingSubscriptionStatusEnum("status").notNull(),
  monthlyPriceOverride: integer("monthly_price_override"),
  setupFeeOverride: integer("setup_fee_override"),
  trialStartsAt: timestamp("trial_starts_at", { withTimezone: true }),
  trialEndsAt: timestamp("trial_ends_at", { withTimezone: true }),
  startedAt: timestamp("started_at", { withTimezone: true }),
  nextBillingAt: timestamp("next_billing_at", { withTimezone: true }),
  firstMonthFree: boolean("first_month_free").default(false).notNull(),
  firstMonthFreeApplied: boolean("first_month_free_applied").default(false).notNull(),
  setupFeeApplied: boolean("setup_fee_applied").default(false).notNull(),
  foundingPrice: boolean("founding_price").default(false).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  statusNextBillingIdx: index("restaurant_subscriptions_status_next_billing_idx").on(table.status, table.nextBillingAt),
  trialEndsIdx: index("restaurant_subscriptions_trial_ends_idx").on(table.trialEndsAt),
  priceCheck: check("restaurant_subscriptions_prices_nonnegative", sql`(${table.monthlyPriceOverride} IS NULL OR ${table.monthlyPriceOverride} >= 0) AND (${table.setupFeeOverride} IS NULL OR ${table.setupFeeOverride} >= 0)`),
  trialDatesCheck: check("restaurant_subscriptions_trial_dates_ordered", sql`${table.trialEndsAt} IS NULL OR ${table.trialStartsAt} IS NOT NULL AND ${table.trialEndsAt} > ${table.trialStartsAt}`),
}));

export const billingInvoices = pgTable("billing_invoices", {
  id: uuid("id").defaultRandom().primaryKey(),
  invoiceNumber: varchar("invoice_number", { length: 40 }).notNull().unique(),
  restaurantId: uuid("restaurant_id").references(() => restaurants.id, { onDelete: "restrict" }).notNull(),
  planSlug: varchar("plan_slug", { length: 32 }).notNull(),
  planNameSnapshot: varchar("plan_name_snapshot", { length: 80 }).notNull(),
  billingPeriodStart: date("billing_period_start").notNull(),
  billingPeriodEnd: date("billing_period_end").notNull(),
  issuedAt: timestamp("issued_at", { withTimezone: true }).defaultNow().notNull(),
  dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
  subscriptionAmount: integer("subscription_amount").notNull(),
  setupFeeAmount: integer("setup_fee_amount").default(0).notNull(),
  discountAmount: integer("discount_amount").default(0).notNull(),
  totalAmount: integer("total_amount").notNull(),
  status: billingInvoiceStatusEnum("status").default("pending").notNull(),
  internalNote: varchar("internal_note", { length: 1000 }),
  createdBy: uuid("created_by").references(() => platformAdmins.id, { onDelete: "set null" }),
  closedBy: uuid("closed_by").references(() => platformAdmins.id, { onDelete: "set null" }),
  closedAt: timestamp("closed_at", { withTimezone: true }),
  closeReason: varchar("close_reason", { length: 500 }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  periodUnique: uniqueIndex("billing_invoices_restaurant_period_unique").on(table.restaurantId, table.billingPeriodStart, table.billingPeriodEnd),
  statusDueIdx: index("billing_invoices_status_due_idx").on(table.status, table.dueAt),
  restaurantCreatedIdx: index("billing_invoices_restaurant_created_idx").on(table.restaurantId, table.createdAt),
  periodCheck: check("billing_invoices_period_valid", sql`${table.billingPeriodEnd} > ${table.billingPeriodStart}`),
  amountsCheck: check("billing_invoices_amounts_nonnegative", sql`${table.subscriptionAmount} >= 0 AND ${table.setupFeeAmount} >= 0 AND ${table.discountAmount} >= 0 AND ${table.totalAmount} >= 0 AND ${table.discountAmount} <= ${table.subscriptionAmount} + ${table.setupFeeAmount} AND ${table.totalAmount} = ${table.subscriptionAmount} + ${table.setupFeeAmount} - ${table.discountAmount}`),
}));

export const billingPayments = pgTable("billing_payments", {
  id: uuid("id").defaultRandom().primaryKey(),
  invoiceId: uuid("invoice_id").references(() => billingInvoices.id, { onDelete: "restrict" }).notNull(),
  kind: billingPaymentKindEnum("kind").default("payment").notNull(),
  reversalOfId: uuid("reversal_of_id"),
  amount: integer("amount").notNull(),
  method: billingPaymentMethodEnum("method").notNull(),
  paidAt: timestamp("paid_at", { withTimezone: true }).notNull(),
  reference: varchar("reference", { length: 100 }),
  note: varchar("note", { length: 500 }),
  idempotencyKey: varchar("idempotency_key", { length: 150 }).notNull().unique(),
  recordedBy: uuid("recorded_by").references(() => platformAdmins.id, { onDelete: "set null" }),
  recordedAt: timestamp("recorded_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  invoicePaidIdx: index("billing_payments_invoice_paid_idx").on(table.invoiceId, table.paidAt),
  paidAtIdx: index("billing_payments_paid_at_idx").on(table.paidAt),
  referenceIdx: index("billing_payments_reference_idx").on(table.reference),
  amountCheck: check("billing_payments_amount_positive", sql`${table.amount} > 0`),
}));

export const billingAuditLog = pgTable("billing_audit_log", {
  id: uuid("id").defaultRandom().primaryKey(),
  restaurantId: uuid("restaurant_id").references(() => restaurants.id, { onDelete: "restrict" }).notNull(),
  invoiceId: uuid("invoice_id").references(() => billingInvoices.id, { onDelete: "restrict" }),
  actorId: uuid("actor_id").references(() => platformAdmins.id, { onDelete: "set null" }),
  action: varchar("action", { length: 80 }).notNull(),
  reason: varchar("reason", { length: 500 }),
  details: jsonb("details"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  restaurantCreatedIdx: index("billing_audit_restaurant_created_idx").on(table.restaurantId, table.createdAt),
  invoiceCreatedIdx: index("billing_audit_invoice_created_idx").on(table.invoiceId, table.createdAt),
}));

export const registerShiftsRelations = relations(registerShifts, ({ one }) => ({
  restaurant: one(restaurants, { fields: [registerShifts.restaurantId], references: [restaurants.id] }),
  openedBy:   one(users, { fields: [registerShifts.openedById], references: [users.id], relationName: "openedBy" }),
  closedBy:   one(users, { fields: [registerShifts.closedById], references: [users.id], relationName: "closedBy" }),
}));

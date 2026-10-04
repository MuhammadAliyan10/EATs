CREATE TYPE "public"."customer_account_status" AS ENUM('active', 'suspended');--> statement-breakpoint
CREATE TYPE "public"."customer_otp_purpose" AS ENUM('signup', 'password_reset');--> statement-breakpoint
CREATE TYPE "public"."customer_preference_horizon" AS ENUM('recent', 'long_term');--> statement-breakpoint
CREATE TABLE "customer_account_merges" (
	"anonymous_visitor_hash" varchar(64) PRIMARY KEY NOT NULL,
	"customer_account_id" uuid NOT NULL,
	"merged_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "customer_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"full_name" varchar(120) NOT NULL,
	"phone" varchar(11) NOT NULL,
	"password_hash" text NOT NULL,
	"phone_verified_at" timestamp with time zone,
	"status" "customer_account_status" DEFAULT 'active' NOT NULL,
	"session_version" integer DEFAULT 1 NOT NULL,
	"home_city_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "customer_addresses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_account_id" uuid NOT NULL,
	"label" varchar(40) NOT NULL,
	"address" varchar(500) NOT NULL,
	"city_slug" text,
	"latitude" numeric(10, 7),
	"longitude" numeric(10, 7),
	"instructions" varchar(300),
	"is_default" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customer_addresses_coordinates_pair" CHECK (("customer_addresses"."latitude" IS NULL) = ("customer_addresses"."longitude" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "customer_explicit_interests" (
	"customer_account_id" uuid NOT NULL,
	"tag_slug" varchar(40) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customer_explicit_interests_customer_account_id_tag_slug_pk" PRIMARY KEY("customer_account_id","tag_slug")
);
--> statement-breakpoint
CREATE TABLE "customer_favorite_items" (
	"customer_account_id" uuid NOT NULL,
	"menu_item_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customer_favorite_items_customer_account_id_menu_item_id_pk" PRIMARY KEY("customer_account_id","menu_item_id")
);
--> statement-breakpoint
CREATE TABLE "customer_favorite_restaurants" (
	"customer_account_id" uuid NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customer_favorite_restaurants_customer_account_id_restaurant_id_pk" PRIMARY KEY("customer_account_id","restaurant_id")
);
--> statement-breakpoint
CREATE TABLE "customer_otp_challenges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"phone" varchar(11) NOT NULL,
	"purpose" "customer_otp_purpose" NOT NULL,
	"code_hash" varchar(64) NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"resend_available_at" timestamp with time zone NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"consumed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customer_otp_attempts_nonnegative" CHECK ("customer_otp_challenges"."attempts" >= 0 AND "customer_otp_challenges"."attempts" <= 5)
);
--> statement-breakpoint
CREATE TABLE "customer_preference_signals" (
	"customer_account_id" uuid NOT NULL,
	"tag_slug" varchar(40) NOT NULL,
	"horizon" "customer_preference_horizon" NOT NULL,
	"weight" real DEFAULT 0 NOT NULL,
	"last_signal_at" timestamp with time zone NOT NULL,
	CONSTRAINT "customer_preference_signals_customer_account_id_tag_slug_horizon_pk" PRIMARY KEY("customer_account_id","tag_slug","horizon"),
	CONSTRAINT "customer_preference_signals_weight_bounded" CHECK ("customer_preference_signals"."weight" >= 0 AND "customer_preference_signals"."weight" <= 100)
);
--> statement-breakpoint
CREATE TABLE "deal_discovery_tags" (
	"deal_id" uuid NOT NULL,
	"tag_slug" varchar(40) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "deal_discovery_tags_deal_id_tag_slug_pk" PRIMARY KEY("deal_id","tag_slug")
);
--> statement-breakpoint
CREATE TABLE "discovery_tags" (
	"slug" varchar(40) PRIMARY KEY NOT NULL,
	"label" varchar(60) NOT NULL,
	"group" varchar(30) NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "discovery_tags_label_unique" UNIQUE("label")
);
--> statement-breakpoint
CREATE TABLE "menu_item_discovery_tags" (
	"menu_item_id" uuid NOT NULL,
	"tag_slug" varchar(40) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "menu_item_discovery_tags_menu_item_id_tag_slug_pk" PRIMARY KEY("menu_item_id","tag_slug")
);
--> statement-breakpoint
CREATE TABLE "restaurant_discovery_tags" (
	"restaurant_id" uuid NOT NULL,
	"tag_slug" varchar(40) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "restaurant_discovery_tags_restaurant_id_tag_slug_pk" PRIMARY KEY("restaurant_id","tag_slug")
);
--> statement-breakpoint
CREATE TABLE "restaurant_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"customer_account_id" uuid NOT NULL,
	"order_id" varchar(12) NOT NULL,
	"rating" integer NOT NULL,
	"comment" varchar(2000),
	"admin_response" varchar(2000),
	"responded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "restaurant_reviews_rating_range" CHECK ("restaurant_reviews"."rating" BETWEEN 1 AND 5)
);
--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "customer_account_id" uuid;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "customer_account_id" uuid;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "order_item_id" uuid;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "verified_purchase" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "customer_account_merges" ADD CONSTRAINT "customer_account_merges_customer_account_id_customer_accounts_id_fk" FOREIGN KEY ("customer_account_id") REFERENCES "public"."customer_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_accounts" ADD CONSTRAINT "customer_accounts_home_city_id_cities_id_fk" FOREIGN KEY ("home_city_id") REFERENCES "public"."cities"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_addresses" ADD CONSTRAINT "customer_addresses_customer_account_id_customer_accounts_id_fk" FOREIGN KEY ("customer_account_id") REFERENCES "public"."customer_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_addresses" ADD CONSTRAINT "customer_addresses_city_slug_cities_slug_fk" FOREIGN KEY ("city_slug") REFERENCES "public"."cities"("slug") ON DELETE restrict ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "customer_explicit_interests" ADD CONSTRAINT "customer_explicit_interests_customer_account_id_customer_accounts_id_fk" FOREIGN KEY ("customer_account_id") REFERENCES "public"."customer_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_explicit_interests" ADD CONSTRAINT "customer_explicit_interests_tag_slug_discovery_tags_slug_fk" FOREIGN KEY ("tag_slug") REFERENCES "public"."discovery_tags"("slug") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_favorite_items" ADD CONSTRAINT "customer_favorite_items_customer_account_id_customer_accounts_id_fk" FOREIGN KEY ("customer_account_id") REFERENCES "public"."customer_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_favorite_items" ADD CONSTRAINT "customer_favorite_items_menu_item_id_menu_items_id_fk" FOREIGN KEY ("menu_item_id") REFERENCES "public"."menu_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_favorite_restaurants" ADD CONSTRAINT "customer_favorite_restaurants_customer_account_id_customer_accounts_id_fk" FOREIGN KEY ("customer_account_id") REFERENCES "public"."customer_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_favorite_restaurants" ADD CONSTRAINT "customer_favorite_restaurants_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_preference_signals" ADD CONSTRAINT "customer_preference_signals_customer_account_id_customer_accounts_id_fk" FOREIGN KEY ("customer_account_id") REFERENCES "public"."customer_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_preference_signals" ADD CONSTRAINT "customer_preference_signals_tag_slug_discovery_tags_slug_fk" FOREIGN KEY ("tag_slug") REFERENCES "public"."discovery_tags"("slug") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deal_discovery_tags" ADD CONSTRAINT "deal_discovery_tags_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deal_discovery_tags" ADD CONSTRAINT "deal_discovery_tags_tag_slug_discovery_tags_slug_fk" FOREIGN KEY ("tag_slug") REFERENCES "public"."discovery_tags"("slug") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menu_item_discovery_tags" ADD CONSTRAINT "menu_item_discovery_tags_menu_item_id_menu_items_id_fk" FOREIGN KEY ("menu_item_id") REFERENCES "public"."menu_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menu_item_discovery_tags" ADD CONSTRAINT "menu_item_discovery_tags_tag_slug_discovery_tags_slug_fk" FOREIGN KEY ("tag_slug") REFERENCES "public"."discovery_tags"("slug") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "restaurant_discovery_tags" ADD CONSTRAINT "restaurant_discovery_tags_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "restaurant_discovery_tags" ADD CONSTRAINT "restaurant_discovery_tags_tag_slug_discovery_tags_slug_fk" FOREIGN KEY ("tag_slug") REFERENCES "public"."discovery_tags"("slug") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "restaurant_reviews" ADD CONSTRAINT "restaurant_reviews_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "restaurant_reviews" ADD CONSTRAINT "restaurant_reviews_customer_account_id_customer_accounts_id_fk" FOREIGN KEY ("customer_account_id") REFERENCES "public"."customer_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "restaurant_reviews" ADD CONSTRAINT "restaurant_reviews_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "customer_account_merges_customer_idx" ON "customer_account_merges" USING btree ("customer_account_id","merged_at");--> statement-breakpoint
CREATE UNIQUE INDEX "customer_accounts_phone_unq" ON "customer_accounts" USING btree ("phone");--> statement-breakpoint
CREATE INDEX "customer_accounts_home_city_idx" ON "customer_accounts" USING btree ("home_city_id");--> statement-breakpoint
CREATE INDEX "customer_addresses_owner_idx" ON "customer_addresses" USING btree ("customer_account_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "customer_addresses_one_default_unq" ON "customer_addresses" USING btree ("customer_account_id") WHERE "customer_addresses"."is_default";--> statement-breakpoint
CREATE INDEX "customer_explicit_interests_tag_owner_idx" ON "customer_explicit_interests" USING btree ("tag_slug","customer_account_id");--> statement-breakpoint
CREATE INDEX "customer_favorite_items_item_idx" ON "customer_favorite_items" USING btree ("menu_item_id","customer_account_id");--> statement-breakpoint
CREATE INDEX "customer_favorite_restaurants_restaurant_idx" ON "customer_favorite_restaurants" USING btree ("restaurant_id","customer_account_id");--> statement-breakpoint
CREATE INDEX "customer_otp_phone_purpose_idx" ON "customer_otp_challenges" USING btree ("phone","purpose","created_at");--> statement-breakpoint
CREATE INDEX "customer_otp_expiry_idx" ON "customer_otp_challenges" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "customer_preference_signals_tag_horizon_idx" ON "customer_preference_signals" USING btree ("tag_slug","horizon","weight");--> statement-breakpoint
CREATE INDEX "deal_discovery_tags_tag_deal_idx" ON "deal_discovery_tags" USING btree ("tag_slug","deal_id");--> statement-breakpoint
CREATE INDEX "discovery_tags_active_order_idx" ON "discovery_tags" USING btree ("is_active","sort_order");--> statement-breakpoint
CREATE INDEX "menu_item_discovery_tags_tag_item_idx" ON "menu_item_discovery_tags" USING btree ("tag_slug","menu_item_id");--> statement-breakpoint
CREATE INDEX "restaurant_discovery_tags_tag_restaurant_idx" ON "restaurant_discovery_tags" USING btree ("tag_slug","restaurant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "restaurant_reviews_customer_restaurant_unq" ON "restaurant_reviews" USING btree ("customer_account_id","restaurant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "restaurant_reviews_order_unq" ON "restaurant_reviews" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "restaurant_reviews_restaurant_created_idx" ON "restaurant_reviews" USING btree ("restaurant_id","created_at");--> statement-breakpoint
CREATE INDEX "restaurant_reviews_verified_rating_idx" ON "restaurant_reviews" USING btree ("restaurant_id","rating","created_at");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_customer_account_id_customer_accounts_id_fk" FOREIGN KEY ("customer_account_id") REFERENCES "public"."customer_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_customer_account_id_customer_accounts_id_fk" FOREIGN KEY ("customer_account_id") REFERENCES "public"."customer_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_order_item_id_order_items_id_fk" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "orders_customer_account_created_idx" ON "orders" USING btree ("customer_account_id","created_at");--> statement-breakpoint
CREATE INDEX "reviews_item_verified_created_idx" ON "reviews" USING btree ("menu_item_id","verified_purchase","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "reviews_customer_item_verified_unq" ON "reviews" USING btree ("customer_account_id","menu_item_id") WHERE "reviews"."verified_purchase" AND "reviews"."customer_account_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "reviews_order_item_unq" ON "reviews" USING btree ("order_item_id") WHERE "reviews"."order_item_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_rating_range" CHECK ("reviews"."rating" BETWEEN 1 AND 5);--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_verified_identity_required" CHECK (NOT "reviews"."verified_purchase" OR ("reviews"."customer_account_id" IS NOT NULL AND "reviews"."order_item_id" IS NOT NULL));
--> statement-breakpoint
INSERT INTO "discovery_tags" ("slug", "label", "group", "sort_order") VALUES
	('spicy', 'Spicy', 'taste', 10),
	('sweet', 'Sweet', 'taste', 20),
	('vegetarian', 'Vegetarian', 'diet', 30),
	('desi', 'Desi', 'cuisine', 40),
	('breakfast', 'Breakfast', 'meal', 50),
	('burgers', 'Burgers', 'cuisine', 60),
	('pizza', 'Pizza', 'cuisine', 70),
	('bbq', 'BBQ', 'cuisine', 80),
	('desserts', 'Desserts', 'meal', 90),
	('tea-coffee', 'Tea & Coffee', 'drink', 100),
	('drinks', 'Drinks', 'drink', 110)
ON CONFLICT ("slug") DO NOTHING;
--> statement-breakpoint
INSERT INTO "menu_item_discovery_tags" ("menu_item_id", "tag_slug")
SELECT mi."id", mapped."tag_slug"
FROM "menu_items" mi
CROSS JOIN LATERAL (VALUES
	('isSpicy', 'spicy'), ('isVeg', 'vegetarian'), ('isSweet', 'sweet'), ('isDrink', 'drinks')
) AS mapped("flag", "tag_slug")
WHERE coalesce(mi."tags" ->> mapped."flag", 'false') = 'true'
ON CONFLICT ("menu_item_id", "tag_slug") DO NOTHING;
--> statement-breakpoint
INSERT INTO "menu_item_discovery_tags" ("menu_item_id", "tag_slug")
SELECT mi."id", tag."slug"
FROM "menu_items" mi
INNER JOIN "categories" c ON c."id" = mi."category_id" AND c."restaurant_id" = mi."restaurant_id"
INNER JOIN "discovery_tags" tag ON lower(regexp_replace(trim(c."name"), '[^a-zA-Z0-9]+', '-', 'g')) = tag."slug"
WHERE tag."group" IN ('cuisine', 'meal', 'drink')
ON CONFLICT ("menu_item_id", "tag_slug") DO NOTHING;
--> statement-breakpoint
INSERT INTO "restaurant_discovery_tags" ("restaurant_id", "tag_slug")
SELECT DISTINCT r."id", tag."slug"
FROM "restaurants" r
CROSS JOIN LATERAL unnest(r."discovery_keywords") keyword("value")
INNER JOIN "discovery_tags" tag ON lower(regexp_replace(trim(keyword."value"), '[^a-zA-Z0-9]+', '-', 'g')) = tag."slug"
ON CONFLICT ("restaurant_id", "tag_slug") DO NOTHING;

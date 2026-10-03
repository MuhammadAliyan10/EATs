CREATE TYPE "public"."analytics_device" AS ENUM('mobile', 'desktop', 'tablet', 'other');--> statement-breakpoint
CREATE TYPE "public"."analytics_event_type" AS ENUM('marketplace_view', 'search_performed', 'restaurant_impression', 'restaurant_view', 'item_impression', 'item_view', 'add_to_cart', 'checkout_started', 'order_completed', 'campaign_impression', 'campaign_clicked', 'phone_clicked', 'location_clicked', 'social_clicked', 'engagement_summary');--> statement-breakpoint
CREATE TYPE "public"."analytics_source" AS ENUM('marketplace', 'search', 'direct', 'qr', 'social', 'campaign', 'external', 'unknown');--> statement-breakpoint
CREATE TABLE "analytics_daily_aggregates" (
	"day" varchar(10) NOT NULL,
	"city_slug" varchar(120) DEFAULT '' NOT NULL,
	"restaurant_id" varchar(36) DEFAULT '' NOT NULL,
	"item_id" varchar(36) DEFAULT '' NOT NULL,
	"campaign_id" varchar(36) DEFAULT '' NOT NULL,
	"type" "analytics_event_type" NOT NULL,
	"source" "analytics_source" NOT NULL,
	"device_class" "analytics_device" NOT NULL,
	"event_count" integer DEFAULT 0 NOT NULL,
	"engaged_seconds" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "analytics_daily_identities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"day" varchar(10) NOT NULL,
	"city_slug" varchar(120) DEFAULT '' NOT NULL,
	"restaurant_id" varchar(36) DEFAULT '' NOT NULL,
	"identity_type" varchar(10) NOT NULL,
	"identity_hash" varchar(64) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "analytics_events" (
	"event_id" uuid PRIMARY KEY NOT NULL,
	"type" "analytics_event_type" NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"visitor_hash" varchar(64),
	"session_hash" varchar(64),
	"city_slug" varchar(120) DEFAULT '' NOT NULL,
	"restaurant_id" uuid,
	"item_id" uuid,
	"campaign_id" uuid,
	"source" "analytics_source" DEFAULT 'unknown' NOT NULL,
	"device_class" "analytics_device" DEFAULT 'other' NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"is_development" boolean DEFAULT false NOT NULL,
	"aggregated_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "analytics_visitors" (
	"visitor_hash" varchar(64) PRIMARY KEY NOT NULL,
	"first_seen_at" timestamp with time zone NOT NULL,
	"last_seen_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "analytics_daily_aggregates_grain_unq" ON "analytics_daily_aggregates" USING btree ("day","city_slug","restaurant_id","item_id","campaign_id","type","source","device_class");--> statement-breakpoint
CREATE INDEX "analytics_daily_aggregates_restaurant_day_idx" ON "analytics_daily_aggregates" USING btree ("restaurant_id","day");--> statement-breakpoint
CREATE INDEX "analytics_daily_aggregates_city_day_idx" ON "analytics_daily_aggregates" USING btree ("city_slug","day");--> statement-breakpoint
CREATE INDEX "analytics_daily_aggregates_type_day_idx" ON "analytics_daily_aggregates" USING btree ("type","day");--> statement-breakpoint
CREATE UNIQUE INDEX "analytics_daily_identities_unq" ON "analytics_daily_identities" USING btree ("day","city_slug","restaurant_id","identity_type","identity_hash");--> statement-breakpoint
CREATE INDEX "analytics_daily_identities_day_idx" ON "analytics_daily_identities" USING btree ("day","identity_type");--> statement-breakpoint
CREATE INDEX "analytics_daily_identities_restaurant_day_idx" ON "analytics_daily_identities" USING btree ("restaurant_id","day","identity_type");--> statement-breakpoint
CREATE INDEX "analytics_events_occurred_idx" ON "analytics_events" USING btree ("occurred_at");--> statement-breakpoint
CREATE INDEX "analytics_events_pending_idx" ON "analytics_events" USING btree ("occurred_at") WHERE "analytics_events"."aggregated_at" is null;--> statement-breakpoint
CREATE INDEX "analytics_events_restaurant_occurred_idx" ON "analytics_events" USING btree ("restaurant_id","occurred_at");--> statement-breakpoint
CREATE INDEX "analytics_events_city_occurred_idx" ON "analytics_events" USING btree ("city_slug","occurred_at");--> statement-breakpoint
CREATE INDEX "analytics_events_type_occurred_idx" ON "analytics_events" USING btree ("type","occurred_at");--> statement-breakpoint
CREATE INDEX "analytics_visitors_last_seen_idx" ON "analytics_visitors" USING btree ("last_seen_at");
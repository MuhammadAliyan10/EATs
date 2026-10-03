DROP INDEX "analytics_daily_identities_unq";--> statement-breakpoint
ALTER TABLE "analytics_daily_aggregates" ADD COLUMN "zero_result_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "analytics_daily_identities" ADD COLUMN "source" "analytics_source" DEFAULT 'unknown' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "analytics_daily_identities_unq" ON "analytics_daily_identities" USING btree ("day","city_slug","restaurant_id","identity_type","source","identity_hash");
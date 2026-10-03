DROP INDEX "analytics_daily_aggregates_grain_unq";--> statement-breakpoint
ALTER TABLE "analytics_daily_aggregates" ADD COLUMN "search_term" varchar(80) DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "analytics_events" ADD COLUMN "order_id" varchar(12);--> statement-breakpoint
CREATE UNIQUE INDEX "analytics_events_order_completed_unq" ON "analytics_events" USING btree ("order_id") WHERE "analytics_events"."type" = 'order_completed' and "analytics_events"."order_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "analytics_daily_aggregates_grain_unq" ON "analytics_daily_aggregates" USING btree ("day","city_slug","restaurant_id","item_id","campaign_id","search_term","type","source","device_class");
ALTER TABLE "activity_log" DROP CONSTRAINT "activity_log_restaurant_id_restaurants_id_fk";
--> statement-breakpoint
ALTER TABLE "activity_log" ADD CONSTRAINT "activity_log_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
-- Existing unowned rows remain quarantined. NOT VALID skips only the historical
-- validation scan; PostgreSQL still enforces this constraint for every new row.
ALTER TABLE "outbound_messages" ADD CONSTRAINT "outbound_messages_restaurant_id_required" CHECK ("restaurant_id" IS NOT NULL) NOT VALID;

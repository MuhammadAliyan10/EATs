ALTER TABLE "activity_log" ADD COLUMN "restaurant_id" uuid;--> statement-breakpoint
ALTER TABLE "outbound_messages" ADD COLUMN "restaurant_id" uuid;--> statement-breakpoint
ALTER TABLE "activity_log" ADD CONSTRAINT "activity_log_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outbound_messages" ADD CONSTRAINT "outbound_messages_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "activity_log_restaurant_created_idx" ON "activity_log" USING btree ("restaurant_id","created_at");--> statement-breakpoint
CREATE INDEX "outbound_messages_tenant_created_idx" ON "outbound_messages" USING btree ("restaurant_id","created_at");--> statement-breakpoint
CREATE INDEX "outbound_messages_tenant_status_idx" ON "outbound_messages" USING btree ("restaurant_id","status","next_retry_at");
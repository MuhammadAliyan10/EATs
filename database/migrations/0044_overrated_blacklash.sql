ALTER TABLE "coupons" ADD COLUMN "restaurant_id" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "restaurant_id" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "restaurant_tables" ADD COLUMN "restaurant_id" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "coupons" ADD CONSTRAINT "coupons_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "restaurant_tables" ADD CONSTRAINT "restaurant_tables_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "coupons_tenant_idx" ON "coupons" USING btree ("restaurant_id");--> statement-breakpoint
CREATE INDEX "deals_tenant_idx" ON "deals" USING btree ("restaurant_id");--> statement-breakpoint
CREATE INDEX "orders_tenant_status_created_idx" ON "orders" USING btree ("restaurant_id","status","created_at");--> statement-breakpoint
CREATE INDEX "restaurant_tables_tenant_idx" ON "restaurant_tables" USING btree ("restaurant_id");--> statement-breakpoint
CREATE INDEX "store_settings_tenant_idx" ON "store_settings" USING btree ("restaurant_id");--> statement-breakpoint
CREATE INDEX "users_tenant_idx" ON "users" USING btree ("restaurant_id");
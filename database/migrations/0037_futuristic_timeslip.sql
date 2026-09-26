CREATE TABLE "restaurants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"latitude" numeric(10, 7) NOT NULL,
	"longitude" numeric(10, 7) NOT NULL,
	"base_delivery_fee" integer DEFAULT 50 NOT NULL,
	"base_delivery_distance_km" numeric(4, 1) DEFAULT '2.0' NOT NULL,
	"extra_fee_per_km" integer DEFAULT 20 NOT NULL,
	"max_delivery_radius_km" numeric(4, 1) DEFAULT '7.0' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "restaurants_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "restaurant_id" uuid;--> statement-breakpoint
ALTER TABLE "menu_items" ADD COLUMN "restaurant_id" uuid;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "restaurant_id" uuid;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "delivery_latitude" numeric(10, 7);--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "delivery_longitude" numeric(10, 7);--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "delivery_distance_km" numeric(5, 2);--> statement-breakpoint
ALTER TABLE "register_shifts" ADD COLUMN "restaurant_id" uuid;--> statement-breakpoint
ALTER TABLE "store_settings" ADD COLUMN "restaurant_id" uuid;--> statement-breakpoint
ALTER TABLE "whatsapp_sessions" ADD COLUMN "tenant_restaurant_id" uuid;--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menu_items" ADD CONSTRAINT "menu_items_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "register_shifts" ADD CONSTRAINT "register_shifts_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_settings" ADD CONSTRAINT "store_settings_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_sessions" ADD CONSTRAINT "whatsapp_sessions_tenant_restaurant_id_restaurants_id_fk" FOREIGN KEY ("tenant_restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "categories_tenant_idx" ON "categories" USING btree ("restaurant_id");--> statement-breakpoint
CREATE INDEX "menu_items_tenant_idx" ON "menu_items" USING btree ("restaurant_id");--> statement-breakpoint
CREATE INDEX "orders_tenant_idx" ON "orders" USING btree ("restaurant_id");
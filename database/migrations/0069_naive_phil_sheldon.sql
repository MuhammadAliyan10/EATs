CREATE TABLE "marketplace_content" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"type" varchar(24) NOT NULL,
	"collection_type" varchar(24),
	"internal_name" varchar(120) NOT NULL,
	"title" varchar(100) NOT NULL,
	"subtitle" varchar(180),
	"message" varchar(500),
	"image_url" varchar(500),
	"mobile_image_url" varchar(500),
	"cta_label" varchar(40),
	"cta_type" varchar(24),
	"cta_restaurant_id" uuid,
	"city_slug" text,
	"capability" varchar(16) DEFAULT 'all' NOT NULL,
	"status" varchar(16) DEFAULT 'draft' NOT NULL,
	"priority" integer DEFAULT 0 NOT NULL,
	"section_order" integer DEFAULT 0 NOT NULL,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"created_by" uuid,
	"updated_by" uuid,
	"published_at" timestamp with time zone,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "marketplace_content_dates_valid" CHECK ("marketplace_content"."ends_at" is null or "marketplace_content"."starts_at" is null or "marketplace_content"."ends_at" > "marketplace_content"."starts_at"),
	CONSTRAINT "marketplace_content_status_valid" CHECK ("marketplace_content"."status" in ('draft', 'scheduled', 'published', 'archived')),
	CONSTRAINT "marketplace_content_type_valid" CHECK ("marketplace_content"."type" in ('hero', 'banner', 'collection', 'announcement')),
	CONSTRAINT "marketplace_content_capability_valid" CHECK ("marketplace_content"."capability" in ('all', 'delivery', 'pickup', 'dine_in'))
);
--> statement-breakpoint
CREATE TABLE "marketplace_content_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"content_id" uuid NOT NULL,
	"entity_type" varchar(16) NOT NULL,
	"restaurant_id" uuid,
	"menu_item_id" uuid,
	"deal_id" uuid,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "marketplace_content_entries_one_entity" CHECK (num_nonnulls("marketplace_content_entries"."restaurant_id", "marketplace_content_entries"."menu_item_id", "marketplace_content_entries"."deal_id") <= 1),
	CONSTRAINT "marketplace_content_entries_entity_type_valid" CHECK ("marketplace_content_entries"."entity_type" in ('restaurant', 'item', 'deal'))
);
--> statement-breakpoint
ALTER TABLE "marketplace_content" ADD CONSTRAINT "marketplace_content_cta_restaurant_id_restaurants_id_fk" FOREIGN KEY ("cta_restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketplace_content" ADD CONSTRAINT "marketplace_content_city_slug_cities_slug_fk" FOREIGN KEY ("city_slug") REFERENCES "public"."cities"("slug") ON DELETE set null ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "marketplace_content" ADD CONSTRAINT "marketplace_content_created_by_platform_admins_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."platform_admins"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketplace_content" ADD CONSTRAINT "marketplace_content_updated_by_platform_admins_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."platform_admins"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketplace_content_entries" ADD CONSTRAINT "marketplace_content_entries_content_id_marketplace_content_id_fk" FOREIGN KEY ("content_id") REFERENCES "public"."marketplace_content"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketplace_content_entries" ADD CONSTRAINT "marketplace_content_entries_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketplace_content_entries" ADD CONSTRAINT "marketplace_content_entries_menu_item_id_menu_items_id_fk" FOREIGN KEY ("menu_item_id") REFERENCES "public"."menu_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketplace_content_entries" ADD CONSTRAINT "marketplace_content_entries_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "marketplace_content_live_city_idx" ON "marketplace_content" USING btree ("city_slug","status","type","starts_at","ends_at");--> statement-breakpoint
CREATE INDEX "marketplace_content_listing_idx" ON "marketplace_content" USING btree ("type","status","updated_at");--> statement-breakpoint
CREATE INDEX "marketplace_content_city_order_idx" ON "marketplace_content" USING btree ("city_slug","section_order");--> statement-breakpoint
CREATE INDEX "marketplace_content_entries_order_idx" ON "marketplace_content_entries" USING btree ("content_id","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "marketplace_content_entries_restaurant_unique" ON "marketplace_content_entries" USING btree ("content_id","restaurant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "marketplace_content_entries_item_unique" ON "marketplace_content_entries" USING btree ("content_id","menu_item_id");--> statement-breakpoint
CREATE UNIQUE INDEX "marketplace_content_entries_deal_unique" ON "marketplace_content_entries" USING btree ("content_id","deal_id");

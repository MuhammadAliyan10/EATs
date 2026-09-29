CREATE TABLE "tenant_settings" (
	"key" varchar(100) NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"value" text NOT NULL,
	"updated_at" timestamp DEFAULT now(),
	CONSTRAINT "tenant_settings_restaurant_id_key_pk" PRIMARY KEY("restaurant_id","key")
);
--> statement-breakpoint
ALTER TABLE "tenant_settings" ADD CONSTRAINT "tenant_settings_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
INSERT INTO "tenant_settings" ("key", "restaurant_id", "value", "updated_at")
SELECT "key", "restaurant_id", "value", "updated_at" FROM "store_settings"
ON CONFLICT ("restaurant_id", "key") DO NOTHING;--> statement-breakpoint
CREATE INDEX "tenant_settings_tenant_idx" ON "tenant_settings" USING btree ("restaurant_id");

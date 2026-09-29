CREATE TABLE "restaurant_table_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"name" varchar(40) NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "restaurant_table_categories_tenant_name_unique" UNIQUE("restaurant_id","name")
);
--> statement-breakpoint
ALTER TABLE "restaurant_tables" ADD COLUMN "category_id" uuid;--> statement-breakpoint
INSERT INTO "restaurant_table_categories" ("restaurant_id", "name")
SELECT "id", 'General' FROM "restaurants";
--> statement-breakpoint
INSERT INTO "restaurant_table_categories" ("restaurant_id", "name")
SELECT DISTINCT "restaurant_id", CASE "table_zone" WHEN 'outdoor' THEN 'Outdoor' WHEN 'family' THEN 'Family' END
FROM "restaurant_tables" WHERE "table_zone" IN ('outdoor', 'family');
--> statement-breakpoint
UPDATE "restaurant_tables" AS t SET "category_id" = c."id"
FROM "restaurant_table_categories" AS c
WHERE c."restaurant_id" = t."restaurant_id"
  AND c."name" = CASE t."table_zone" WHEN 'outdoor' THEN 'Outdoor' WHEN 'family' THEN 'Family' ELSE 'General' END;
--> statement-breakpoint
ALTER TABLE "restaurant_tables" ALTER COLUMN "category_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "restaurant_table_categories" ADD CONSTRAINT "restaurant_table_categories_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "restaurant_table_categories_tenant_idx" ON "restaurant_table_categories" USING btree ("restaurant_id");--> statement-breakpoint
ALTER TABLE "restaurant_tables" ADD CONSTRAINT "restaurant_tables_category_id_restaurant_table_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."restaurant_table_categories"("id") ON DELETE restrict ON UPDATE no action;

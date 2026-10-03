ALTER TABLE "cities" ADD COLUMN "map_region_code" text;--> statement-breakpoint
ALTER TABLE "cities" ADD CONSTRAINT "cities_map_region_code_unique" UNIQUE("map_region_code");
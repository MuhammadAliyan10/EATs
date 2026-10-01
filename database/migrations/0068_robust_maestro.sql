CREATE TABLE "cities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(120) NOT NULL,
	"slug" text NOT NULL,
	"country" varchar(80) DEFAULT 'Pakistan' NOT NULL,
	"region" varchar(120),
	"priority" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "cities_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
-- Preserve every existing tenant city value exactly. Slugs that cannot be
-- normalized safely are seeded inactive and flagged by the Cities UI for review.
INSERT INTO "cities" ("name", "slug", "country", "is_active")
SELECT
  CASE
    WHEN trim(city_slug) = '' THEN 'Unresolved legacy city'
    WHEN city_slug = 'sillanwalieats' THEN 'Sillanwali'
    WHEN city_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' THEN initcap(replace(city_slug, '-', ' '))
    ELSE 'Review legacy city: ' || left(city_slug, 96)
  END,
  city_slug,
  'Pakistan',
  bool_or(is_active) AND city_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
FROM "restaurants"
GROUP BY city_slug
UNION ALL
SELECT 'Sillanwali', 'sillanwalieats', 'Pakistan', false
WHERE NOT EXISTS (SELECT 1 FROM "restaurants")
ON CONFLICT ("slug") DO NOTHING;
--> statement-breakpoint
ALTER TABLE "restaurants" ADD CONSTRAINT "restaurants_city_slug_cities_slug_fk" FOREIGN KEY ("city_slug") REFERENCES "public"."cities"("slug") ON DELETE restrict ON UPDATE cascade;

CREATE TABLE "restaurant_table_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"table_id" uuid NOT NULL,
	"opened_by" uuid,
	"closed_by" uuid,
	"is_open" boolean DEFAULT true NOT NULL,
	"opened_at" timestamp DEFAULT now() NOT NULL,
	"closed_at" timestamp
);
--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "table_session_id" uuid;--> statement-breakpoint
-- Normalize legacy dine-in table names before backfilling open table sessions.
UPDATE "orders" AS o
SET "table_id" = t."id"
FROM "restaurant_tables" AS t
WHERE o."restaurant_id" = t."restaurant_id"
  AND o."order_type" = 'dine_in'
  AND o."table_id" IS NULL
  AND o."table_number" = t."name";--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "orders" AS o
    LEFT JOIN "restaurant_tables" AS t
      ON t."id" = o."table_id" AND t."restaurant_id" = o."restaurant_id"
    WHERE o."order_type" = 'dine_in'
      AND o."status" IN ('pending', 'approved', 'preparing', 'ready_for_pickup', 'delayed')
      AND t."id" IS NULL
  ) THEN
    RAISE EXCEPTION 'Cannot backfill dine-in sessions: an active dine-in order has no matching restaurant table';
  END IF;
END $$;--> statement-breakpoint
WITH occupied_tables AS (
  SELECT o."restaurant_id", o."table_id", min(o."created_at") AS "opened_at"
  FROM "orders" AS o
  INNER JOIN "restaurant_tables" AS t
    ON t."id" = o."table_id" AND t."restaurant_id" = o."restaurant_id"
  WHERE o."order_type" = 'dine_in'
    AND o."status" IN ('pending', 'approved', 'preparing', 'ready_for_pickup', 'delayed')
  GROUP BY o."restaurant_id", o."table_id"
)
INSERT INTO "restaurant_table_sessions" ("restaurant_id", "table_id", "is_open", "opened_at")
SELECT "restaurant_id", "table_id", true, coalesce("opened_at", now())
FROM occupied_tables;--> statement-breakpoint
UPDATE "orders" AS o
SET "table_session_id" = s."id"
FROM "restaurant_table_sessions" AS s
WHERE s."restaurant_id" = o."restaurant_id"
  AND s."table_id" = o."table_id"
  AND s."is_open" = true
  AND o."order_type" = 'dine_in'
  AND o."status" IN ('pending', 'approved', 'preparing', 'ready_for_pickup', 'delayed');--> statement-breakpoint
ALTER TABLE "restaurant_table_sessions" ADD CONSTRAINT "restaurant_table_sessions_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "restaurant_table_sessions" ADD CONSTRAINT "restaurant_table_sessions_table_id_restaurant_tables_id_fk" FOREIGN KEY ("table_id") REFERENCES "public"."restaurant_tables"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "restaurant_table_sessions" ADD CONSTRAINT "restaurant_table_sessions_opened_by_users_id_fk" FOREIGN KEY ("opened_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "restaurant_table_sessions" ADD CONSTRAINT "restaurant_table_sessions_closed_by_users_id_fk" FOREIGN KEY ("closed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "restaurant_table_sessions_tenant_table_idx" ON "restaurant_table_sessions" USING btree ("restaurant_id","table_id");--> statement-breakpoint
CREATE UNIQUE INDEX "restaurant_table_sessions_one_open_per_table_uq" ON "restaurant_table_sessions" USING btree ("table_id") WHERE "restaurant_table_sessions"."is_open" = true;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_table_session_id_restaurant_table_sessions_id_fk" FOREIGN KEY ("table_session_id") REFERENCES "public"."restaurant_table_sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "orders_table_session_idx" ON "orders" USING btree ("restaurant_id","table_session_id","created_at");

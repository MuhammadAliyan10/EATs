ALTER TABLE "orders" ADD COLUMN "batch_number" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
WITH session_batches AS (
  SELECT "id", row_number() OVER (PARTITION BY "table_session_id" ORDER BY "created_at" ASC NULLS FIRST, "id" ASC)::int AS "batch_number"
  FROM "orders"
  WHERE "table_session_id" IS NOT NULL
)
UPDATE "orders" AS o SET "batch_number" = b."batch_number"
FROM session_batches AS b WHERE b."id" = o."id";--> statement-breakpoint
CREATE UNIQUE INDEX "orders_table_session_batch_uq" ON "orders" USING btree ("table_session_id","batch_number");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_batch_number_positive" CHECK ("batch_number" >= 1);

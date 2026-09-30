ALTER TABLE "restaurant_tables" ADD COLUMN "qr_token" varchar(43);--> statement-breakpoint
CREATE UNIQUE INDEX "restaurant_tables_qr_token_unique" ON "restaurant_tables" USING btree ("qr_token");
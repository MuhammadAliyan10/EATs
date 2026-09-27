ALTER TABLE "inventory_items" ADD COLUMN "restaurant_id" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "inventory_transactions" ADD COLUMN "restaurant_id" uuid NOT NULL;
CREATE TABLE "tenant_billing_ledger" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"order_id" varchar(12),
	"amount" integer NOT NULL,
	"balance_after" integer NOT NULL,
	"description" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "restaurants" ADD COLUMN "contact_name" varchar(120);--> statement-breakpoint
ALTER TABLE "restaurants" ADD COLUMN "contact_phone" varchar(20);--> statement-breakpoint
ALTER TABLE "restaurants" ADD COLUMN "commission_rate" numeric(4, 2) DEFAULT '0.00' NOT NULL;--> statement-breakpoint
ALTER TABLE "restaurants" ADD COLUMN "fixed_fee_per_order" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "restaurants" ADD COLUMN "current_balance" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "tenant_billing_ledger" ADD CONSTRAINT "tenant_billing_ledger_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tenant_billing_ledger_tenant_idx" ON "tenant_billing_ledger" USING btree ("restaurant_id");
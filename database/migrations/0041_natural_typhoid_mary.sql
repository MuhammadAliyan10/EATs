CREATE TYPE "public"."ledger_entry_type" AS ENUM('commission', 'fixed_fee', 'settlement', 'refund', 'adjustment');--> statement-breakpoint
CREATE TYPE "public"."subscription_tier" AS ENUM('starter', 'pro', 'enterprise');--> statement-breakpoint
CREATE TABLE "platform_settings" (
	"key" varchar(100) PRIMARY KEY NOT NULL,
	"value" text NOT NULL,
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "restaurants" ADD COLUMN "subscription_tier" "subscription_tier" DEFAULT 'starter' NOT NULL;--> statement-breakpoint
ALTER TABLE "restaurants" ADD COLUMN "features" jsonb DEFAULT '{"whatsapp":true,"qr":true,"delivery":true,"dineIn":true,"onlineStore":true}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "tenant_billing_ledger" ADD COLUMN "entry_type" "ledger_entry_type" DEFAULT 'commission' NOT NULL;
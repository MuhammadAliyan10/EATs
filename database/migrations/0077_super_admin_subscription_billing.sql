CREATE TYPE "public"."billing_invoice_status" AS ENUM('draft', 'pending', 'partially_paid', 'paid', 'waived', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."billing_payment_kind" AS ENUM('payment', 'reversal');--> statement-breakpoint
CREATE TYPE "public"."billing_payment_method" AS ENUM('cash', 'bank_transfer', 'jazzcash', 'easypaisa', 'other');--> statement-breakpoint
CREATE TYPE "public"."billing_subscription_status" AS ENUM('trial', 'active', 'past_due', 'cancelled');--> statement-breakpoint
CREATE TABLE "billing_audit_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"invoice_id" uuid,
	"actor_id" uuid,
	"action" varchar(80) NOT NULL,
	"reason" varchar(500),
	"details" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "billing_invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"invoice_number" varchar(40) NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"plan_slug" varchar(32) NOT NULL,
	"plan_name_snapshot" varchar(80) NOT NULL,
	"billing_period_start" date NOT NULL,
	"billing_period_end" date NOT NULL,
	"issued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"subscription_amount" integer NOT NULL,
	"setup_fee_amount" integer DEFAULT 0 NOT NULL,
	"discount_amount" integer DEFAULT 0 NOT NULL,
	"total_amount" integer NOT NULL,
	"status" "billing_invoice_status" DEFAULT 'pending' NOT NULL,
	"internal_note" varchar(1000),
	"created_by" uuid,
	"closed_by" uuid,
	"closed_at" timestamp with time zone,
	"close_reason" varchar(500),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "billing_invoices_invoice_number_unique" UNIQUE("invoice_number"),
	CONSTRAINT "billing_invoices_period_valid" CHECK ("billing_invoices"."billing_period_end" > "billing_invoices"."billing_period_start"),
	CONSTRAINT "billing_invoices_amounts_nonnegative" CHECK ("billing_invoices"."subscription_amount" >= 0 AND "billing_invoices"."setup_fee_amount" >= 0 AND "billing_invoices"."discount_amount" >= 0 AND "billing_invoices"."total_amount" >= 0 AND "billing_invoices"."discount_amount" <= "billing_invoices"."subscription_amount" + "billing_invoices"."setup_fee_amount" AND "billing_invoices"."total_amount" = "billing_invoices"."subscription_amount" + "billing_invoices"."setup_fee_amount" - "billing_invoices"."discount_amount")
);
--> statement-breakpoint
CREATE TABLE "billing_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"invoice_id" uuid NOT NULL,
	"kind" "billing_payment_kind" DEFAULT 'payment' NOT NULL,
	"reversal_of_id" uuid,
	"amount" integer NOT NULL,
	"method" "billing_payment_method" NOT NULL,
	"paid_at" timestamp with time zone NOT NULL,
	"reference" varchar(100),
	"note" varchar(500),
	"idempotency_key" varchar(150) NOT NULL,
	"recorded_by" uuid,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "billing_payments_idempotency_key_unique" UNIQUE("idempotency_key"),
	CONSTRAINT "billing_payments_amount_positive" CHECK ("billing_payments"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "billing_plans" (
	"slug" varchar(32) PRIMARY KEY NOT NULL,
	"name" varchar(80) NOT NULL,
	"monthly_price" integer DEFAULT 0 NOT NULL,
	"setup_fee" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "billing_plans_prices_nonnegative" CHECK ("billing_plans"."monthly_price" >= 0 AND "billing_plans"."setup_fee" >= 0)
);
--> statement-breakpoint
CREATE TABLE "restaurant_subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"plan_slug" varchar(32) NOT NULL,
	"status" "billing_subscription_status" NOT NULL,
	"monthly_price_override" integer,
	"setup_fee_override" integer,
	"trial_starts_at" timestamp with time zone,
	"trial_ends_at" timestamp with time zone,
	"started_at" timestamp with time zone,
	"next_billing_at" timestamp with time zone,
	"first_month_free" boolean DEFAULT false NOT NULL,
	"first_month_free_applied" boolean DEFAULT false NOT NULL,
	"founding_price" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "restaurant_subscriptions_restaurant_id_unique" UNIQUE("restaurant_id"),
	CONSTRAINT "restaurant_subscriptions_prices_nonnegative" CHECK (("restaurant_subscriptions"."monthly_price_override" IS NULL OR "restaurant_subscriptions"."monthly_price_override" >= 0) AND ("restaurant_subscriptions"."setup_fee_override" IS NULL OR "restaurant_subscriptions"."setup_fee_override" >= 0)),
	CONSTRAINT "restaurant_subscriptions_trial_dates_ordered" CHECK ("restaurant_subscriptions"."trial_ends_at" IS NULL OR "restaurant_subscriptions"."trial_starts_at" IS NOT NULL AND "restaurant_subscriptions"."trial_ends_at" > "restaurant_subscriptions"."trial_starts_at")
);
--> statement-breakpoint
ALTER TABLE "billing_audit_log" ADD CONSTRAINT "billing_audit_log_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_audit_log" ADD CONSTRAINT "billing_audit_log_invoice_id_billing_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."billing_invoices"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_audit_log" ADD CONSTRAINT "billing_audit_log_actor_id_platform_admins_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."platform_admins"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_invoices" ADD CONSTRAINT "billing_invoices_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_invoices" ADD CONSTRAINT "billing_invoices_created_by_platform_admins_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."platform_admins"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_invoices" ADD CONSTRAINT "billing_invoices_closed_by_platform_admins_id_fk" FOREIGN KEY ("closed_by") REFERENCES "public"."platform_admins"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_payments" ADD CONSTRAINT "billing_payments_invoice_id_billing_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."billing_invoices"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_payments" ADD CONSTRAINT "billing_payments_recorded_by_platform_admins_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."platform_admins"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "restaurant_subscriptions" ADD CONSTRAINT "restaurant_subscriptions_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "restaurant_subscriptions" ADD CONSTRAINT "restaurant_subscriptions_plan_slug_billing_plans_slug_fk" FOREIGN KEY ("plan_slug") REFERENCES "public"."billing_plans"("slug") ON DELETE restrict ON UPDATE cascade;--> statement-breakpoint
CREATE INDEX "billing_audit_restaurant_created_idx" ON "billing_audit_log" USING btree ("restaurant_id","created_at");--> statement-breakpoint
CREATE INDEX "billing_audit_invoice_created_idx" ON "billing_audit_log" USING btree ("invoice_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "billing_invoices_restaurant_period_unique" ON "billing_invoices" USING btree ("restaurant_id","billing_period_start","billing_period_end");--> statement-breakpoint
CREATE INDEX "billing_invoices_status_due_idx" ON "billing_invoices" USING btree ("status","due_at");--> statement-breakpoint
CREATE INDEX "billing_invoices_restaurant_created_idx" ON "billing_invoices" USING btree ("restaurant_id","created_at");--> statement-breakpoint
CREATE INDEX "billing_payments_invoice_paid_idx" ON "billing_payments" USING btree ("invoice_id","paid_at");--> statement-breakpoint
CREATE INDEX "billing_payments_paid_at_idx" ON "billing_payments" USING btree ("paid_at");--> statement-breakpoint
CREATE INDEX "billing_payments_reference_idx" ON "billing_payments" USING btree ("reference");--> statement-breakpoint
CREATE INDEX "restaurant_subscriptions_status_next_billing_idx" ON "restaurant_subscriptions" USING btree ("status","next_billing_at");--> statement-breakpoint
CREATE INDEX "restaurant_subscriptions_trial_ends_idx" ON "restaurant_subscriptions" USING btree ("trial_ends_at");
--> statement-breakpoint
-- Plan prices were not present in the previous schema; zero explicitly means
-- unconfigured, not a silently assumed commercial price.
INSERT INTO "billing_plans" ("slug", "name", "monthly_price", "setup_fee") VALUES
	('starter', 'Starter', 0, 0),
	('pro', 'Pro', 0, 0),
	('enterprise', 'Enterprise', 0, 0);

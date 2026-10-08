CREATE TYPE "public"."legal_acceptance_action" AS ENUM('accepted', 'acknowledged');--> statement-breakpoint
CREATE TYPE "public"."legal_acceptance_context" AS ENUM('customer_signup', 'checkout', 'restaurant_admin');--> statement-breakpoint
CREATE TABLE "legal_acceptances" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_key" varchar(60) NOT NULL,
	"document_version" varchar(40) NOT NULL,
	"content_hash" varchar(64) NOT NULL,
	"action" "legal_acceptance_action" NOT NULL,
	"context" "legal_acceptance_context" NOT NULL,
	"subject_id" varchar(140) NOT NULL,
	"customer_account_id" uuid,
	"order_id" varchar(12),
	"restaurant_id" uuid,
	"accepted_by_user_id" uuid,
	"accepted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "legal_acceptances_sha256_check" CHECK ("legal_acceptances"."content_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "legal_acceptances_version_nonempty" CHECK (length(trim("legal_acceptances"."document_version")) > 0),
	CONSTRAINT "legal_acceptances_context_links_check" CHECK ((
    ("legal_acceptances"."context" = 'customer_signup' AND "legal_acceptances"."order_id" IS NULL AND "legal_acceptances"."restaurant_id" IS NULL AND "legal_acceptances"."accepted_by_user_id" IS NULL)
    OR ("legal_acceptances"."context" = 'checkout' AND "legal_acceptances"."order_id" IS NOT NULL AND "legal_acceptances"."restaurant_id" IS NULL AND "legal_acceptances"."accepted_by_user_id" IS NULL)
    OR ("legal_acceptances"."context" = 'restaurant_admin' AND "legal_acceptances"."order_id" IS NULL AND "legal_acceptances"."customer_account_id" IS NULL)
  ))
);
--> statement-breakpoint
ALTER TABLE "legal_acceptances" ADD CONSTRAINT "legal_acceptances_customer_account_id_customer_accounts_id_fk" FOREIGN KEY ("customer_account_id") REFERENCES "public"."customer_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legal_acceptances" ADD CONSTRAINT "legal_acceptances_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legal_acceptances" ADD CONSTRAINT "legal_acceptances_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legal_acceptances" ADD CONSTRAINT "legal_acceptances_accepted_by_user_id_users_id_fk" FOREIGN KEY ("accepted_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "legal_acceptances_subject_document_uq" ON "legal_acceptances" USING btree ("subject_id","document_key","document_version","context","action");--> statement-breakpoint
CREATE INDEX "legal_acceptances_customer_context_idx" ON "legal_acceptances" USING btree ("customer_account_id","context","accepted_at");--> statement-breakpoint
CREATE INDEX "legal_acceptances_restaurant_context_idx" ON "legal_acceptances" USING btree ("restaurant_id","context","accepted_at");--> statement-breakpoint
CREATE INDEX "legal_acceptances_order_context_idx" ON "legal_acceptances" USING btree ("order_id","context");
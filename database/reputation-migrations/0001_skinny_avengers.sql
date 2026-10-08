CREATE TYPE "public"."review_moderation_action" AS ENUM('flagged', 'hidden', 'restored', 'dismissed');--> statement-breakpoint
CREATE TYPE "public"."review_moderation_visibility" AS ENUM('visible', 'flagged', 'hidden');--> statement-breakpoint
CREATE TYPE "public"."review_report_reason" AS ENUM('privacy', 'harassment', 'irrelevant', 'suspected_fraud', 'other');--> statement-breakpoint
CREATE TYPE "public"."review_report_status" AS ENUM('open', 'resolved', 'dismissed');--> statement-breakpoint
CREATE TABLE "review_moderation_actions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"review_id" uuid NOT NULL,
	"report_id" uuid,
	"action" "review_moderation_action" NOT NULL,
	"reason" varchar(500) NOT NULL,
	"actor_platform_admin_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "review_moderation_states" (
	"review_id" uuid PRIMARY KEY NOT NULL,
	"visibility" "review_moderation_visibility" DEFAULT 'visible' NOT NULL,
	"reason" varchar(500) NOT NULL,
	"actor_platform_admin_id" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "review_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"review_id" uuid NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"reported_by_user_id" uuid NOT NULL,
	"reason" "review_report_reason" NOT NULL,
	"details" text,
	"status" "review_report_status" DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "review_moderation_actions" ADD CONSTRAINT "review_moderation_actions_review_id_reviews_id_fk" FOREIGN KEY ("review_id") REFERENCES "public"."reviews"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_moderation_actions" ADD CONSTRAINT "review_moderation_actions_report_id_review_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."review_reports"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_moderation_actions" ADD CONSTRAINT "review_moderation_actions_actor_platform_admin_id_platform_admins_id_fk" FOREIGN KEY ("actor_platform_admin_id") REFERENCES "public"."platform_admins"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_moderation_states" ADD CONSTRAINT "review_moderation_states_review_id_reviews_id_fk" FOREIGN KEY ("review_id") REFERENCES "public"."reviews"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_moderation_states" ADD CONSTRAINT "review_moderation_states_actor_platform_admin_id_platform_admins_id_fk" FOREIGN KEY ("actor_platform_admin_id") REFERENCES "public"."platform_admins"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_reports" ADD CONSTRAINT "review_reports_review_id_reviews_id_fk" FOREIGN KEY ("review_id") REFERENCES "public"."reviews"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_reports" ADD CONSTRAINT "review_reports_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_reports" ADD CONSTRAINT "review_reports_reported_by_user_id_users_id_fk" FOREIGN KEY ("reported_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "review_moderation_actions_review_created_idx" ON "review_moderation_actions" USING btree ("review_id","created_at");--> statement-breakpoint
CREATE INDEX "review_moderation_states_visibility_idx" ON "review_moderation_states" USING btree ("visibility","updated_at");--> statement-breakpoint
CREATE UNIQUE INDEX "review_reports_review_reporter_uq" ON "review_reports" USING btree ("review_id","reported_by_user_id");--> statement-breakpoint
CREATE INDEX "review_reports_queue_idx" ON "review_reports" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "review_reports_tenant_idx" ON "review_reports" USING btree ("restaurant_id","created_at");
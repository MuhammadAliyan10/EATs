ALTER TABLE "restaurants" ADD COLUMN "logo_url" text;--> statement-breakpoint
ALTER TABLE "restaurants" ADD COLUMN "banner_url" text;--> statement-breakpoint
ALTER TABLE "restaurants" ADD COLUMN "headline" text;--> statement-breakpoint
ALTER TABLE "restaurants" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "restaurants" ADD COLUMN "location" text;--> statement-breakpoint
ALTER TABLE "restaurants" ADD COLUMN "phone_number" varchar(20);--> statement-breakpoint
ALTER TABLE "restaurants" ADD COLUMN "contact_email" varchar(255);--> statement-breakpoint
ALTER TABLE "restaurants" ADD COLUMN "social_links" jsonb;--> statement-breakpoint
ALTER TABLE "restaurants" ADD COLUMN "average_rating" real DEFAULT 0;--> statement-breakpoint
ALTER TABLE "restaurants" ADD COLUMN "review_count" integer DEFAULT 0;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "phone_number" varchar(20);--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "profile_picture_url" text;
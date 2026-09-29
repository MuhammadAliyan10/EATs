CREATE TABLE "customer_phone_blocks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"phone" varchar(20) NOT NULL,
	"customer_name" varchar(120),
	"reason" varchar(300),
	"blocked_by" uuid,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "customer_phone_blocks_tenant_phone_unique" UNIQUE("restaurant_id","phone")
);
--> statement-breakpoint
ALTER TABLE "customer_phone_blocks" ADD CONSTRAINT "customer_phone_blocks_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_phone_blocks" ADD CONSTRAINT "customer_phone_blocks_blocked_by_users_id_fk" FOREIGN KEY ("blocked_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "customer_phone_blocks_tenant_idx" ON "customer_phone_blocks" USING btree ("restaurant_id");
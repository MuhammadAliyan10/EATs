CREATE TABLE "whatsapp_marketing_preferences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"phone" varchar(20) NOT NULL,
	"opted_in" boolean DEFAULT true NOT NULL,
	"opted_in_at" timestamp with time zone DEFAULT now() NOT NULL,
	"opted_out_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "whatsapp_marketing_preferences_state_check" CHECK (("whatsapp_marketing_preferences"."opted_in" = true AND "whatsapp_marketing_preferences"."opted_out_at" IS NULL) OR ("whatsapp_marketing_preferences"."opted_in" = false AND "whatsapp_marketing_preferences"."opted_out_at" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "whatsapp_marketing_preferences" ADD CONSTRAINT "whatsapp_marketing_preferences_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_marketing_preferences_restaurant_phone_uq" ON "whatsapp_marketing_preferences" USING btree ("restaurant_id","phone");--> statement-breakpoint
CREATE INDEX "whatsapp_marketing_preferences_audience_idx" ON "whatsapp_marketing_preferences" USING btree ("restaurant_id","opted_in","opted_in_at");
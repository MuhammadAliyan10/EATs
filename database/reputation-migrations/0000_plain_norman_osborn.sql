CREATE TABLE "menu_item_embeddings" (
	"menu_item_id" uuid NOT NULL,
	"model_key" varchar(100) NOT NULL,
	"content_hash" varchar(64) NOT NULL,
	"embedding" jsonb NOT NULL,
	"embedded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "menu_item_embeddings_content_hash_check" CHECK ("menu_item_embeddings"."content_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "menu_item_embeddings_dimension_check" CHECK (jsonb_typeof("menu_item_embeddings"."embedding") = 'array' AND jsonb_array_length("menu_item_embeddings"."embedding") = 384)
);
--> statement-breakpoint
ALTER TABLE "menu_item_embeddings" ADD CONSTRAINT "menu_item_embeddings_menu_item_id_menu_items_id_fk" FOREIGN KEY ("menu_item_id") REFERENCES "public"."menu_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "menu_item_embeddings_item_model_uq" ON "menu_item_embeddings" USING btree ("menu_item_id","model_key");--> statement-breakpoint
CREATE INDEX "menu_item_embeddings_model_idx" ON "menu_item_embeddings" USING btree ("model_key");
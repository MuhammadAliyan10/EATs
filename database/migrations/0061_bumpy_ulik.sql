CREATE INDEX "menu_items_city_catalog_idx" ON "menu_items" USING btree ("restaurant_id","is_archived","is_available","category_id","id");--> statement-breakpoint
CREATE INDEX "menu_items_tags_gin_idx" ON "menu_items" USING gin ("tags");--> statement-breakpoint
CREATE INDEX "reviews_menu_item_idx" ON "reviews" USING btree ("menu_item_id");
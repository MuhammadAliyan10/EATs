CREATE TYPE "public"."financial_event_direction" AS ENUM('in', 'out');--> statement-breakpoint
CREATE TYPE "public"."financial_event_type" AS ENUM('payment', 'refund', 'adjustment');--> statement-breakpoint
CREATE TABLE "financial_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"order_id" varchar(12),
	"shift_id" uuid,
	"type" "financial_event_type" NOT NULL,
	"direction" "financial_event_direction" NOT NULL,
	"amount" integer NOT NULL,
	"payment_method" "payment_method" NOT NULL,
	"idempotency_key" varchar(150) NOT NULL,
	"reference" varchar(100),
	"reason" varchar(255),
	"recorded_by" uuid,
	"recorded_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "financial_events_amount_positive" CHECK (amount > 0)
);
--> statement-breakpoint
CREATE TABLE "inventory_imports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"idempotency_key" varchar(100) NOT NULL,
	"vendor_name" varchar(100) DEFAULT '' NOT NULL,
	"invoice_number" varchar(50),
	"created_by" uuid,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "inventory_transactions" DROP CONSTRAINT "inventory_transactions_inventory_item_id_inventory_items_id_fk";
--> statement-breakpoint
ALTER TABLE "inventory_items" ADD COLUMN "is_archived" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD COLUMN "archived_at" timestamp;--> statement-breakpoint
ALTER TABLE "inventory_transactions" ADD COLUMN "import_id" uuid;--> statement-breakpoint
ALTER TABLE "inventory_transactions" ADD COLUMN "item_name_snapshot" varchar(255);--> statement-breakpoint
ALTER TABLE "inventory_transactions" ADD COLUMN "unit_snapshot" varchar(50);--> statement-breakpoint
UPDATE "inventory_transactions" AS movement SET "item_name_snapshot" = item."item_name", "unit_snapshot" = item."unit" FROM "inventory_items" AS item WHERE item."id" = movement."inventory_item_id";--> statement-breakpoint
ALTER TABLE "inventory_transactions" ALTER COLUMN "item_name_snapshot" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "inventory_transactions" ALTER COLUMN "unit_snapshot" SET NOT NULL;--> statement-breakpoint
-- Existing inventory cost columns were explicitly stored as paisa by OCR; the
-- app-wide money convention is whole PKR rupees. Round once, half up.
UPDATE "inventory_items" SET "cost_per_unit" = (("cost_per_unit"::bigint + 50) / 100)::integer;--> statement-breakpoint
UPDATE "inventory_transactions" SET "unit_cost" = (("unit_cost"::bigint + 50) / 100)::integer;--> statement-breakpoint
ALTER TABLE "financial_events" ADD CONSTRAINT "financial_events_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_events" ADD CONSTRAINT "financial_events_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_events" ADD CONSTRAINT "financial_events_shift_id_register_shifts_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."register_shifts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_events" ADD CONSTRAINT "financial_events_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_imports" ADD CONSTRAINT "inventory_imports_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_imports" ADD CONSTRAINT "inventory_imports_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "financial_events_tenant_idempotency_unique" ON "financial_events" USING btree ("restaurant_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "financial_events_tenant_shift_idx" ON "financial_events" USING btree ("restaurant_id","shift_id");--> statement-breakpoint
CREATE INDEX "financial_events_tenant_order_idx" ON "financial_events" USING btree ("restaurant_id","order_id");--> statement-breakpoint
CREATE INDEX "financial_events_tenant_recorded_idx" ON "financial_events" USING btree ("restaurant_id","recorded_at");--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_imports_tenant_intent_unique" ON "inventory_imports" USING btree ("restaurant_id","idempotency_key");--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_imports_tenant_invoice_unique" ON "inventory_imports" USING btree ("restaurant_id","vendor_name","invoice_number") WHERE invoice_number IS NOT NULL;--> statement-breakpoint
CREATE INDEX "inventory_imports_tenant_created_idx" ON "inventory_imports" USING btree ("restaurant_id","created_at");--> statement-breakpoint
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_import_id_inventory_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."inventory_imports"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_inventory_item_id_inventory_items_id_fk" FOREIGN KEY ("inventory_item_id") REFERENCES "public"."inventory_items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "inventory_items_tenant_archived_idx" ON "inventory_items" USING btree ("restaurant_id","is_archived","item_name");--> statement-breakpoint
CREATE INDEX "inventory_transactions_tenant_item_created_idx" ON "inventory_transactions" USING btree ("restaurant_id","inventory_item_id","created_at");--> statement-breakpoint
CREATE INDEX "inventory_transactions_import_idx" ON "inventory_transactions" USING btree ("import_id");--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "register_shifts" WHERE status = 'open' GROUP BY restaurant_id HAVING count(*) > 1) THEN
    RAISE EXCEPTION 'Cannot enforce one-open-register: duplicate open shifts exist. Reconcile them before retrying migration 0064.';
  END IF;
END $$;--> statement-breakpoint
CREATE UNIQUE INDEX "register_shifts_one_open_per_restaurant" ON "register_shifts" USING btree ("restaurant_id") WHERE status = 'open';--> statement-breakpoint
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_quantity_nonnegative" CHECK (stock_quantity >= 0);--> statement-breakpoint
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_cost_nonnegative" CHECK (cost_per_unit >= 0);--> statement-breakpoint
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_quantity_nonzero" CHECK (quantity_delta <> 0);--> statement-breakpoint
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_unit_cost_nonnegative" CHECK (unit_cost >= 0);
--> statement-breakpoint
CREATE FUNCTION "reject_financial_event_mutation"() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Financial events are immutable'; END $$;--> statement-breakpoint
CREATE TRIGGER "financial_events_immutable" BEFORE UPDATE OR DELETE ON "financial_events" FOR EACH ROW EXECUTE FUNCTION "reject_financial_event_mutation"();--> statement-breakpoint
CREATE FUNCTION "validate_financial_event"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE order_tenant uuid; order_total integer; shift_tenant uuid; shift_state text;
BEGIN
  IF NEW.order_id IS NOT NULL THEN
    SELECT restaurant_id, total_amount INTO order_tenant, order_total FROM orders WHERE id = NEW.order_id;
    IF order_tenant IS NULL OR order_tenant <> NEW.restaurant_id THEN RAISE EXCEPTION 'Financial event order tenant mismatch'; END IF;
    IF NEW.type = 'payment' AND NEW.amount <> order_total THEN RAISE EXCEPTION 'Current Eats payment events must settle the full order amount'; END IF;
  END IF;
  IF NEW.shift_id IS NOT NULL THEN
    SELECT restaurant_id, status INTO shift_tenant, shift_state FROM register_shifts WHERE id = NEW.shift_id;
    IF shift_tenant IS NULL OR shift_tenant <> NEW.restaurant_id THEN RAISE EXCEPTION 'Financial event shift tenant mismatch'; END IF;
    IF NEW.type = 'payment' AND shift_state <> 'open' THEN RAISE EXCEPTION 'Payments must be recorded against an open shift'; END IF;
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER "financial_events_validate_insert" BEFORE INSERT ON "financial_events" FOR EACH ROW EXECUTE FUNCTION "validate_financial_event"();--> statement-breakpoint
CREATE FUNCTION "protect_settled_order_totals"() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF NEW.payment_status IN ('paid', 'collected_by_rider', 'refunded') AND
    (NEW.subtotal, NEW.delivery_fee, NEW.discount_amount, NEW.total_amount, NEW.payment_method)
      IS DISTINCT FROM (OLD.subtotal, OLD.delivery_fee, OLD.discount_amount, OLD.total_amount, OLD.payment_method) THEN
    RAISE EXCEPTION 'Settled order totals are immutable; use a financial adjustment workflow';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER "orders_protect_settled_totals" BEFORE UPDATE ON "orders" FOR EACH ROW EXECUTE FUNCTION "protect_settled_order_totals"();

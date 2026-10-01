-- Custom SQL migration file, put your code below! --
CREATE FUNCTION "validate_order_financial_transition"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE recorded_payment bigint; recorded_refund bigint;
BEGIN
  IF NEW.payment_status IS NOT DISTINCT FROM OLD.payment_status THEN
    RETURN NEW;
  END IF;

  IF NEW.payment_status = 'paid' THEN
    IF NEW.total_amount = 0 THEN RETURN NEW; END IF;
    SELECT amount INTO recorded_payment FROM financial_events
      WHERE restaurant_id = NEW.restaurant_id AND order_id = NEW.id AND type = 'payment';
    IF recorded_payment IS DISTINCT FROM NEW.total_amount THEN
      RAISE EXCEPTION 'Order cannot be marked paid without its matching immutable payment event';
    END IF;
  ELSIF NEW.payment_status = 'refunded' THEN
    SELECT COALESCE(sum(amount), 0) INTO recorded_refund FROM financial_events
      WHERE restaurant_id = NEW.restaurant_id AND order_id = NEW.id AND type = 'refund' AND direction = 'out';
    IF recorded_refund < NEW.total_amount THEN
      RAISE EXCEPTION 'Order cannot be marked refunded before a full refund is recorded';
    END IF;
  ELSIF OLD.payment_status IN ('paid', 'refunded') THEN
    RAISE EXCEPTION 'Settled payment status cannot be reverted';
  ELSIF OLD.payment_status = 'collected_by_rider' AND NEW.payment_status = 'unpaid' THEN
    RAISE EXCEPTION 'Collected rider cash cannot be reverted to unpaid';
  END IF;

  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER "orders_validate_financial_transition" BEFORE UPDATE OF payment_status ON "orders"
FOR EACH ROW EXECUTE FUNCTION "validate_order_financial_transition"();

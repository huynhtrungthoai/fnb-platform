-- The cash book and the order history only grow (04 rule 7, CASH-26): a wrong line is cancelled
-- by a reversal line, never edited or deleted. Uses the function of migration 0004.
CREATE TRIGGER "cash_entries_append_only"
  BEFORE UPDATE OR DELETE ON "cash_entries"
  FOR EACH ROW EXECUTE FUNCTION "fnb_forbid_change"();
--> statement-breakpoint
CREATE TRIGGER "order_events_append_only"
  BEFORE UPDATE OR DELETE ON "order_events"
  FOR EACH ROW EXECUTE FUNCTION "fnb_forbid_change"();

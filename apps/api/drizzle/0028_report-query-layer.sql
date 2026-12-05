-- M7-01: revenue counts on the business day of the payment that settled the order (17); orders
-- paid before this migration take the latest business day among their payments.
ALTER TABLE "orders" ADD COLUMN "paid_business_date" date;--> statement-breakpoint
UPDATE "orders" SET "paid_business_date" = (SELECT max("payments"."business_date") FROM "payments" WHERE "payments"."order_id" = "orders"."id") WHERE "paid_at" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "order_events_branch_type_idx" ON "order_events" USING btree ("branch_id","type","occurred_at");--> statement-breakpoint
CREATE INDEX "orders_branch_paid_date_idx" ON "orders" USING btree ("branch_id","paid_business_date") WHERE "orders"."paid_business_date" is not null;--> statement-breakpoint
CREATE INDEX "payments_branch_date_idx" ON "payments" USING btree ("branch_id","business_date");--> statement-breakpoint
CREATE INDEX "refunds_branch_date_idx" ON "refunds" USING btree ("branch_id","business_date");--> statement-breakpoint
CREATE INDEX "sync_commands_flagged_idx" ON "sync_commands" USING btree ("branch_id","occurred_at") WHERE "sync_commands"."outcome" = 'flagged';

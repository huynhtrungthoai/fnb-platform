-- D-68: a refund reason may give stock back automatically; a refund then has up to two returns
-- (automatic, and the manager's for the lines left), each at most once.
ALTER TABLE "order_reasons" ADD COLUMN "returns_to_stock" boolean DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE "order_reasons" SET "returns_to_stock" = true WHERE "kind" = 'refund' AND "name"->>'vi' = 'Khách huỷ sau khi trả tiền';--> statement-breakpoint
ALTER TABLE "refund_stock_returns" DROP CONSTRAINT "refund_stock_returns_pkey";--> statement-breakpoint
ALTER TABLE "refund_stock_returns" ADD COLUMN "is_automatic" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "refund_stock_returns" ALTER COLUMN "returned_by" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "refund_stock_returns" ADD CONSTRAINT "refund_stock_returns_refund_id_is_automatic_pk" PRIMARY KEY("refund_id","is_automatic");

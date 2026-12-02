CREATE TABLE "document_counters" (
	"branch_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"last_number" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_counters_branch_id_kind_pk" PRIMARY KEY("branch_id","kind")
);
--> statement-breakpoint
CREATE TABLE "cash_vouchers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"branch_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"code" text NOT NULL,
	"provisional_code" text,
	CONSTRAINT "cash_vouchers_code_unique" UNIQUE("code"),
	CONSTRAINT "cash_vouchers_kind" CHECK ("cash_vouchers"."kind" in ('receipt', 'payment', 'transfer', 'pay_in', 'pay_out'))
);
--> statement-breakpoint
ALTER TABLE "cash_sessions" ADD COLUMN "code" text;--> statement-breakpoint
ALTER TABLE "cash_sessions" ADD COLUMN "provisional_code" text;--> statement-breakpoint
ALTER TABLE "refunds" ADD COLUMN "code" text;--> statement-breakpoint
-- M3-41 backfill: number the existing documents of each branch in the order they happened,
-- then start each counter after the last number given.
UPDATE "cash_sessions" AS s SET "code" = 'CA-' || b."code" || '-' || lpad(n.rn::text, 4, '0')
FROM (
  SELECT "id", row_number() OVER (PARTITION BY "branch_id" ORDER BY "opened_at", "id") AS rn
  FROM "cash_sessions"
) AS n, "branches" AS b
WHERE s."id" = n."id" AND b."id" = s."branch_id";--> statement-breakpoint
UPDATE "refunds" AS r SET "code" = 'HT-' || b."code" || '-' || lpad(n.rn::text, 4, '0')
FROM (
  SELECT "id", row_number() OVER (PARTITION BY "branch_id" ORDER BY "occurred_at", "id") AS rn
  FROM "refunds"
) AS n, "branches" AS b
WHERE r."id" = n."id" AND b."id" = r."branch_id";--> statement-breakpoint
INSERT INTO "cash_vouchers" ("id", "created_at", "branch_id", "kind", "code")
SELECT v."voucher_id", v."at", v."branch_id", v."kind",
  CASE v."kind"
    WHEN 'receipt' THEN 'PT' WHEN 'payment' THEN 'PC' WHEN 'transfer' THEN 'CQ'
    WHEN 'pay_in' THEN 'NT' ELSE 'RT'
  END || '-' || b."code" || '-'
  || lpad((row_number() OVER (PARTITION BY v."branch_id", v."kind" ORDER BY v."at", v."voucher_id"))::text, 4, '0')
FROM (
  SELECT "voucher_id", "branch_id",
    CASE "kind" WHEN 'transfer_out' THEN 'transfer' ELSE "kind" END AS "kind",
    min("occurred_at") AS "at"
  FROM "cash_entries"
  WHERE "reverses_entry_id" IS NULL
    AND "kind" IN ('receipt', 'payment', 'transfer_out', 'pay_in', 'pay_out')
  GROUP BY "voucher_id", "branch_id", CASE "kind" WHEN 'transfer_out' THEN 'transfer' ELSE "kind" END
) AS v
JOIN "branches" AS b ON b."id" = v."branch_id";--> statement-breakpoint
INSERT INTO "document_counters" ("branch_id", "kind", "last_number")
SELECT "branch_id", 'cash_session', count(*) FROM "cash_sessions" GROUP BY "branch_id"
UNION ALL
SELECT "branch_id", 'refund', count(*) FROM "refunds" GROUP BY "branch_id"
UNION ALL
SELECT "branch_id", "kind", count(*) FROM "cash_vouchers" GROUP BY "branch_id", "kind";--> statement-breakpoint
ALTER TABLE "cash_sessions" ALTER COLUMN "code" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "refunds" ALTER COLUMN "code" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "refunds" ADD COLUMN "provisional_code" text;--> statement-breakpoint
ALTER TABLE "sync_commands" ADD COLUMN "document_code" text;--> statement-breakpoint
ALTER TABLE "document_counters" ADD CONSTRAINT "document_counters_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_vouchers" ADD CONSTRAINT "cash_vouchers_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cash_vouchers_branch_idx" ON "cash_vouchers" USING btree ("branch_id");--> statement-breakpoint
ALTER TABLE "cash_sessions" ADD CONSTRAINT "cash_sessions_code_unique" UNIQUE("code");--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_code_unique" UNIQUE("code");
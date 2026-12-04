CREATE TABLE "goods_receipt_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"branch_id" uuid NOT NULL,
	"receipt_id" uuid NOT NULL,
	"ingredient_id" uuid NOT NULL,
	"unit_id" uuid,
	"unit_name" jsonb NOT NULL,
	"unit_factor" numeric(18, 3) NOT NULL,
	"quantity" numeric(18, 3) NOT NULL,
	"base_quantity" numeric(18, 3) NOT NULL,
	"unit_price" bigint NOT NULL,
	"discount" bigint DEFAULT 0 NOT NULL,
	"line_total" bigint NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "goods_receipt_items_amounts" CHECK ("goods_receipt_items"."quantity" > 0 and "goods_receipt_items"."base_quantity" > 0 and "goods_receipt_items"."unit_price" >= 0 and "goods_receipt_items"."discount" >= 0 and "goods_receipt_items"."line_total" >= 0)
);
--> statement-breakpoint
CREATE TABLE "goods_receipts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"deleted_at" timestamp with time zone,
	"branch_id" uuid NOT NULL,
	"warehouse_id" uuid NOT NULL,
	"code" text NOT NULL,
	"supplier_id" uuid,
	"supplier_invoice_number" text,
	"invoice_media_id" uuid,
	"received_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"total" bigint DEFAULT 0 NOT NULL,
	"note" text,
	"payment_status" text DEFAULT 'unpaid' NOT NULL,
	"paid_account_id" uuid,
	"cash_voucher_id" uuid,
	"paid_at" timestamp with time zone,
	"paid_by" uuid,
	"completed_at" timestamp with time zone,
	"completed_by" uuid,
	"reversed_at" timestamp with time zone,
	"reversed_by" uuid,
	"reverse_reason" text,
	CONSTRAINT "goods_receipts_status" CHECK ("goods_receipts"."status" in ('draft', 'completed', 'reversed')),
	CONSTRAINT "goods_receipts_payment_status" CHECK ("goods_receipts"."payment_status" in ('unpaid', 'paid')),
	CONSTRAINT "goods_receipts_total" CHECK ("goods_receipts"."total" >= 0)
);
--> statement-breakpoint
CREATE TABLE "ingredient_groups" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"deleted_at" timestamp with time zone,
	"name" jsonb NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ingredient_units" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"ingredient_id" uuid NOT NULL,
	"name" jsonb NOT NULL,
	"factor" numeric(18, 3) NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "ingredient_units_factor" CHECK ("ingredient_units"."factor" > 0)
);
--> statement-breakpoint
CREATE TABLE "ingredients" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"code" text NOT NULL,
	"name" jsonb NOT NULL,
	"group_id" uuid,
	"base_unit" jsonb NOT NULL,
	"min_stock" numeric(18, 3) DEFAULT 0 NOT NULL,
	"note" text,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "ingredients_min_stock" CHECK ("ingredients"."min_stock" >= 0)
);
--> statement-breakpoint
CREATE TABLE "recipe_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"recipe_id" uuid NOT NULL,
	"ingredient_id" uuid NOT NULL,
	"quantity" numeric(18, 3) NOT NULL,
	"waste_percent" numeric(5, 2) DEFAULT 0 NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "recipe_items_quantity" CHECK ("recipe_items"."quantity" > 0),
	CONSTRAINT "recipe_items_waste" CHECK ("recipe_items"."waste_percent" between 0 and 100)
);
--> statement-breakpoint
CREATE TABLE "recipes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"target_type" text NOT NULL,
	"target_id" uuid NOT NULL,
	"product_id" uuid,
	"version" integer NOT NULL,
	"effective_from" timestamp with time zone NOT NULL,
	"note" text,
	CONSTRAINT "recipes_target_type" CHECK ("recipes"."target_type" in ('product', 'variant', 'modifier'))
);
--> statement-breakpoint
CREATE TABLE "refund_stock_returns" (
	"refund_id" uuid PRIMARY KEY NOT NULL,
	"branch_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"value" bigint DEFAULT 0 NOT NULL,
	"note" text,
	"returned_by" uuid NOT NULL,
	"returned_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sale_consumptions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"branch_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"order_item_id" uuid NOT NULL,
	"ingredient_id" uuid NOT NULL,
	"quantity" numeric(18, 3) NOT NULL,
	"unit_cost" numeric(18, 4) NOT NULL,
	"value" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sale_deductions" (
	"order_id" uuid PRIMARY KEY NOT NULL,
	"branch_id" uuid NOT NULL,
	"warehouse_id" uuid NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"missing_recipe_item_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"total_cost" bigint DEFAULT 0 NOT NULL,
	"processed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stock_count_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"branch_id" uuid NOT NULL,
	"count_id" uuid NOT NULL,
	"ingredient_id" uuid NOT NULL,
	"book_quantity" numeric(18, 3),
	"counted_quantity" numeric(18, 3),
	"counted_at" timestamp with time zone,
	"counted_by" uuid,
	CONSTRAINT "stock_count_items_counted" CHECK ("stock_count_items"."counted_quantity" is null or "stock_count_items"."counted_quantity" >= 0)
);
--> statement-breakpoint
CREATE TABLE "stock_counts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"branch_id" uuid NOT NULL,
	"warehouse_id" uuid NOT NULL,
	"code" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"group_ids" jsonb,
	"note" text,
	"closed_at" timestamp with time zone,
	"closed_by" uuid,
	"adjustment_id" uuid,
	CONSTRAINT "stock_counts_status" CHECK ("stock_counts"."status" in ('open', 'closed', 'cancelled'))
);
--> statement-breakpoint
CREATE TABLE "stock_issue_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"branch_id" uuid NOT NULL,
	"issue_id" uuid NOT NULL,
	"ingredient_id" uuid NOT NULL,
	"quantity" numeric(18, 3) NOT NULL,
	"unit_cost" numeric(18, 4) DEFAULT 0 NOT NULL,
	"value" bigint DEFAULT 0 NOT NULL,
	"note" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "stock_issue_items_quantity" CHECK ("stock_issue_items"."quantity" <> 0)
);
--> statement-breakpoint
CREATE TABLE "stock_issues" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"branch_id" uuid NOT NULL,
	"warehouse_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"code" text NOT NULL,
	"status" text DEFAULT 'completed' NOT NULL,
	"reason" text,
	"note" text,
	"stock_count_id" uuid,
	"total_value" bigint DEFAULT 0 NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"reversed_at" timestamp with time zone,
	"reversed_by" uuid,
	"reverse_reason" text,
	CONSTRAINT "stock_issues_kind" CHECK ("stock_issues"."kind" in ('issue', 'adjustment')),
	CONSTRAINT "stock_issues_status" CHECK ("stock_issues"."status" in ('completed', 'reversed')),
	CONSTRAINT "stock_issues_reason" CHECK ("stock_issues"."reason" is null or "stock_issues"."reason" in ('damaged', 'expired', 'broken', 'other'))
);
--> statement-breakpoint
CREATE TABLE "stock_levels" (
	"warehouse_id" uuid NOT NULL,
	"ingredient_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"quantity" numeric(18, 3) DEFAULT 0 NOT NULL,
	"avg_cost" numeric(18, 4) DEFAULT 0 NOT NULL,
	"last_movement_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_levels_warehouse_id_ingredient_id_pk" PRIMARY KEY("warehouse_id","ingredient_id"),
	CONSTRAINT "stock_levels_avg_cost" CHECK ("stock_levels"."avg_cost" >= 0)
);
--> statement-breakpoint
CREATE TABLE "stock_movements" (
	"id" uuid PRIMARY KEY NOT NULL,
	"branch_id" uuid NOT NULL,
	"warehouse_id" uuid NOT NULL,
	"ingredient_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"quantity" numeric(18, 3) NOT NULL,
	"unit_cost" numeric(18, 4) NOT NULL,
	"value" bigint NOT NULL,
	"balance_after" numeric(18, 3) NOT NULL,
	"avg_cost_after" numeric(18, 4) NOT NULL,
	"is_negative" boolean DEFAULT false NOT NULL,
	"source_type" text NOT NULL,
	"source_id" uuid NOT NULL,
	"source_line_id" uuid,
	"source_code" text,
	"reverses_movement_id" uuid,
	"note" text,
	"business_date" date NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	CONSTRAINT "stock_movements_kind" CHECK ("stock_movements"."kind" in ('receipt', 'sale', 'issue', 'adjustment', 'refund_return', 'reversal')),
	CONSTRAINT "stock_movements_quantity" CHECK ("stock_movements"."quantity" <> 0),
	CONSTRAINT "stock_movements_unit_cost" CHECK ("stock_movements"."unit_cost" >= 0)
);
--> statement-breakpoint
CREATE TABLE "supplier_ingredients" (
	"supplier_id" uuid NOT NULL,
	"ingredient_id" uuid NOT NULL,
	CONSTRAINT "supplier_ingredients_supplier_id_ingredient_id_pk" PRIMARY KEY("supplier_id","ingredient_id")
);
--> statement-breakpoint
CREATE TABLE "suppliers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"name" text NOT NULL,
	"contact_name" text,
	"phone" text,
	"email" text,
	"address" text,
	"tax_code" text,
	"note" text,
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "warehouses" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"branch_id" uuid NOT NULL,
	"name" jsonb NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "goods_receipt_items" ADD CONSTRAINT "goods_receipt_items_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_receipt_items" ADD CONSTRAINT "goods_receipt_items_receipt_id_goods_receipts_id_fk" FOREIGN KEY ("receipt_id") REFERENCES "public"."goods_receipts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_receipt_items" ADD CONSTRAINT "goods_receipt_items_ingredient_id_ingredients_id_fk" FOREIGN KEY ("ingredient_id") REFERENCES "public"."ingredients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_receipt_items" ADD CONSTRAINT "goods_receipt_items_unit_id_ingredient_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."ingredient_units"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_warehouse_id_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."warehouses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ingredient_units" ADD CONSTRAINT "ingredient_units_ingredient_id_ingredients_id_fk" FOREIGN KEY ("ingredient_id") REFERENCES "public"."ingredients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ingredients" ADD CONSTRAINT "ingredients_group_id_ingredient_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."ingredient_groups"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipe_items" ADD CONSTRAINT "recipe_items_recipe_id_recipes_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "public"."recipes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipe_items" ADD CONSTRAINT "recipe_items_ingredient_id_ingredients_id_fk" FOREIGN KEY ("ingredient_id") REFERENCES "public"."ingredients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refund_stock_returns" ADD CONSTRAINT "refund_stock_returns_refund_id_refunds_id_fk" FOREIGN KEY ("refund_id") REFERENCES "public"."refunds"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refund_stock_returns" ADD CONSTRAINT "refund_stock_returns_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refund_stock_returns" ADD CONSTRAINT "refund_stock_returns_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_consumptions" ADD CONSTRAINT "sale_consumptions_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_consumptions" ADD CONSTRAINT "sale_consumptions_order_id_sale_deductions_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."sale_deductions"("order_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_consumptions" ADD CONSTRAINT "sale_consumptions_order_item_id_order_items_id_fk" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_consumptions" ADD CONSTRAINT "sale_consumptions_ingredient_id_ingredients_id_fk" FOREIGN KEY ("ingredient_id") REFERENCES "public"."ingredients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_deductions" ADD CONSTRAINT "sale_deductions_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_deductions" ADD CONSTRAINT "sale_deductions_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_deductions" ADD CONSTRAINT "sale_deductions_warehouse_id_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."warehouses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_count_items" ADD CONSTRAINT "stock_count_items_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_count_items" ADD CONSTRAINT "stock_count_items_count_id_stock_counts_id_fk" FOREIGN KEY ("count_id") REFERENCES "public"."stock_counts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_count_items" ADD CONSTRAINT "stock_count_items_ingredient_id_ingredients_id_fk" FOREIGN KEY ("ingredient_id") REFERENCES "public"."ingredients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_counts" ADD CONSTRAINT "stock_counts_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_counts" ADD CONSTRAINT "stock_counts_warehouse_id_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."warehouses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_issue_items" ADD CONSTRAINT "stock_issue_items_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_issue_items" ADD CONSTRAINT "stock_issue_items_issue_id_stock_issues_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."stock_issues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_issue_items" ADD CONSTRAINT "stock_issue_items_ingredient_id_ingredients_id_fk" FOREIGN KEY ("ingredient_id") REFERENCES "public"."ingredients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_issues" ADD CONSTRAINT "stock_issues_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_issues" ADD CONSTRAINT "stock_issues_warehouse_id_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."warehouses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_levels" ADD CONSTRAINT "stock_levels_warehouse_id_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."warehouses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_levels" ADD CONSTRAINT "stock_levels_ingredient_id_ingredients_id_fk" FOREIGN KEY ("ingredient_id") REFERENCES "public"."ingredients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_levels" ADD CONSTRAINT "stock_levels_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_warehouse_id_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."warehouses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_ingredient_id_ingredients_id_fk" FOREIGN KEY ("ingredient_id") REFERENCES "public"."ingredients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_ingredients" ADD CONSTRAINT "supplier_ingredients_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_ingredients" ADD CONSTRAINT "supplier_ingredients_ingredient_id_ingredients_id_fk" FOREIGN KEY ("ingredient_id") REFERENCES "public"."ingredients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "warehouses" ADD CONSTRAINT "warehouses_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "goods_receipt_items_receipt_idx" ON "goods_receipt_items" USING btree ("receipt_id","sort_order");--> statement-breakpoint
CREATE INDEX "goods_receipt_items_ingredient_idx" ON "goods_receipt_items" USING btree ("ingredient_id");--> statement-breakpoint
CREATE UNIQUE INDEX "goods_receipts_code_unique" ON "goods_receipts" USING btree ("code");--> statement-breakpoint
CREATE INDEX "goods_receipts_branch_idx" ON "goods_receipts" USING btree ("branch_id","received_at");--> statement-breakpoint
CREATE INDEX "goods_receipts_supplier_idx" ON "goods_receipts" USING btree ("supplier_id");--> statement-breakpoint
CREATE INDEX "ingredient_units_ingredient_idx" ON "ingredient_units" USING btree ("ingredient_id","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "ingredients_code_unique" ON "ingredients" USING btree ("code");--> statement-breakpoint
CREATE INDEX "ingredients_group_idx" ON "ingredients" USING btree ("group_id");--> statement-breakpoint
CREATE INDEX "recipe_items_recipe_idx" ON "recipe_items" USING btree ("recipe_id","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "recipes_target_version_unique" ON "recipes" USING btree ("target_type","target_id","version");--> statement-breakpoint
CREATE INDEX "recipes_target_idx" ON "recipes" USING btree ("target_type","target_id","effective_from");--> statement-breakpoint
CREATE INDEX "recipes_product_idx" ON "recipes" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "sale_consumptions_order_idx" ON "sale_consumptions" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "sale_consumptions_item_idx" ON "sale_consumptions" USING btree ("order_item_id");--> statement-breakpoint
CREATE UNIQUE INDEX "stock_count_items_unique" ON "stock_count_items" USING btree ("count_id","ingredient_id");--> statement-breakpoint
CREATE UNIQUE INDEX "stock_counts_code_unique" ON "stock_counts" USING btree ("code");--> statement-breakpoint
CREATE INDEX "stock_counts_branch_idx" ON "stock_counts" USING btree ("branch_id","created_at");--> statement-breakpoint
CREATE INDEX "stock_issue_items_issue_idx" ON "stock_issue_items" USING btree ("issue_id","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "stock_issues_code_unique" ON "stock_issues" USING btree ("code");--> statement-breakpoint
CREATE INDEX "stock_issues_branch_idx" ON "stock_issues" USING btree ("branch_id","occurred_at");--> statement-breakpoint
CREATE INDEX "stock_levels_branch_idx" ON "stock_levels" USING btree ("branch_id");--> statement-breakpoint
CREATE INDEX "stock_movements_card_idx" ON "stock_movements" USING btree ("warehouse_id","ingredient_id","occurred_at");--> statement-breakpoint
CREATE INDEX "stock_movements_source_idx" ON "stock_movements" USING btree ("source_type","source_id");--> statement-breakpoint
CREATE INDEX "stock_movements_branch_date_idx" ON "stock_movements" USING btree ("branch_id","business_date");--> statement-breakpoint
CREATE UNIQUE INDEX "stock_movements_reversed_once" ON "stock_movements" USING btree ("reverses_movement_id") WHERE "stock_movements"."reverses_movement_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "warehouses_branch_default_unique" ON "warehouses" USING btree ("branch_id") WHERE "warehouses"."is_default";--> statement-breakpoint
-- The stock ledger only grows (04 rule 7, 16): a wrong movement is cancelled by a reversal row,
-- never edited or deleted. Uses the function of migration 0004.
CREATE TRIGGER "stock_movements_append_only"
  BEFORE UPDATE OR DELETE ON "stock_movements"
  FOR EACH ROW EXECUTE FUNCTION "fnb_forbid_change"();

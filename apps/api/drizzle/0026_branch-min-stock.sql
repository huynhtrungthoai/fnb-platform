CREATE TABLE "ingredient_branch_min_stocks" (
	"ingredient_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"min_stock" numeric(18, 3) NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "ingredient_branch_min_stocks_ingredient_id_branch_id_pk" PRIMARY KEY("ingredient_id","branch_id"),
	CONSTRAINT "ingredient_branch_min_stocks_min_stock" CHECK ("ingredient_branch_min_stocks"."min_stock" >= 0)
);
--> statement-breakpoint
ALTER TABLE "ingredient_branch_min_stocks" ADD CONSTRAINT "ingredient_branch_min_stocks_ingredient_id_ingredients_id_fk" FOREIGN KEY ("ingredient_id") REFERENCES "public"."ingredients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ingredient_branch_min_stocks" ADD CONSTRAINT "ingredient_branch_min_stocks_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;
CREATE TABLE "note_presets" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"deleted_at" timestamp with time zone,
	"name" jsonb NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE INDEX "note_presets_sort_idx" ON "note_presets" USING btree ("sort_order");--> statement-breakpoint
-- MENU-40, D-55: preset notes travel in the POS snapshot, so a change bumps every branch's menu.
CREATE TRIGGER "note_presets_bump_catalog" AFTER INSERT OR UPDATE OR DELETE ON "note_presets"
  FOR EACH STATEMENT EXECUTE FUNCTION "fnb_bump_all_catalog_versions"();

-- MENU-40: every change a branch's POS would see bumps that branch's catalog version, inside the
-- same transaction as the change, so no write path can forget it. POS reloads the whole menu
-- when the version moves. Several bumps in one transaction are harmless: only "it moved" matters.

-- Shared menu tables: a change reaches every branch. Statement-level, once per statement.
CREATE FUNCTION "fnb_bump_all_catalog_versions"() RETURNS trigger AS $$
BEGIN
  INSERT INTO "catalog_versions" ("branch_id", "version")
  SELECT "id", 1 FROM "branches"
  ON CONFLICT ("branch_id") DO UPDATE
    SET "version" = "catalog_versions"."version" + 1, "updated_at" = now();
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
-- Per-branch tables: a change reaches its own branch only.
CREATE FUNCTION "fnb_bump_branch_catalog_version"() RETURNS trigger AS $$
DECLARE
  target uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD."branch_id" ELSE NEW."branch_id" END;
BEGIN
  INSERT INTO "catalog_versions" ("branch_id", "version") VALUES (target, 1)
  ON CONFLICT ("branch_id") DO UPDATE
    SET "version" = "catalog_versions"."version" + 1, "updated_at" = now();
  IF TG_OP = 'UPDATE' AND OLD."branch_id" <> NEW."branch_id" THEN
    INSERT INTO "catalog_versions" ("branch_id", "version") VALUES (OLD."branch_id", 1)
    ON CONFLICT ("branch_id") DO UPDATE
      SET "version" = "catalog_versions"."version" + 1, "updated_at" = now();
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER "categories_bump_catalog" AFTER INSERT OR UPDATE OR DELETE ON "categories"
  FOR EACH STATEMENT EXECUTE FUNCTION "fnb_bump_all_catalog_versions"();
--> statement-breakpoint
CREATE TRIGGER "products_bump_catalog" AFTER INSERT OR UPDATE OR DELETE ON "products"
  FOR EACH STATEMENT EXECUTE FUNCTION "fnb_bump_all_catalog_versions"();
--> statement-breakpoint
CREATE TRIGGER "product_variants_bump_catalog" AFTER INSERT OR UPDATE OR DELETE ON "product_variants"
  FOR EACH STATEMENT EXECUTE FUNCTION "fnb_bump_all_catalog_versions"();
--> statement-breakpoint
CREATE TRIGGER "modifier_groups_bump_catalog" AFTER INSERT OR UPDATE OR DELETE ON "modifier_groups"
  FOR EACH STATEMENT EXECUTE FUNCTION "fnb_bump_all_catalog_versions"();
--> statement-breakpoint
CREATE TRIGGER "modifiers_bump_catalog" AFTER INSERT OR UPDATE OR DELETE ON "modifiers"
  FOR EACH STATEMENT EXECUTE FUNCTION "fnb_bump_all_catalog_versions"();
--> statement-breakpoint
CREATE TRIGGER "product_modifier_groups_bump_catalog" AFTER INSERT OR UPDATE OR DELETE ON "product_modifier_groups"
  FOR EACH STATEMENT EXECUTE FUNCTION "fnb_bump_all_catalog_versions"();
--> statement-breakpoint
CREATE TRIGGER "branch_products_bump_catalog" AFTER INSERT OR UPDATE OR DELETE ON "branch_products"
  FOR EACH ROW EXECUTE FUNCTION "fnb_bump_branch_catalog_version"();
--> statement-breakpoint
CREATE TRIGGER "branch_prices_bump_catalog" AFTER INSERT OR UPDATE OR DELETE ON "branch_prices"
  FOR EACH ROW EXECUTE FUNCTION "fnb_bump_branch_catalog_version"();
--> statement-breakpoint
CREATE TRIGGER "branch_modifiers_bump_catalog" AFTER INSERT OR UPDATE OR DELETE ON "branch_modifiers"
  FOR EACH ROW EXECUTE FUNCTION "fnb_bump_branch_catalog_version"();

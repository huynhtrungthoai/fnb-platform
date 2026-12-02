-- POS-15, D-46: cash is rounded up to a multiple of this step (1 turns rounding off).
ALTER TABLE "branch_settings" ADD COLUMN "cash_rounding_step" integer DEFAULT 1000 NOT NULL;
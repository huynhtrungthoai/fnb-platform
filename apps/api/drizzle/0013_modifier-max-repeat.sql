ALTER TABLE "modifiers" DROP CONSTRAINT "modifiers_max_quantity";--> statement-breakpoint
ALTER TABLE "modifier_groups" ADD COLUMN "max_repeat" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "modifiers" DROP COLUMN "max_quantity";--> statement-breakpoint
ALTER TABLE "modifier_groups" ADD CONSTRAINT "modifier_groups_max_repeat" CHECK ("modifier_groups"."max_repeat" between 1 and 10);
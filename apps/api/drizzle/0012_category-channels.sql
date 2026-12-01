ALTER TABLE "categories" ADD COLUMN "show_on_pos" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "show_online" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "categories" DROP COLUMN "is_hidden";
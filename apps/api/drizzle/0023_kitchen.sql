CREATE TABLE "kitchen_routes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"branch_id" uuid NOT NULL,
	"station_id" uuid NOT NULL,
	"category_id" uuid,
	"product_id" uuid,
	CONSTRAINT "kitchen_routes_one_target" CHECK (num_nonnulls("kitchen_routes"."category_id", "kitchen_routes"."product_id") = 1)
);
--> statement-breakpoint
CREATE TABLE "kitchen_stations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"deleted_at" timestamp with time zone,
	"branch_id" uuid NOT NULL,
	"name" jsonb NOT NULL,
	"receive_mode" text DEFAULT 'both' NOT NULL,
	"warn_minutes" integer DEFAULT 8 NOT NULL,
	"overdue_minutes" integer DEFAULT 12 NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "kitchen_stations_receive_mode" CHECK ("kitchen_stations"."receive_mode" in ('printer', 'screen', 'both')),
	CONSTRAINT "kitchen_stations_minutes" CHECK ("kitchen_stations"."warn_minutes" between 1 and 240 and "kitchen_stations"."overdue_minutes" between 1 and 240 and "kitchen_stations"."warn_minutes" <= "kitchen_stations"."overdue_minutes")
);
--> statement-breakpoint
CREATE TABLE "kitchen_ticket_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"branch_id" uuid NOT NULL,
	"ticket_id" uuid NOT NULL,
	"order_item_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"name" jsonb NOT NULL,
	"variant_name" jsonb,
	"modifiers" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"note" text,
	"quantity" integer NOT NULL,
	"cancelled_quantity" integer DEFAULT 0 NOT NULL,
	"status" text NOT NULL,
	"sort_order" integer NOT NULL,
	CONSTRAINT "kitchen_ticket_items_quantity" CHECK ("kitchen_ticket_items"."quantity" between 1 and 999),
	CONSTRAINT "kitchen_ticket_items_cancelled" CHECK ("kitchen_ticket_items"."cancelled_quantity" between 0 and "kitchen_ticket_items"."quantity"),
	CONSTRAINT "kitchen_ticket_items_status" CHECK ("kitchen_ticket_items"."status" in ('waiting', 'preparing', 'done', 'cancelled'))
);
--> statement-breakpoint
CREATE TABLE "kitchen_tickets" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"branch_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"station_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"voids_ticket_id" uuid,
	"status" text NOT NULL,
	"priority" text DEFAULT 'normal' NOT NULL,
	"queue_number" integer,
	"queue_prefix" text,
	"order_type" text NOT NULL,
	"business_date" date NOT NULL,
	"sent_at" timestamp with time zone NOT NULL,
	"started_at" timestamp with time zone,
	"done_at" timestamp with time zone,
	"done_by" uuid,
	"device_id" uuid,
	"created_by" uuid,
	CONSTRAINT "kitchen_tickets_kind" CHECK ("kitchen_tickets"."kind" in ('order', 'void')),
	CONSTRAINT "kitchen_tickets_status" CHECK ("kitchen_tickets"."status" in ('waiting', 'preparing', 'done', 'cancelled')),
	CONSTRAINT "kitchen_tickets_priority" CHECK ("kitchen_tickets"."priority" in ('normal', 'rush', 'later'))
);
--> statement-breakpoint
ALTER TABLE "kitchen_routes" ADD CONSTRAINT "kitchen_routes_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kitchen_routes" ADD CONSTRAINT "kitchen_routes_station_id_kitchen_stations_id_fk" FOREIGN KEY ("station_id") REFERENCES "public"."kitchen_stations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kitchen_routes" ADD CONSTRAINT "kitchen_routes_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kitchen_routes" ADD CONSTRAINT "kitchen_routes_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kitchen_stations" ADD CONSTRAINT "kitchen_stations_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kitchen_ticket_items" ADD CONSTRAINT "kitchen_ticket_items_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kitchen_ticket_items" ADD CONSTRAINT "kitchen_ticket_items_ticket_id_kitchen_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."kitchen_tickets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kitchen_ticket_items" ADD CONSTRAINT "kitchen_ticket_items_order_item_id_order_items_id_fk" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kitchen_tickets" ADD CONSTRAINT "kitchen_tickets_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kitchen_tickets" ADD CONSTRAINT "kitchen_tickets_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kitchen_tickets" ADD CONSTRAINT "kitchen_tickets_station_id_kitchen_stations_id_fk" FOREIGN KEY ("station_id") REFERENCES "public"."kitchen_stations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kitchen_tickets" ADD CONSTRAINT "kitchen_tickets_device_id_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."devices"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "kitchen_routes_category_unique" ON "kitchen_routes" USING btree ("branch_id","category_id") WHERE "kitchen_routes"."category_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "kitchen_routes_product_unique" ON "kitchen_routes" USING btree ("branch_id","product_id") WHERE "kitchen_routes"."product_id" is not null;--> statement-breakpoint
CREATE INDEX "kitchen_routes_station_idx" ON "kitchen_routes" USING btree ("station_id");--> statement-breakpoint
CREATE INDEX "kitchen_stations_branch_idx" ON "kitchen_stations" USING btree ("branch_id","sort_order");--> statement-breakpoint
CREATE INDEX "kitchen_ticket_items_ticket_idx" ON "kitchen_ticket_items" USING btree ("ticket_id","sort_order");--> statement-breakpoint
CREATE INDEX "kitchen_ticket_items_order_item_idx" ON "kitchen_ticket_items" USING btree ("order_item_id");--> statement-breakpoint
CREATE INDEX "kitchen_tickets_board_idx" ON "kitchen_tickets" USING btree ("branch_id","status","sent_at");--> statement-breakpoint
CREATE INDEX "kitchen_tickets_station_idx" ON "kitchen_tickets" USING btree ("station_id","sent_at");--> statement-breakpoint
CREATE INDEX "kitchen_tickets_order_idx" ON "kitchen_tickets" USING btree ("order_id");
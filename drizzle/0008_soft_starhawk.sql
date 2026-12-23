CREATE TABLE "made_to_order_reservations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"window_id" uuid NOT NULL,
	"variant_id" uuid NOT NULL,
	"quantity" integer NOT NULL,
	"status" text DEFAULT 'HELD' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_mto_reservation_quantity" CHECK ("made_to_order_reservations"."quantity" > 0),
	CONSTRAINT "chk_mto_reservation_status" CHECK ("made_to_order_reservations"."status" IN ('HELD', 'COMMITTED', 'RELEASED', 'EXPIRED', 'FULFILLED'))
);
--> statement-breakpoint
CREATE TABLE "made_to_order_windows" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"variant_id" uuid NOT NULL,
	"capacity" integer NOT NULL,
	"reserved" integer DEFAULT 0 NOT NULL,
	"committed" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'OPEN' NOT NULL,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone,
	"created_by" uuid,
	CONSTRAINT "chk_mto_window_capacity" CHECK ("made_to_order_windows"."capacity" > 0),
	CONSTRAINT "chk_mto_window_counts" CHECK ("made_to_order_windows"."reserved" >= 0 AND "made_to_order_windows"."committed" >= 0 AND "made_to_order_windows"."reserved" + "made_to_order_windows"."committed" <= "made_to_order_windows"."capacity"),
	CONSTRAINT "chk_mto_window_status" CHECK ("made_to_order_windows"."status" IN ('OPEN', 'COMPLETED', 'CLOSED'))
);
--> statement-breakpoint
ALTER TABLE "order_items" ALTER COLUMN "batch_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "order_items" ALTER COLUMN "batch_code_snapshot" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "order_items" ALTER COLUMN "harvest_date_snapshot" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "product_variants" ADD COLUMN "is_made_to_order" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "product_variants" ADD COLUMN "made_to_order_dispatch_days" smallint DEFAULT 2 NOT NULL;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "made_to_order_window_id" uuid;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "is_made_to_order" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "made_to_order_dispatch_by_snapshot" date;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "shelf_life_days_snapshot" integer;--> statement-breakpoint
ALTER TABLE "made_to_order_reservations" ADD CONSTRAINT "made_to_order_reservations_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "made_to_order_reservations" ADD CONSTRAINT "made_to_order_reservations_window_id_made_to_order_windows_id_fk" FOREIGN KEY ("window_id") REFERENCES "public"."made_to_order_windows"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "made_to_order_reservations" ADD CONSTRAINT "made_to_order_reservations_variant_id_product_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "public"."product_variants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "made_to_order_windows" ADD CONSTRAINT "made_to_order_windows_variant_id_product_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "public"."product_variants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "made_to_order_windows" ADD CONSTRAINT "made_to_order_windows_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_mto_reservations_order_status" ON "made_to_order_reservations" USING btree ("order_id","status");--> statement-breakpoint
CREATE INDEX "idx_mto_reservations_expiry" ON "made_to_order_reservations" USING btree ("expires_at") WHERE "made_to_order_reservations"."status" = 'HELD';--> statement-breakpoint
CREATE UNIQUE INDEX "uq_mto_windows_one_open_variant" ON "made_to_order_windows" USING btree ("variant_id") WHERE "made_to_order_windows"."status" = 'OPEN';--> statement-breakpoint
CREATE INDEX "idx_mto_windows_variant" ON "made_to_order_windows" USING btree ("variant_id","status");--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_made_to_order_window_id_made_to_order_windows_id_fk" FOREIGN KEY ("made_to_order_window_id") REFERENCES "public"."made_to_order_windows"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_variants" ADD CONSTRAINT "chk_variant_mto_dispatch_days" CHECK ("product_variants"."made_to_order_dispatch_days" BETWEEN 1 AND 14);--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "chk_order_item_traceability" CHECK (("order_items"."is_made_to_order" = TRUE AND "order_items"."made_to_order_window_id" IS NOT NULL AND "order_items"."made_to_order_dispatch_by_snapshot" IS NOT NULL) OR ("order_items"."is_made_to_order" = FALSE AND "order_items"."batch_id" IS NOT NULL AND "order_items"."batch_code_snapshot" IS NOT NULL AND "order_items"."harvest_date_snapshot" IS NOT NULL));
--> statement-breakpoint
ALTER TABLE public.made_to_order_windows ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.made_to_order_reservations ENABLE ROW LEVEL SECURITY;
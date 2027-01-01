CREATE TABLE "seasonal_product_interests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL,
	"variant_id" uuid,
	"user_id" uuid,
	"full_name" varchar(120) NOT NULL,
	"email" varchar(160) NOT NULL,
	"season_label" varchar(80),
	"season_starts_on" date,
	"source" varchar(40) DEFAULT 'pdp' NOT NULL,
	"notified_at" timestamp with time zone,
	"notified_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_seasonal_interest_source" CHECK ("seasonal_product_interests"."source" IN ('pdp', 'product_card', 'seasonal_page'))
);
--> statement-breakpoint
ALTER TABLE "seasonal_product_interests" ADD CONSTRAINT "seasonal_product_interests_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seasonal_product_interests" ADD CONSTRAINT "seasonal_product_interests_variant_id_product_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "public"."product_variants"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seasonal_product_interests" ADD CONSTRAINT "seasonal_product_interests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seasonal_product_interests" ADD CONSTRAINT "seasonal_product_interests_notified_by_users_id_fk" FOREIGN KEY ("notified_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_seasonal_interest_pending_email" ON "seasonal_product_interests" USING btree ("product_id","email") WHERE "seasonal_product_interests"."notified_at" IS NULL;--> statement-breakpoint
CREATE INDEX "idx_seasonal_interest_product_created" ON "seasonal_product_interests" USING btree ("product_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_seasonal_interest_pending" ON "seasonal_product_interests" USING btree ("product_id") WHERE "seasonal_product_interests"."notified_at" IS NULL;--> statement-breakpoint
ALTER TABLE "public"."seasonal_product_interests" ENABLE ROW LEVEL SECURITY;
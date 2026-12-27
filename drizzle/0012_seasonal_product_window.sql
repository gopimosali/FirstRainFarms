ALTER TABLE "products" ADD COLUMN "is_seasonal" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "season_label" varchar(80);--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "season_starts_on" date;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "season_ends_on" date;--> statement-breakpoint
CREATE INDEX "idx_products_seasonal_active" ON "products" USING btree ("season_starts_on","season_ends_on") WHERE "products"."is_seasonal" = TRUE AND "products"."deleted_at" IS NULL;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "chk_product_seasonal_window" CHECK ((NOT "products"."is_seasonal" OR ("products"."season_starts_on" IS NOT NULL AND "products"."season_ends_on" IS NOT NULL)) AND ("products"."season_starts_on" IS NULL OR "products"."season_ends_on" IS NULL OR "products"."season_ends_on" >= "products"."season_starts_on"));
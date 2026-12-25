ALTER TABLE "product_variants" ALTER COLUMN "made_to_order_dispatch_days" SET DEFAULT 1;--> statement-breakpoint
ALTER TABLE "serviceable_pincodes" ADD COLUMN "dispatch_mode" text DEFAULT 'MANUAL' NOT NULL;--> statement-breakpoint
ALTER TABLE "serviceable_pincodes" ADD COLUMN "origin_pincode" varchar(10);--> statement-breakpoint
ALTER TABLE "serviceable_pincodes" ADD COLUMN "origin_lat" double precision;--> statement-breakpoint
ALTER TABLE "serviceable_pincodes" ADD COLUMN "origin_lng" double precision;--> statement-breakpoint
ALTER TABLE "serviceable_pincodes" ADD CONSTRAINT "chk_serviceable_pincode_dispatch_mode" CHECK ("serviceable_pincodes"."dispatch_mode" IN ('MANUAL', 'SHIPROCKET'));
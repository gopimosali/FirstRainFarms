CREATE TABLE "domain_outbox_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_name" varchar(100) NOT NULL,
	"aggregate_type" varchar(50) NOT NULL,
	"aggregate_id" uuid NOT NULL,
	"payload_json" jsonb NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"attempts" smallint DEFAULT 0 NOT NULL,
	"last_error" text,
	"available_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_outbox_status" CHECK ("domain_outbox_events"."status" IN ('PENDING', 'DISPATCHED', 'FAILED'))
);
--> statement-breakpoint
CREATE TABLE "uploads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_user_id" uuid NOT NULL,
	"vendor_id" uuid,
	"purpose" text NOT NULL,
	"quarantine_key" text NOT NULL,
	"public_key" text,
	"mime_type" varchar(80) NOT NULL,
	"size_bytes" integer NOT NULL,
	"sha256_hex" varchar(64),
	"status" text DEFAULT 'PENDING_UPLOAD' NOT NULL,
	"verified_at" timestamp with time zone,
	"promoted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uploads_quarantine_key_unique" UNIQUE("quarantine_key"),
	CONSTRAINT "uploads_public_key_unique" UNIQUE("public_key"),
	CONSTRAINT "chk_upload_purpose" CHECK ("uploads"."purpose" IN ('product_photo', 'claim_photo', 'vendor_kyc', 'lab_report')),
	CONSTRAINT "chk_upload_status" CHECK ("uploads"."status" IN ('PENDING_UPLOAD', 'QUARANTINED', 'VERIFIED', 'PROMOTED', 'REJECTED')),
	CONSTRAINT "chk_upload_size_pos" CHECK ("uploads"."size_bytes" > 0)
);
--> statement-breakpoint
ALTER TABLE "promotion_redemptions" DROP CONSTRAINT "promotion_redemptions_order_id_unique";--> statement-breakpoint
ALTER TABLE "product_reviews" ALTER COLUMN "status" SET DEFAULT 'PENDING';--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "step_up_verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "vendors" ADD COLUMN "state_code" char(2);--> statement-breakpoint
UPDATE "vendors"
SET "state_code" = CASE LOWER(TRIM("state"))
  WHEN 'jammu and kashmir' THEN '01' WHEN 'himachal pradesh' THEN '02' WHEN 'punjab' THEN '03'
  WHEN 'chandigarh' THEN '04' WHEN 'uttarakhand' THEN '05' WHEN 'haryana' THEN '06'
  WHEN 'delhi' THEN '07' WHEN 'rajasthan' THEN '08' WHEN 'uttar pradesh' THEN '09'
  WHEN 'bihar' THEN '10' WHEN 'sikkim' THEN '11' WHEN 'arunachal pradesh' THEN '12'
  WHEN 'nagaland' THEN '13' WHEN 'manipur' THEN '14' WHEN 'mizoram' THEN '15'
  WHEN 'tripura' THEN '16' WHEN 'meghalaya' THEN '17' WHEN 'assam' THEN '18'
  WHEN 'west bengal' THEN '19' WHEN 'jharkhand' THEN '20' WHEN 'odisha' THEN '21'
  WHEN 'chhattisgarh' THEN '22' WHEN 'madhya pradesh' THEN '23' WHEN 'gujarat' THEN '24'
  WHEN 'maharashtra' THEN '27' WHEN 'karnataka' THEN '29' WHEN 'goa' THEN '30'
  WHEN 'lakshadweep' THEN '31' WHEN 'kerala' THEN '32' WHEN 'tamil nadu' THEN '33'
  WHEN 'puducherry' THEN '34' WHEN 'andaman and nicobar islands' THEN '35'
  WHEN 'telangana' THEN '36' WHEN 'andhra pradesh' THEN '37' WHEN 'ladakh' THEN '38'
  ELSE NULL
END
WHERE "state_code" IS NULL;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "vendors" WHERE "state_code" IS NULL) THEN
    RAISE EXCEPTION 'MIGRATION_ABORTED: vendors.state_code could not be mapped from vendors.state for one or more rows';
  END IF;
END $$;--> statement-breakpoint
ALTER TABLE "vendors" ALTER COLUMN "state_code" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "invoices_and_credit_notes" ADD COLUMN "place_of_supply_state_code" char(2);--> statement-breakpoint
ALTER TABLE "invoices_and_credit_notes" ADD COLUMN "origin_state_code" char(2) DEFAULT '37' NOT NULL;--> statement-breakpoint
ALTER TABLE "uploads" ADD CONSTRAINT "uploads_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "uploads" ADD CONSTRAINT "uploads_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_outbox_pending" ON "domain_outbox_events" USING btree ("available_at") WHERE "domain_outbox_events"."status" = 'PENDING';--> statement-breakpoint
CREATE INDEX "idx_uploads_owner" ON "uploads" USING btree ("owner_user_id","created_at");--> statement-breakpoint
ALTER TABLE "promotion_redemptions" ADD CONSTRAINT "uq_promo_redemptions_order_promo" UNIQUE("order_id","promotion_id");
ALTER TABLE "vendors" ALTER COLUMN "fssai_license_no" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "vendors" ALTER COLUMN "fssai_expires_at" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "vendors" ALTER COLUMN "fssai_doc_r2_key" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "vendors" ADD COLUMN "fssai_exempt" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "vendors" ADD CONSTRAINT "chk_vendor_fssai_required" CHECK ("vendors"."fssai_exempt" OR ("vendors"."fssai_license_no" IS NOT NULL AND "vendors"."fssai_expires_at" IS NOT NULL));
CREATE TABLE "product_review_votes" (
	"review_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_review_votes_review_id_user_id_pk" PRIMARY KEY("review_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "uploads" DROP CONSTRAINT "chk_upload_purpose";--> statement-breakpoint
ALTER TABLE "product_reviews" ADD COLUMN "photo_upload_ids_json" jsonb;--> statement-breakpoint
ALTER TABLE "product_reviews" ADD COLUMN "reviewer_city" varchar(100);--> statement-breakpoint
ALTER TABLE "product_reviews" ADD COLUMN "helpful_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "product_reviews" ADD COLUMN "vendor_replied_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "product_reviews" ADD COLUMN "vendor_replied_by" uuid;--> statement-breakpoint
ALTER TABLE "product_reviews" ADD COLUMN "moderated_by" uuid;--> statement-breakpoint
ALTER TABLE "product_reviews" ADD COLUMN "moderated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "product_reviews" ADD COLUMN "moderation_note" varchar(300);--> statement-breakpoint
ALTER TABLE "product_reviews" ADD COLUMN "edited_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "product_reviews" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "product_review_votes" ADD CONSTRAINT "product_review_votes_review_id_product_reviews_id_fk" FOREIGN KEY ("review_id") REFERENCES "public"."product_reviews"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_review_votes" ADD CONSTRAINT "product_review_votes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_review_votes_user" ON "product_review_votes" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "product_reviews" ADD CONSTRAINT "product_reviews_vendor_replied_by_users_id_fk" FOREIGN KEY ("vendor_replied_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_reviews" ADD CONSTRAINT "product_reviews_moderated_by_users_id_fk" FOREIGN KEY ("moderated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_reviews_user_product" ON "product_reviews" USING btree ("user_id","product_id");--> statement-breakpoint
CREATE INDEX "idx_reviews_status_created" ON "product_reviews" USING btree ("status","created_at");--> statement-breakpoint
ALTER TABLE "product_reviews" ADD CONSTRAINT "chk_review_helpful_nonneg" CHECK ("product_reviews"."helpful_count" >= 0);--> statement-breakpoint
ALTER TABLE "uploads" ADD CONSTRAINT "chk_upload_purpose" CHECK ("uploads"."purpose" IN ('product_photo', 'claim_photo', 'review_photo', 'vendor_kyc', 'lab_report'));--> statement-breakpoint
ALTER TABLE "public"."product_review_votes" ENABLE ROW LEVEL SECURITY;
CREATE TABLE "accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"provider_id" varchar(40) NOT NULL,
	"account_id" varchar(150) NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_accounts_provider_account" UNIQUE("provider_id","account_id")
);
--> statement-breakpoint
CREATE TABLE "invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"template_slug" varchar(50) NOT NULL,
	"vendor_id" uuid,
	"invited_by" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "permission_user" (
	"user_id" uuid NOT NULL,
	"permission" varchar(80) NOT NULL,
	"assigned_by" uuid,
	"assigned_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "permission_user_user_id_permission_pk" PRIMARY KEY("user_id","permission")
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token" varchar(255) NOT NULL,
	"user_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"ip_address" varchar(64),
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sessions_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text,
	"email_verified" boolean DEFAULT false NOT NULL,
	"email_is_synthetic" boolean DEFAULT false NOT NULL,
	"phone_e164" varchar(20),
	"phone_number_verified" boolean DEFAULT false NOT NULL,
	"name" varchar(150) NOT NULL,
	"image" text,
	"vendor_id" uuid,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"marketing_opt_in" boolean DEFAULT false NOT NULL,
	"two_factor_enabled" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email"),
	CONSTRAINT "users_phone_e164_unique" UNIQUE("phone_e164"),
	CONSTRAINT "chk_user_status" CHECK ("users"."status" IN ('ACTIVE', 'SUSPENDED')),
	CONSTRAINT "chk_user_contact" CHECK ("users"."email" IS NOT NULL OR "users"."phone_e164" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "verifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vendor_ledger_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vendor_id" uuid NOT NULL,
	"vendor_order_id" uuid,
	"payout_batch_id" uuid,
	"entry_type" text NOT NULL,
	"amount_paise" bigint NOT NULL,
	"note" varchar(255),
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_vendor_ledger_entry_type" CHECK ("vendor_ledger_entries"."entry_type" IN ('ORDER_CREDIT', 'PLATFORM_COMMISSION', 'SHIPPING_DEDUCTION', 'TCS_DEDUCTION', 'TDS_DEDUCTION', 'REFUND_CLAWBACK', 'DISPUTE_HOLD', 'ADJUSTMENT', 'PAYOUT_SETTLEMENT'))
);
--> statement-breakpoint
CREATE TABLE "vendor_payout_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vendor_id" uuid NOT NULL,
	"account_holder_name" varchar(150) NOT NULL,
	"bank_name" varchar(120),
	"account_number_last4" varchar(4),
	"account_number_enc" text,
	"ifsc_code" varchar(20),
	"upi_id" varchar(100),
	"cancelled_cheque_r2_key" text,
	"razorpay_account_id" varchar(100),
	"bank_verified" boolean DEFAULT false NOT NULL,
	"verified_by" uuid,
	"verified_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vendor_payout_accounts_vendor_id_unique" UNIQUE("vendor_id")
);
--> statement-breakpoint
CREATE TABLE "vendor_payout_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"idempotency_key" varchar(80) NOT NULL,
	"vendor_id" uuid NOT NULL,
	"total_amount_paise" bigint NOT NULL,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"utr_reference" varchar(100),
	"statement_r2_key" text,
	"executed_by" uuid NOT NULL,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vendor_payout_batches_idempotency_key_unique" UNIQUE("idempotency_key"),
	CONSTRAINT "vendor_payout_batches_utr_reference_unique" UNIQUE("utr_reference"),
	CONSTRAINT "chk_payout_amount_pos" CHECK ("vendor_payout_batches"."total_amount_paise" > 0),
	CONSTRAINT "chk_payout_status" CHECK ("vendor_payout_batches"."status" IN ('DRAFT', 'PROCESSING', 'PAID', 'FAILED'))
);
--> statement-breakpoint
CREATE TABLE "vendors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" varchar(120) NOT NULL,
	"business_name" varchar(180) NOT NULL,
	"contact_name" varchar(150) NOT NULL,
	"contact_email" text NOT NULL,
	"contact_phone" varchar(20) NOT NULL,
	"village" varchar(120) NOT NULL,
	"district" varchar(120) NOT NULL,
	"state" varchar(100) NOT NULL,
	"pickup_pincode" varchar(10) NOT NULL,
	"pickup_address" jsonb NOT NULL,
	"origin_story_md" text,
	"hero_image_url" text,
	"fulfillment_mode" text DEFAULT 'HUB_CONSOLIDATED' NOT NULL,
	"tax_model" text DEFAULT 'PRINCIPAL_INVENTORY' NOT NULL,
	"gstin" varchar(20),
	"fssai_license_no" varchar(30) NOT NULL,
	"fssai_expires_at" date NOT NULL,
	"fssai_doc_r2_key" text NOT NULL,
	"commission_bps" smallint DEFAULT 1500 NOT NULL,
	"status" text DEFAULT 'PENDING_APPROVAL' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vendors_slug_unique" UNIQUE("slug"),
	CONSTRAINT "chk_vendor_fulfillment_mode" CHECK ("vendors"."fulfillment_mode" IN ('VENDOR_DIRECT', 'HUB_CONSOLIDATED', 'LOCAL_DELIVERY')),
	CONSTRAINT "chk_vendor_tax_model" CHECK ("vendors"."tax_model" IN ('PRINCIPAL_INVENTORY', 'MARKETPLACE_ECO')),
	CONSTRAINT "chk_vendor_commission_bps" CHECK ("vendors"."commission_bps" >= 0 AND "vendors"."commission_bps" <= 5000),
	CONSTRAINT "chk_vendor_status" CHECK ("vendors"."status" IN ('PENDING_APPROVAL', 'ACTIVE', 'SUSPENDED', 'ARCHIVED')),
	CONSTRAINT "chk_eco_requires_gstin" CHECK ("vendors"."tax_model" != 'MARKETPLACE_ECO' OR "vendors"."gstin" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" varchar(100) NOT NULL,
	"name" varchar(120) NOT NULL,
	"parent_id" uuid,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "categories_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "product_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"variant_id" uuid NOT NULL,
	"batch_code" varchar(60) NOT NULL,
	"harvest_date" date NOT NULL,
	"packed_date" date,
	"expiry_date" date NOT NULL,
	"lab_report_url" text,
	"on_hand" integer DEFAULT 0 NOT NULL,
	"reserved" integer DEFAULT 0 NOT NULL,
	"available" integer GENERATED ALWAYS AS (on_hand - reserved) STORED,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_batches_batch_code_unique" UNIQUE("batch_code"),
	CONSTRAINT "chk_batch_on_hand" CHECK ("product_batches"."on_hand" >= 0),
	CONSTRAINT "chk_batch_reserved" CHECK ("product_batches"."reserved" >= 0 AND "product_batches"."reserved" <= "product_batches"."on_hand"),
	CONSTRAINT "chk_batch_status" CHECK ("product_batches"."status" IN ('ACTIVE', 'DEPLETED', 'EXPIRED', 'RECALLED'))
);
--> statement-breakpoint
CREATE TABLE "product_variants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL,
	"sku" varchar(80) NOT NULL,
	"label" varchar(100) NOT NULL,
	"packaging_type" text DEFAULT 'GLASS_JAR' NOT NULL,
	"image_url" text,
	"is_trial_size" boolean DEFAULT false NOT NULL,
	"mrp_paise" integer NOT NULL,
	"sale_price_paise" integer NOT NULL,
	"hsn_code" varchar(20) NOT NULL,
	"gst_rate_bps" smallint NOT NULL,
	"price_includes_gst" boolean DEFAULT true NOT NULL,
	"net_weight_grams" integer NOT NULL,
	"gross_weight_grams" integer NOT NULL,
	"length_cm" smallint NOT NULL,
	"width_cm" smallint NOT NULL,
	"height_cm" smallint NOT NULL,
	"shipping_profile_id" uuid NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_variants_sku_unique" UNIQUE("sku"),
	CONSTRAINT "chk_variant_packaging_type" CHECK ("product_variants"."packaging_type" IN ('GLASS_JAR', 'PET_EXPORT', 'TIN', 'POUCH', 'BOX')),
	CONSTRAINT "chk_variant_mrp_pos" CHECK ("product_variants"."mrp_paise" > 0),
	CONSTRAINT "chk_variant_sale_price" CHECK ("product_variants"."sale_price_paise" > 0 AND "product_variants"."sale_price_paise" <= "product_variants"."mrp_paise"),
	CONSTRAINT "chk_variant_gst_bps" CHECK ("product_variants"."gst_rate_bps" IN (0, 500, 1200, 1800, 2800))
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vendor_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"slug" varchar(150) NOT NULL,
	"title" varchar(200) NOT NULL,
	"subtitle" varchar(255),
	"description_md" text NOT NULL,
	"ingredients" text NOT NULL,
	"shelf_life_days" integer NOT NULL,
	"min_shippable_days" integer DEFAULT 15 NOT NULL,
	"min_shippable_days_intl" integer DEFAULT 75 NOT NULL,
	"is_export_eligible" boolean DEFAULT false NOT NULL,
	"restricted_country_codes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"export_hs_code" varchar(20),
	"storage_instructions" varchar(255),
	"village_origin" varchar(150) NOT NULL,
	"state_origin" varchar(100) NOT NULL,
	"fssai_license_no" varchar(30),
	"image_urls_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"approval_status" text DEFAULT 'DRAFT' NOT NULL,
	"preorder_opens_at" timestamp with time zone,
	"estimated_dispatch_date" date,
	"search_vector" "tsvector" GENERATED ALWAYS AS (to_tsvector('english', coalesce(title, '') || ' ' || coalesce(subtitle, '') || ' ' || coalesce(ingredients, '') || ' ' || coalesce(village_origin, ''))) STORED,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "products_slug_unique" UNIQUE("slug"),
	CONSTRAINT "chk_product_approval_status" CHECK ("products"."approval_status" IN ('DRAFT', 'PENDING_REVIEW', 'APPROVED', 'REJECTED', 'ARCHIVED'))
);
--> statement-breakpoint
CREATE TABLE "inventory_movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"batch_id" uuid NOT NULL,
	"delta_on_hand" integer DEFAULT 0 NOT NULL,
	"delta_reserved" integer DEFAULT 0 NOT NULL,
	"reason_code" text NOT NULL,
	"reference_type" varchar(40),
	"reference_id" uuid,
	"actor_user_id" uuid,
	"note" varchar(255),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_movement_reason" CHECK ("inventory_movements"."reason_code" IN ('RESTOCK', 'RESERVE', 'RELEASE', 'SALE_COMMIT', 'RETURN_RESTOCK', 'DAMAGED_EXPIRED', 'MANUAL_ADJUST'))
);
--> statement-breakpoint
CREATE TABLE "inventory_reservations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"batch_id" uuid NOT NULL,
	"quantity" integer NOT NULL,
	"status" text DEFAULT 'HELD' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_reservation_qty" CHECK ("inventory_reservations"."quantity" > 0),
	CONSTRAINT "chk_reservation_status" CHECK ("inventory_reservations"."status" IN ('HELD', 'COMMITTED', 'RELEASED', 'EXPIRED'))
);
--> statement-breakpoint
CREATE TABLE "export_dispatch_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"batch_code" varchar(40) NOT NULL,
	"corridor" text NOT NULL,
	"cutoff_at" timestamp with time zone NOT NULL,
	"scheduled_dispatch_date" date NOT NULL,
	"courier_provider" text DEFAULT 'SHIPROCKETX' NOT NULL,
	"master_awb" varchar(100),
	"status" text DEFAULT 'OPEN' NOT NULL,
	"total_orders" integer DEFAULT 0 NOT NULL,
	"total_billable_grams" integer DEFAULT 0 NOT NULL,
	"dispatched_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "export_dispatch_batches_batch_code_unique" UNIQUE("batch_code"),
	CONSTRAINT "chk_export_batch_corridor" CHECK ("export_dispatch_batches"."corridor" IN ('US_CA', 'UK_EU', 'UAE_SG', 'AU_NZ', 'ROW')),
	CONSTRAINT "chk_export_batch_provider" CHECK ("export_dispatch_batches"."courier_provider" IN ('SHIPROCKETX', 'DHL', 'FEDEX', 'ARAMEX', 'INDIA_POST_EMS', 'MANUAL')),
	CONSTRAINT "chk_export_batch_status" CHECK ("export_dispatch_batches"."status" IN ('OPEN', 'LOCKED', 'PACKING', 'CUSTOMS_CLEARED', 'IN_TRANSIT', 'COMPLETED'))
);
--> statement-breakpoint
CREATE TABLE "serviceable_pincodes" (
	"pincode" varchar(10) PRIMARY KEY NOT NULL,
	"city" varchar(100) NOT NULL,
	"state" varchar(100) NOT NULL,
	"local_fresh_ok" boolean DEFAULT false NOT NULL,
	"delivery_slots" jsonb
);
--> statement-breakpoint
CREATE TABLE "shipment_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shipment_id" uuid NOT NULL,
	"status" varchar(50) NOT NULL,
	"location" varchar(150),
	"raw_payload" jsonb,
	"occurred_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shipments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"vendor_order_id" uuid,
	"export_batch_id" uuid,
	"is_international" boolean DEFAULT false NOT NULL,
	"origin_type" text NOT NULL,
	"provider" text NOT NULL,
	"provider_shipment_id" varchar(100),
	"awb_code" varchar(100),
	"courier_name" varchar(100),
	"status" text DEFAULT 'PENDING' NOT NULL,
	"dead_weight_grams" integer NOT NULL,
	"length_cm" smallint NOT NULL,
	"width_cm" smallint NOT NULL,
	"height_cm" smallint NOT NULL,
	"billed_weight_grams" integer,
	"shipping_cost_paise" integer DEFAULT 0 NOT NULL,
	"weight_discrepancy_paise" integer DEFAULT 0 NOT NULL,
	"label_url" text,
	"tracking_url" text,
	"is_replacement" boolean DEFAULT false NOT NULL,
	"manifested_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_shipment_origin" CHECK ("shipments"."origin_type" IN ('VENDOR', 'HUB')),
	CONSTRAINT "chk_shipment_provider" CHECK ("shipments"."provider" IN ('SHIPROCKET', 'SHIPROCKETX', 'DELHIVERY', 'DHL', 'FEDEX', 'ARAMEX', 'INDIA_POST_EMS', 'LOCAL_RIDER', 'MANUAL')),
	CONSTRAINT "chk_shipment_status" CHECK ("shipments"."status" IN ('PENDING', 'MANIFESTED', 'READY_FOR_PICKUP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'NDR', 'RTO_IN_TRANSIT', 'RTO_DELIVERED', 'CANCELLED'))
);
--> statement-breakpoint
CREATE TABLE "shipping_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" varchar(40) NOT NULL,
	"name" varchar(100) NOT NULL,
	"requires_local" boolean DEFAULT false NOT NULL,
	"base_fee_paise" integer DEFAULT 0 NOT NULL,
	"free_above_paise" integer,
	"dispatch_cutoff_ist" smallint,
	"no_dispatch_weekdays" jsonb DEFAULT '[]'::jsonb NOT NULL,
	CONSTRAINT "shipping_profiles_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "shipping_zone_rates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"corridor" text NOT NULL,
	"country_codes_json" jsonb NOT NULL,
	"min_weight_grams" integer NOT NULL,
	"max_weight_grams" integer NOT NULL,
	"base_rate_paise" integer NOT NULL,
	"min_order_paise" integer DEFAULT 400000 NOT NULL,
	"free_above_paise" integer,
	"estimated_transit_days" varchar(20) DEFAULT '7-12 days' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_zone_corridor" CHECK ("shipping_zone_rates"."corridor" IN ('US_CA', 'UK_EU', 'UAE_SG', 'AU_NZ', 'ROW')),
	CONSTRAINT "chk_zone_weight_range" CHECK ("shipping_zone_rates"."min_weight_grams" >= 0 AND "shipping_zone_rates"."max_weight_grams" > "shipping_zone_rates"."min_weight_grams"),
	CONSTRAINT "chk_zone_rate_non_neg" CHECK ("shipping_zone_rates"."base_rate_paise" >= 0)
);
--> statement-breakpoint
CREATE TABLE "carts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"guest_token" varchar(80),
	"destination_country_code" varchar(2) DEFAULT 'IN' NOT NULL,
	"pincode" varchar(10),
	"coupon_code" varchar(50),
	"items_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"abandoned_notified_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "carts_user_id_unique" UNIQUE("user_id"),
	CONSTRAINT "carts_guest_token_unique" UNIQUE("guest_token"),
	CONSTRAINT "chk_cart_owner" CHECK ("carts"."user_id" IS NOT NULL OR "carts"."guest_token" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "claims" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"vendor_order_id" uuid NOT NULL,
	"order_item_id" uuid,
	"user_id" uuid,
	"reason" text NOT NULL,
	"description" text,
	"photo_r2_keys_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text DEFAULT 'REQUESTED' NOT NULL,
	"resolution_type" text,
	"refund_amount_paise" integer,
	"fault_party" text,
	"resolved_by" uuid,
	"resolution_note" text,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_claim_reason" CHECK ("claims"."reason" IN ('LEAKED', 'BROKEN_GLASS', 'WRONG_ITEM', 'EXPIRED', 'MISSING_ITEM')),
	CONSTRAINT "chk_claim_status" CHECK ("claims"."status" IN ('REQUESTED', 'UNDER_REVIEW', 'APPROVED_REFUND', 'APPROVED_REPLACEMENT', 'APPROVED_WALLET', 'REJECTED', 'CLOSED')),
	CONSTRAINT "chk_claim_resolution" CHECK ("claims"."resolution_type" IS NULL OR "claims"."resolution_type" IN ('REPLACEMENT', 'WALLET', 'RAZORPAY_REFUND')),
	CONSTRAINT "chk_claim_fault" CHECK ("claims"."fault_party" IS NULL OR "claims"."fault_party" IN ('VENDOR', 'COURIER', 'HUB', 'CUSTOMER'))
);
--> statement-breakpoint
CREATE TABLE "fiscal_counters" (
	"fiscal_year" varchar(10) NOT NULL,
	"document_type" text NOT NULL,
	"last_seq" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "fiscal_counters_fiscal_year_document_type_pk" PRIMARY KEY("fiscal_year","document_type"),
	CONSTRAINT "chk_fiscal_counter_type" CHECK ("fiscal_counters"."document_type" IN ('TAX_INVOICE', 'EXPORT_INVOICE', 'CREDIT_NOTE'))
);
--> statement-breakpoint
CREATE TABLE "invoices_and_credit_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_type" text NOT NULL,
	"document_number" varchar(40) NOT NULL,
	"fiscal_year" varchar(10) NOT NULL,
	"order_id" uuid NOT NULL,
	"vendor_order_id" uuid,
	"original_invoice_id" uuid,
	"destination_country_code" varchar(2) DEFAULT 'IN' NOT NULL,
	"place_of_supply_state" varchar(100) NOT NULL,
	"origin_state" varchar(100) NOT NULL,
	"iec_code" varchar(30),
	"lut_number" varchar(60),
	"taxable_total_paise" integer NOT NULL,
	"cgst_total_paise" integer DEFAULT 0 NOT NULL,
	"sgst_total_paise" integer DEFAULT 0 NOT NULL,
	"igst_total_paise" integer DEFAULT 0 NOT NULL,
	"grand_total_paise" integer NOT NULL,
	"pdf_r2_key" text NOT NULL,
	"commercial_invoice_r2_key" text,
	"issued_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoices_and_credit_notes_document_number_unique" UNIQUE("document_number"),
	CONSTRAINT "chk_doc_type" CHECK ("invoices_and_credit_notes"."document_type" IN ('TAX_INVOICE', 'EXPORT_INVOICE', 'CREDIT_NOTE'))
);
--> statement-breakpoint
CREATE TABLE "order_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"vendor_order_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"variant_id" uuid NOT NULL,
	"batch_id" uuid NOT NULL,
	"bundle_id" uuid,
	"quantity" integer NOT NULL,
	"product_title_snapshot" varchar(200) NOT NULL,
	"variant_label_snapshot" varchar(100) NOT NULL,
	"sku_snapshot" varchar(80) NOT NULL,
	"vendor_name_snapshot" varchar(150) NOT NULL,
	"batch_code_snapshot" varchar(60) NOT NULL,
	"harvest_date_snapshot" date NOT NULL,
	"hsn_code" varchar(20) NOT NULL,
	"gst_rate_bps" smallint NOT NULL,
	"unit_price_paise" integer NOT NULL,
	"discount_paise" integer DEFAULT 0 NOT NULL,
	"taxable_value_paise" integer NOT NULL,
	"gst_amount_paise" integer NOT NULL,
	"cgst_paise" integer DEFAULT 0 NOT NULL,
	"sgst_paise" integer DEFAULT 0 NOT NULL,
	"igst_paise" integer DEFAULT 0 NOT NULL,
	"line_total_paise" integer NOT NULL,
	CONSTRAINT "chk_order_item_qty" CHECK ("order_items"."quantity" > 0)
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_number" varchar(30) NOT NULL,
	"idempotency_key" varchar(80) NOT NULL,
	"source" text DEFAULT 'WEB' NOT NULL,
	"attribution_json" jsonb,
	"user_id" uuid,
	"customer_name" varchar(150) NOT NULL,
	"customer_email" text,
	"customer_phone_e164" varchar(20) NOT NULL,
	"shipping_address_json" jsonb NOT NULL,
	"billing_address_json" jsonb,
	"is_export" boolean DEFAULT false NOT NULL,
	"destination_country_code" varchar(2) DEFAULT 'IN' NOT NULL,
	"export_batch_id" uuid,
	"incoterm" text,
	"presentment_currency" varchar(3) DEFAULT 'INR' NOT NULL,
	"presentment_total_minor" integer,
	"fx_rate_snapshot" numeric(12, 6),
	"is_gift" boolean DEFAULT false NOT NULL,
	"gift_message" varchar(300),
	"subtotal_paise" integer NOT NULL,
	"discount_paise" integer DEFAULT 0 NOT NULL,
	"shipping_fee_paise" integer DEFAULT 0 NOT NULL,
	"shipping_gst_rate_bps" smallint DEFAULT 0 NOT NULL,
	"shipping_tax_paise" integer DEFAULT 0 NOT NULL,
	"wallet_used_paise" integer DEFAULT 0 NOT NULL,
	"tax_total_paise" integer NOT NULL,
	"grand_total_paise" integer NOT NULL,
	"amount_due_paise" integer NOT NULL,
	"refunded_total_paise" integer DEFAULT 0 NOT NULL,
	"has_active_dispute" boolean DEFAULT false NOT NULL,
	"coupon_code_snapshot" varchar(50),
	"razorpay_order_id" varchar(100),
	"razorpay_payment_id" varchar(100),
	"payment_method" varchar(40),
	"payment_status" text DEFAULT 'PENDING' NOT NULL,
	"fulfillment_status" text DEFAULT 'UNFULFILLED' NOT NULL,
	"return_claim_status" text DEFAULT 'NONE' NOT NULL,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "orders_order_number_unique" UNIQUE("order_number"),
	CONSTRAINT "orders_idempotency_key_unique" UNIQUE("idempotency_key"),
	CONSTRAINT "orders_razorpay_order_id_unique" UNIQUE("razorpay_order_id"),
	CONSTRAINT "orders_razorpay_payment_id_unique" UNIQUE("razorpay_payment_id"),
	CONSTRAINT "chk_order_source" CHECK ("orders"."source" IN ('WEB', 'WHATSAPP_ASSISTED', 'CORPORATE_GIFTING')),
	CONSTRAINT "chk_order_incoterm" CHECK ("orders"."incoterm" IS NULL OR "orders"."incoterm" IN ('DDU', 'DDP')),
	CONSTRAINT "chk_order_payment_status" CHECK ("orders"."payment_status" IN ('PENDING','PAID','PARTIALLY_REFUNDED','REFUNDED','FAILED','EXPIRED','PAID_REFUND_REQUIRED')),
	CONSTRAINT "chk_order_fulfillment_status" CHECK ("orders"."fulfillment_status" IN ('UNFULFILLED','BATCHED_FOR_EXPORT','PACKING','READY_TO_SHIP','PARTIALLY_SHIPPED','SHIPPED','DELIVERED','RTO','CANCELLED')),
	CONSTRAINT "chk_order_return_claim_status" CHECK ("orders"."return_claim_status" IN ('NONE','REQUESTED','UNDER_REVIEW','APPROVED_REFUND','APPROVED_REPLACEMENT','REJECTED','CLOSED'))
);
--> statement-breakpoint
CREATE TABLE "refunds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"idempotency_key" varchar(80) NOT NULL,
	"order_id" uuid NOT NULL,
	"claim_id" uuid,
	"credit_note_id" uuid,
	"razorpay_refund_id" varchar(100),
	"razorpay_amount_paise" integer DEFAULT 0 NOT NULL,
	"wallet_amount_paise" integer DEFAULT 0 NOT NULL,
	"presentment_refund_minor" integer,
	"refund_fx_variance_paise" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'INITIATED' NOT NULL,
	"reason" varchar(200) NOT NULL,
	"created_by" uuid,
	"processed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "refunds_idempotency_key_unique" UNIQUE("idempotency_key"),
	CONSTRAINT "refunds_razorpay_refund_id_unique" UNIQUE("razorpay_refund_id"),
	CONSTRAINT "chk_refund_amounts" CHECK ("refunds"."razorpay_amount_paise" >= 0 AND "refunds"."wallet_amount_paise" >= 0),
	CONSTRAINT "chk_refund_status" CHECK ("refunds"."status" IN ('INITIATED', 'PROCESSED', 'FAILED'))
);
--> statement-breakpoint
CREATE TABLE "vendor_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"vendor_id" uuid NOT NULL,
	"sub_order_number" varchar(40) NOT NULL,
	"fulfillment_mode" text NOT NULL,
	"subtotal_paise" integer NOT NULL,
	"discount_paise" integer DEFAULT 0 NOT NULL,
	"vendor_discount_paise" integer DEFAULT 0 NOT NULL,
	"commission_bps" smallint NOT NULL,
	"commission_paise" integer NOT NULL,
	"net_payable_paise" integer NOT NULL,
	"payment_status" text DEFAULT 'PENDING' NOT NULL,
	"fulfillment_status" text DEFAULT 'UNFULFILLED' NOT NULL,
	"return_claim_status" text DEFAULT 'NONE' NOT NULL,
	"hub_qc_passed_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"settlement_eligible_at" timestamp with time zone,
	"settled_to_ledger" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vendor_orders_sub_order_number_unique" UNIQUE("sub_order_number"),
	CONSTRAINT "chk_vo_fulfillment_mode" CHECK ("vendor_orders"."fulfillment_mode" IN ('VENDOR_DIRECT','HUB_CONSOLIDATED','LOCAL_DELIVERY')),
	CONSTRAINT "chk_vo_payment_status" CHECK ("vendor_orders"."payment_status" IN ('PENDING','PAID','PARTIALLY_REFUNDED','REFUNDED','FAILED','EXPIRED','PAID_REFUND_REQUIRED')),
	CONSTRAINT "chk_vo_fulfillment_status" CHECK ("vendor_orders"."fulfillment_status" IN ('UNFULFILLED','BATCHED_FOR_EXPORT','PACKING','READY_TO_SHIP','SHIPPED','DELIVERED','RTO','CANCELLED')),
	CONSTRAINT "chk_vo_return_claim_status" CHECK ("vendor_orders"."return_claim_status" IN ('NONE','REQUESTED','UNDER_REVIEW','APPROVED_REFUND','APPROVED_REPLACEMENT','REJECTED','CLOSED'))
);
--> statement-breakpoint
CREATE TABLE "bundle_items" (
	"bundle_id" uuid NOT NULL,
	"component_variant_id" uuid NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "bundle_items_bundle_id_component_variant_id_pk" PRIMARY KEY("bundle_id","component_variant_id"),
	CONSTRAINT "chk_bundle_item_qty" CHECK ("bundle_items"."quantity" > 0)
);
--> statement-breakpoint
CREATE TABLE "bundles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_variant_id" uuid NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bundles_product_variant_id_unique" UNIQUE("product_variant_id")
);
--> statement-breakpoint
CREATE TABLE "campaigns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" varchar(120) NOT NULL,
	"name" varchar(150) NOT NULL,
	"hero_headline" varchar(200) NOT NULL,
	"hero_subcopy" varchar(300),
	"theme_banner_url" text,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "campaigns_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "promotion_redemptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"promotion_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"user_id" uuid,
	"customer_phone_e164" varchar(20) NOT NULL,
	"discount_paise" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "promotion_redemptions_order_id_unique" UNIQUE("order_id")
);
--> statement-breakpoint
CREATE TABLE "promotions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campaign_id" uuid,
	"code" varchar(50),
	"type" text NOT NULL,
	"value" integer NOT NULL,
	"min_cart_paise" integer DEFAULT 0 NOT NULL,
	"max_discount_paise" integer,
	"scope" text DEFAULT 'ALL' NOT NULL,
	"scope_ids_json" jsonb,
	"funded_by" text DEFAULT 'PLATFORM' NOT NULL,
	"stackable" boolean DEFAULT false NOT NULL,
	"usage_limit_total" integer,
	"current_uses" integer DEFAULT 0 NOT NULL,
	"usage_limit_per_user" integer,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "promotions_code_unique" UNIQUE("code"),
	CONSTRAINT "chk_promo_type" CHECK ("promotions"."type" IN ('PERCENT_OFF', 'FLAT_OFF', 'FREE_SHIPPING', 'BXGY', 'TIERED_GIFT')),
	CONSTRAINT "chk_promo_scope" CHECK ("promotions"."scope" IN ('ALL', 'CATEGORY', 'PRODUCT', 'VENDOR')),
	CONSTRAINT "chk_promo_funded_by" CHECK ("promotions"."funded_by" IN ('PLATFORM', 'VENDOR'))
);
--> statement-breakpoint
CREATE TABLE "customer_addresses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"label" varchar(40) DEFAULT 'Home' NOT NULL,
	"recipient_name" varchar(150) NOT NULL,
	"phone_e164" varchar(20) NOT NULL,
	"line1" varchar(200) NOT NULL,
	"line2" varchar(200),
	"landmark" varchar(150),
	"city" varchar(100) NOT NULL,
	"state" varchar(100) NOT NULL,
	"pincode" varchar(10) NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "customer_wallet_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"entry_type" text NOT NULL,
	"amount_paise" bigint NOT NULL,
	"reference_type" varchar(40),
	"reference_id" uuid,
	"expires_at" timestamp with time zone,
	"expiry_processed_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_wallet_entry_type" CHECK ("customer_wallet_entries"."entry_type" IN ('CLAIM_CREDIT', 'GOODWILL_BONUS', 'REFERRAL_REWARD', 'ORDER_REDEMPTION', 'ORDER_REVERSAL', 'EXPIRY'))
);
--> statement-breakpoint
CREATE TABLE "product_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"order_item_id" uuid NOT NULL,
	"rating" smallint NOT NULL,
	"title" varchar(150),
	"body" text,
	"photo_urls_json" jsonb,
	"status" text DEFAULT 'PUBLISHED' NOT NULL,
	"vendor_reply" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_reviews_order_item_id_unique" UNIQUE("order_item_id"),
	CONSTRAINT "chk_review_rating" CHECK ("product_reviews"."rating" BETWEEN 1 AND 5),
	CONSTRAINT "chk_review_status" CHECK ("product_reviews"."status" IN ('PENDING', 'PUBLISHED', 'HIDDEN'))
);
--> statement-breakpoint
CREATE TABLE "product_waitlists" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"variant_id" uuid NOT NULL,
	"email" text,
	"phone_e164" varchar(20),
	"notified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_waitlist_contact" CHECK ("product_waitlists"."email" IS NOT NULL OR "product_waitlists"."phone_e164" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_user_id" uuid,
	"action" varchar(80) NOT NULL,
	"entity_type" varchar(50) NOT NULL,
	"entity_id" uuid NOT NULL,
	"before_json" jsonb,
	"after_json" jsonb,
	"ip_address" varchar(64),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notification_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"channel" text NOT NULL,
	"template_key" varchar(80) NOT NULL,
	"recipient" varchar(255) NOT NULL,
	"reference_type" varchar(40),
	"reference_id" uuid,
	"provider_msg_id" varchar(150),
	"status" text DEFAULT 'QUEUED' NOT NULL,
	"error_message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_notification_channel" CHECK ("notification_logs"."channel" IN ('EMAIL', 'WHATSAPP', 'SMS')),
	CONSTRAINT "chk_notification_status" CHECK ("notification_logs"."status" IN ('QUEUED', 'SENT', 'DELIVERED', 'FAILED'))
);
--> statement-breakpoint
CREATE TABLE "storefront_settings" (
	"key" varchar(80) PRIMARY KEY NOT NULL,
	"value_json" jsonb NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "webhook_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" varchar(30) NOT NULL,
	"event_id" varchar(150) NOT NULL,
	"event_type" varchar(80) NOT NULL,
	"payload_json" jsonb,
	"processed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_webhook_provider_event" UNIQUE("provider","event_id")
);
--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_invited_by_users_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "permission_user" ADD CONSTRAINT "permission_user_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "permission_user" ADD CONSTRAINT "permission_user_assigned_by_users_id_fk" FOREIGN KEY ("assigned_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vendor_ledger_entries" ADD CONSTRAINT "vendor_ledger_entries_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vendor_ledger_entries" ADD CONSTRAINT "vendor_ledger_entries_vendor_order_id_vendor_orders_id_fk" FOREIGN KEY ("vendor_order_id") REFERENCES "public"."vendor_orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vendor_ledger_entries" ADD CONSTRAINT "vendor_ledger_entries_payout_batch_id_vendor_payout_batches_id_fk" FOREIGN KEY ("payout_batch_id") REFERENCES "public"."vendor_payout_batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vendor_ledger_entries" ADD CONSTRAINT "vendor_ledger_entries_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vendor_payout_accounts" ADD CONSTRAINT "vendor_payout_accounts_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vendor_payout_accounts" ADD CONSTRAINT "vendor_payout_accounts_verified_by_users_id_fk" FOREIGN KEY ("verified_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vendor_payout_batches" ADD CONSTRAINT "vendor_payout_batches_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vendor_payout_batches" ADD CONSTRAINT "vendor_payout_batches_executed_by_users_id_fk" FOREIGN KEY ("executed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_parent_id_categories_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_batches" ADD CONSTRAINT "product_batches_variant_id_product_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "public"."product_variants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_variants" ADD CONSTRAINT "product_variants_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_variants" ADD CONSTRAINT "product_variants_shipping_profile_id_shipping_profiles_id_fk" FOREIGN KEY ("shipping_profile_id") REFERENCES "public"."shipping_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_batch_id_product_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."product_batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_reservations" ADD CONSTRAINT "inventory_reservations_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_reservations" ADD CONSTRAINT "inventory_reservations_batch_id_product_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."product_batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_events" ADD CONSTRAINT "shipment_events_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_vendor_order_id_vendor_orders_id_fk" FOREIGN KEY ("vendor_order_id") REFERENCES "public"."vendor_orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_export_batch_id_export_dispatch_batches_id_fk" FOREIGN KEY ("export_batch_id") REFERENCES "public"."export_dispatch_batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carts" ADD CONSTRAINT "carts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "claims" ADD CONSTRAINT "claims_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "claims" ADD CONSTRAINT "claims_vendor_order_id_vendor_orders_id_fk" FOREIGN KEY ("vendor_order_id") REFERENCES "public"."vendor_orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "claims" ADD CONSTRAINT "claims_order_item_id_order_items_id_fk" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "claims" ADD CONSTRAINT "claims_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "claims" ADD CONSTRAINT "claims_resolved_by_users_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices_and_credit_notes" ADD CONSTRAINT "invoices_and_credit_notes_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices_and_credit_notes" ADD CONSTRAINT "invoices_and_credit_notes_vendor_order_id_vendor_orders_id_fk" FOREIGN KEY ("vendor_order_id") REFERENCES "public"."vendor_orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices_and_credit_notes" ADD CONSTRAINT "invoices_and_credit_notes_original_invoice_id_invoices_and_credit_notes_id_fk" FOREIGN KEY ("original_invoice_id") REFERENCES "public"."invoices_and_credit_notes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_vendor_order_id_vendor_orders_id_fk" FOREIGN KEY ("vendor_order_id") REFERENCES "public"."vendor_orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_variant_id_product_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "public"."product_variants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_batch_id_product_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."product_batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_bundle_id_bundles_id_fk" FOREIGN KEY ("bundle_id") REFERENCES "public"."bundles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_export_batch_id_export_dispatch_batches_id_fk" FOREIGN KEY ("export_batch_id") REFERENCES "public"."export_dispatch_batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_claim_id_claims_id_fk" FOREIGN KEY ("claim_id") REFERENCES "public"."claims"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_credit_note_id_invoices_and_credit_notes_id_fk" FOREIGN KEY ("credit_note_id") REFERENCES "public"."invoices_and_credit_notes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vendor_orders" ADD CONSTRAINT "vendor_orders_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vendor_orders" ADD CONSTRAINT "vendor_orders_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bundle_items" ADD CONSTRAINT "bundle_items_bundle_id_bundles_id_fk" FOREIGN KEY ("bundle_id") REFERENCES "public"."bundles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bundle_items" ADD CONSTRAINT "bundle_items_component_variant_id_product_variants_id_fk" FOREIGN KEY ("component_variant_id") REFERENCES "public"."product_variants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bundles" ADD CONSTRAINT "bundles_product_variant_id_product_variants_id_fk" FOREIGN KEY ("product_variant_id") REFERENCES "public"."product_variants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promotion_redemptions" ADD CONSTRAINT "promotion_redemptions_promotion_id_promotions_id_fk" FOREIGN KEY ("promotion_id") REFERENCES "public"."promotions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promotion_redemptions" ADD CONSTRAINT "promotion_redemptions_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promotion_redemptions" ADD CONSTRAINT "promotion_redemptions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_addresses" ADD CONSTRAINT "customer_addresses_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_wallet_entries" ADD CONSTRAINT "customer_wallet_entries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_wallet_entries" ADD CONSTRAINT "customer_wallet_entries_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_reviews" ADD CONSTRAINT "product_reviews_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_reviews" ADD CONSTRAINT "product_reviews_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_reviews" ADD CONSTRAINT "product_reviews_order_item_id_order_items_id_fk" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_waitlists" ADD CONSTRAINT "product_waitlists_variant_id_product_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "public"."product_variants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "storefront_settings" ADD CONSTRAINT "storefront_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_invitations_email_open" ON "invitations" USING btree (LOWER("email")) WHERE "invitations"."accepted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "idx_sessions_user_id" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_vendor_ledger_vendor" ON "vendor_ledger_entries" USING btree ("vendor_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_vendor_ledger_settlement" ON "vendor_ledger_entries" USING btree ("vendor_order_id","entry_type") WHERE "vendor_ledger_entries"."vendor_order_id" IS NOT NULL AND "vendor_ledger_entries"."entry_type" IN ('ORDER_CREDIT', 'PLATFORM_COMMISSION', 'TCS_DEDUCTION', 'TDS_DEDUCTION');--> statement-breakpoint
CREATE INDEX "idx_batches_fefo" ON "product_batches" USING btree ("variant_id","expiry_date") WHERE "product_batches"."status" = 'ACTIVE';--> statement-breakpoint
CREATE INDEX "idx_products_search_vector" ON "products" USING gin ("search_vector");--> statement-breakpoint
CREATE INDEX "idx_products_vendor_active" ON "products" USING btree ("vendor_id") WHERE "products"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "idx_inventory_movements_batch" ON "inventory_movements" USING btree ("batch_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_reservations_held_expiry" ON "inventory_reservations" USING btree ("expires_at") WHERE "inventory_reservations"."status" = 'HELD';--> statement-breakpoint
CREATE INDEX "idx_export_batches_open" ON "export_dispatch_batches" USING btree ("corridor","cutoff_at") WHERE "export_dispatch_batches"."status" = 'OPEN';--> statement-breakpoint
CREATE INDEX "idx_shipment_events_shipment" ON "shipment_events" USING btree ("shipment_id","occurred_at");--> statement-breakpoint
CREATE INDEX "idx_shipments_order" ON "shipments" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "idx_shipments_awb" ON "shipments" USING btree ("awb_code") WHERE "shipments"."awb_code" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_order_items_batch_code" ON "order_items" USING btree ("batch_code_snapshot");--> statement-breakpoint
CREATE INDEX "idx_orders_user_id" ON "orders" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_orders_phone" ON "orders" USING btree ("customer_phone_e164");--> statement-breakpoint
CREATE INDEX "idx_refunds_order" ON "refunds" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "idx_vendor_orders_vendor" ON "vendor_orders" USING btree ("vendor_id","fulfillment_status");--> statement-breakpoint
CREATE INDEX "idx_vendor_orders_settlement" ON "vendor_orders" USING btree ("settlement_eligible_at") WHERE "vendor_orders"."fulfillment_status" = 'DELIVERED' AND "vendor_orders"."settled_to_ledger" = FALSE;--> statement-breakpoint
CREATE INDEX "idx_promo_redemptions_lookup" ON "promotion_redemptions" USING btree ("promotion_id","customer_phone_e164");--> statement-breakpoint
CREATE INDEX "idx_customer_addresses_user" ON "customer_addresses" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_wallet_entries_user" ON "customer_wallet_entries" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_reviews_product_published" ON "product_reviews" USING btree ("product_id","created_at") WHERE "product_reviews"."status" = 'PUBLISHED';--> statement-breakpoint
CREATE INDEX "idx_waitlists_pending" ON "product_waitlists" USING btree ("variant_id") WHERE "product_waitlists"."notified_at" IS NULL;--> statement-breakpoint
CREATE INDEX "idx_audit_logs_entity" ON "audit_logs" USING btree ("entity_type","entity_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_audit_logs_actor" ON "audit_logs" USING btree ("actor_user_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_notification_logs_ref" ON "notification_logs" USING btree ("reference_type","reference_id");
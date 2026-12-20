-- =============================================================================
-- Migration 0003 (Custom, Registered in _journal.json):
-- Hardening constraints, FK & trigram indexes, append-only immutability
-- triggers, updated_at triggers, ledger balance views, RLS & PostgREST revoke.
-- =============================================================================

-- 1. Enable default-deny RLS on tables introduced in 0002
ALTER TABLE public.uploads ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.domain_outbox_events ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint

-- 2. Backfill synthetic email flag for any phone-only accounts
UPDATE public.users
SET email_is_synthetic = true
WHERE email LIKE '%@phone.firstrainfarms.internal'
  AND email_is_synthetic = false;
--> statement-breakpoint

-- 3. Financial & Promotion DB CHECK constraints (last line of defense for money)
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS chk_orders_money_invariants;
--> statement-breakpoint
ALTER TABLE public.orders ADD CONSTRAINT chk_orders_money_invariants CHECK (
  subtotal_paise >= 0
  AND discount_paise >= 0
  AND shipping_fee_paise >= 0
  AND wallet_used_paise >= 0
  AND tax_total_paise >= 0
  AND grand_total_paise >= 0
  AND amount_due_paise >= 0
  AND refunded_total_paise >= 0
  AND refunded_total_paise <= grand_total_paise
  AND grand_total_paise = (subtotal_paise - discount_paise + shipping_fee_paise)
  AND amount_due_paise = (grand_total_paise - wallet_used_paise)
);
--> statement-breakpoint

ALTER TABLE public.promotions DROP CONSTRAINT IF EXISTS chk_promotions_invariants;
--> statement-breakpoint
ALTER TABLE public.promotions ADD CONSTRAINT chk_promotions_invariants CHECK (
  ends_at > starts_at
  AND current_uses >= 0
  AND min_cart_paise >= 0
  AND (usage_limit_total IS NULL OR current_uses <= usage_limit_total)
  AND (type <> 'PERCENT_OFF' OR (value > 0 AND value <= 10000))
);
--> statement-breakpoint

-- 4. Case-insensitive unique indexes on users.email & promotions.code
CREATE UNIQUE INDEX IF NOT EXISTS uq_users_email_lower ON public.users (LOWER(email)) WHERE email IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS uq_promotions_code_upper ON public.promotions (UPPER(code)) WHERE code IS NOT NULL;
--> statement-breakpoint

-- 5. B-Tree indexes on FK columns used in joins/cascades + pg_trgm search index
CREATE INDEX IF NOT EXISTS idx_accounts_user_id ON public.accounts (user_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON public.order_items (order_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_order_items_vendor_order_id ON public.order_items (vendor_order_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_vendor_orders_order_id ON public.vendor_orders (order_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_claims_order_id ON public.claims (order_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_claims_vendor_order_id ON public.claims (vendor_order_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_inventory_reservations_order_id ON public.inventory_reservations (order_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_inventory_reservations_batch_id ON public.inventory_reservations (batch_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_product_variants_product_id ON public.product_variants (product_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_product_batches_variant_id ON public.product_batches (variant_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_products_category_id ON public.products (category_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_refunds_claim_id ON public.refunds (claim_id) WHERE claim_id IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_invoices_order_id ON public.invoices_and_credit_notes (order_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_shipments_vendor_order_id ON public.shipments (vendor_order_id) WHERE vendor_order_id IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_shipments_export_batch_id ON public.shipments (export_batch_id) WHERE export_batch_id IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_products_title_trgm ON public.products USING gin (title extensions.gin_trgm_ops);
--> statement-breakpoint

-- 6. Append-only immutability triggers on financial ledgers & audit logs
CREATE OR REPLACE FUNCTION public.prevent_append_only_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_TABLE_NAME = 'customer_wallet_entries' AND TG_OP = 'UPDATE' THEN
    IF OLD.expiry_processed_at IS NULL
       AND NEW.expiry_processed_at IS NOT NULL
       AND OLD.id = NEW.id
       AND OLD.user_id = NEW.user_id
       AND OLD.entry_type = NEW.entry_type
       AND OLD.amount_paise = NEW.amount_paise
       AND OLD.reference_type IS NOT DISTINCT FROM NEW.reference_type
       AND OLD.reference_id IS NOT DISTINCT FROM NEW.reference_id
       AND OLD.expires_at IS NOT DISTINCT FROM NEW.expires_at
    THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'APPEND_ONLY_TABLE_IMMUTABLE: % does not allow %', TG_TABLE_NAME, TG_OP;
END;
$$;
--> statement-breakpoint

DROP TRIGGER IF EXISTS trg_immutable_audit_logs ON public.audit_logs;
--> statement-breakpoint
CREATE TRIGGER trg_immutable_audit_logs
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_append_only_mutation();
--> statement-breakpoint

DROP TRIGGER IF EXISTS trg_immutable_vendor_ledger ON public.vendor_ledger_entries;
--> statement-breakpoint
CREATE TRIGGER trg_immutable_vendor_ledger
  BEFORE UPDATE OR DELETE ON public.vendor_ledger_entries
  FOR EACH ROW EXECUTE FUNCTION public.prevent_append_only_mutation();
--> statement-breakpoint

DROP TRIGGER IF EXISTS trg_immutable_customer_wallet ON public.customer_wallet_entries;
--> statement-breakpoint
CREATE TRIGGER trg_immutable_customer_wallet
  BEFORE UPDATE OR DELETE ON public.customer_wallet_entries
  FOR EACH ROW EXECUTE FUNCTION public.prevent_append_only_mutation();
--> statement-breakpoint

DROP TRIGGER IF EXISTS trg_immutable_inventory_movements ON public.inventory_movements;
--> statement-breakpoint
CREATE TRIGGER trg_immutable_inventory_movements
  BEFORE UPDATE OR DELETE ON public.inventory_movements
  FOR EACH ROW EXECUTE FUNCTION public.prevent_append_only_mutation();
--> statement-breakpoint

-- 7. Automatic updated_at trigger across all public tables with updated_at column
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;
--> statement-breakpoint

DO $$
DECLARE
  rec RECORD;
BEGIN
  FOR rec IN
    SELECT table_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND column_name = 'updated_at'
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_set_updated_at ON public.%I;', rec.table_name);
    EXECUTE format(
      'CREATE TRIGGER trg_set_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      rec.table_name
    );
  END LOOP;
END $$;
--> statement-breakpoint

-- 8. Derived ledger balance views (security_invoker = true)
CREATE OR REPLACE VIEW public.v_vendor_balances
WITH (security_invoker = true) AS
SELECT
  v.id AS vendor_id,
  v.business_name,
  COALESCE(SUM(l.amount_paise), 0)::bigint AS balance_paise,
  COUNT(l.id)::integer AS entry_count
FROM public.vendors v
LEFT JOIN public.vendor_ledger_entries l ON l.vendor_id = v.id
GROUP BY v.id, v.business_name;
--> statement-breakpoint

CREATE OR REPLACE VIEW public.v_customer_wallet_balances
WITH (security_invoker = true) AS
SELECT
  u.id AS user_id,
  COALESCE(SUM(w.amount_paise), 0)::bigint AS balance_paise,
  COUNT(w.id)::integer AS entry_count
FROM public.users u
LEFT JOIN public.customer_wallet_entries w ON w.user_id = u.id
GROUP BY u.id;
--> statement-breakpoint

-- 9. Revoke all public/PostgREST privileges from anon & authenticated roles
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
--> statement-breakpoint
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
--> statement-breakpoint
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon, authenticated;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated;

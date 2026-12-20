-- Enable pg_trgm in extensions schema for Indian food spelling/typo tolerance (ghee/ghi, turmeric/haldi, jaggery/gud)
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;
--> statement-breakpoint
-- Fast non-blocking sequence for customer-facing order numbers (FRF-YYYY-NNNNNN)
CREATE SEQUENCE IF NOT EXISTS seq_order_number START 1;
--> statement-breakpoint
-- Default-deny Row-Level Security on all 43 public tables so Supabase's public anon key
-- cannot read or mutate any table directly via PostgREST. Server-side Drizzle queries
-- authenticate with the database service role over Supavisor.
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public'
      AND tablename <> '__drizzle_migrations'
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
  END LOOP;
END $$;

-- ============================================================================
-- GrowX by Wavorz Services — Additive Migration for Missing Backend Tables
-- Safe & Non-Destructive: DOES NOT drop or alter your existing 5 live tables:
--   ("popup form", families, students, alternate_contacts, disability_support)
-- Run this once in Supabase Dashboard -> SQL Editor -> New Query -> Run.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Human-readable sequences for leads & subscriptions
CREATE SEQUENCE IF NOT EXISTS public.growx_lead_seq START 1;
CREATE SEQUENCE IF NOT EXISTS public.growx_subscription_seq START 1;

CREATE OR REPLACE FUNCTION public.next_growx_code(prefix text, seq_name text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  seq_val bigint;
BEGIN
  EXECUTE format('SELECT nextval(%L)', seq_name) INTO seq_val;
  RETURN prefix || '-' || lpad(seq_val::text, 5, '0');
END;
$$;

-- 2. LEADS (Popup Signup Form tracking + UTM attribution + payment conversion status)
CREATE TABLE IF NOT EXISTS public.leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_code text NOT NULL UNIQUE DEFAULT public.next_growx_code('GRX-LEAD', 'public.growx_lead_seq'),
  idempotency_key text UNIQUE,
  submission_fingerprint text NOT NULL,
  full_name text NOT NULL CHECK (char_length(trim(full_name)) >= 2),
  email text NOT NULL,
  country_code text NOT NULL DEFAULT '+91',
  whatsapp_number text NOT NULL,
  whatsapp_e164 text NOT NULL,
  students_in_family text NOT NULL,
  user_type text NOT NULL CHECK (user_type IN ('parent', 'student')),
  lead_status text NOT NULL DEFAULT 'pending_payment'
    CHECK (lead_status IN ('pending_payment', 'checkout_initiated', 'converted', 'payment_failed', 'cancelled')),
  marketing_consent boolean NOT NULL DEFAULT false,
  marketing_consent_at timestamptz,
  landing_page_source text NOT NULL DEFAULT '/',
  utm_source text NOT NULL DEFAULT '',
  utm_medium text NOT NULL DEFAULT '',
  utm_campaign text NOT NULL DEFAULT '',
  utm_term text NOT NULL DEFAULT '',
  utm_content text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_leads_fingerprint_created ON public.leads (submission_fingerprint, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_leads_email_lower ON public.leads (lower(email));
CREATE INDEX IF NOT EXISTS idx_leads_whatsapp_e164 ON public.leads (whatsapp_e164);
CREATE INDEX IF NOT EXISTS idx_leads_status ON public.leads (lead_status);

-- 3. SUBSCRIPTIONS (Razorpay recurring membership tracking)
CREATE TABLE IF NOT EXISTS public.subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_code text NOT NULL UNIQUE DEFAULT public.next_growx_code('GRX-SUB', 'public.growx_subscription_seq'),
  lead_id uuid REFERENCES public.leads(id) ON DELETE SET NULL,
  razorpay_customer_id text,
  razorpay_subscription_id text NOT NULL UNIQUE,
  razorpay_plan_id text NOT NULL,
  short_url text,
  amount_paise integer NOT NULL DEFAULT 9900 CHECK (amount_paise > 0),
  currency text NOT NULL DEFAULT 'INR',
  status text NOT NULL DEFAULT 'created'
    CHECK (status IN ('created', 'authenticated', 'active', 'pending', 'halted', 'paused', 'cancelled', 'completed', 'expired')),
  paid_count integer NOT NULL DEFAULT 0,
  total_count integer NOT NULL DEFAULT 120,
  current_start timestamptz,
  current_end timestamptz,
  charge_at timestamptz,
  ended_at timestamptz,
  last_event_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_lead ON public.subscriptions (lead_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_status ON public.subscriptions (status);

-- 4. RAZORPAY WEBHOOK EVENTS (Idempotent payment & mandate audit log — never stores secrets)
CREATE TABLE IF NOT EXISTS public.razorpay_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  razorpay_event_id text NOT NULL UNIQUE,
  event_type text NOT NULL,
  event_created_at timestamptz,
  razorpay_subscription_id text,
  razorpay_payment_id text,
  signature_verified boolean NOT NULL DEFAULT false,
  processing_status text NOT NULL DEFAULT 'received'
    CHECK (processing_status IN ('received', 'processed', 'ignored_duplicate', 'ignored_out_of_order', 'failed')),
  payload_sanitized jsonb NOT NULL DEFAULT '{}'::jsonb,
  error_message text,
  processed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rzp_webhook_event_type ON public.razorpay_webhook_events (event_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_rzp_webhook_sub_id ON public.razorpay_webhook_events (razorpay_subscription_id);

-- 5. INTEGRATION OUTBOX (Reliable queue for future WhatsApp / Make.com / Email delivery logs)
CREATE TABLE IF NOT EXISTS public.integration_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key text NOT NULL UNIQUE,
  target_system text NOT NULL,
  scenario_name text NOT NULL,
  event_type text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'sent', 'failed', 'skipped')),
  attempt_count integer NOT NULL DEFAULT 0,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_outbox_status_created ON public.integration_outbox (status, created_at DESC);

-- 6. Optional helpful columns on existing families table (100% additive, safe defaults)
ALTER TABLE public.families
  ADD COLUMN IF NOT EXISTS membership_status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS welcome_email_status text;

-- 7. Security: Lock down all 4 new tables with RLS (server secret/service_role key bypasses RLS; public/anon blocked)
ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.razorpay_webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.integration_outbox ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- GrowX by Wavorz Services — Master Supabase PostgreSQL Schema
-- Migration 0001: Core Tables, Business Sequences, Foreign Keys & Indexes
-- Source of Truth: Supabase PostgreSQL (19 tables covering all 18 suggested
-- entities + dedicated `members` table linking Lead ID -> Member ID -> Family ID)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Human-readable unique business identifier sequences
--    (Stored alongside UUID primary keys and SEPARATE from Razorpay IDs)
-- ----------------------------------------------------------------------------
CREATE SEQUENCE IF NOT EXISTS public.growx_lead_seq START 1;
CREATE SEQUENCE IF NOT EXISTS public.growx_member_seq START 1;
CREATE SEQUENCE IF NOT EXISTS public.growx_family_seq START 1;
CREATE SEQUENCE IF NOT EXISTS public.growx_student_seq START 1;
CREATE SEQUENCE IF NOT EXISTS public.growx_payment_seq START 1;
CREATE SEQUENCE IF NOT EXISTS public.growx_subscription_seq START 1;
CREATE SEQUENCE IF NOT EXISTS public.growx_opportunity_seq START 1;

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

-- ----------------------------------------------------------------------------
-- 2. LEADS (Popup Signup Form submissions)
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- 3. MEMBERS (Created ONLY after verified Razorpay payment/subscription)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_code text NOT NULL UNIQUE DEFAULT public.next_growx_code('GRX-MEM', 'public.growx_member_seq'),
  lead_id uuid UNIQUE REFERENCES public.leads(id) ON DELETE RESTRICT,
  auth_user_id uuid UNIQUE,
  full_name text NOT NULL,
  email text NOT NULL,
  whatsapp_number text NOT NULL,
  whatsapp_e164 text NOT NULL,
  membership_status text NOT NULL DEFAULT 'pending'
    CHECK (membership_status IN ('pending', 'authenticated', 'active', 'paused', 'halted', 'cancelled', 'payment_failed')),
  profile_completed boolean NOT NULL DEFAULT false,
  profile_completed_at timestamptz,
  profile_token_hash text,
  profile_token_expires_at timestamptz,
  welcome_whatsapp_sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_members_status ON public.members (membership_status);
CREATE INDEX IF NOT EXISTS idx_members_email_lower ON public.members (lower(email));
CREATE INDEX IF NOT EXISTS idx_members_whatsapp_e164 ON public.members (whatsapp_e164);

-- ----------------------------------------------------------------------------
-- 4. RAZORPAY CUSTOMERS (External Razorpay IDs kept strictly separate)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.razorpay_customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id uuid REFERENCES public.members(id) ON DELETE SET NULL,
  lead_id uuid REFERENCES public.leads(id) ON DELETE SET NULL,
  razorpay_customer_id text NOT NULL UNIQUE,
  email text,
  contact text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rzp_customers_member ON public.razorpay_customers (member_id);

-- ----------------------------------------------------------------------------
-- 5. SUBSCRIPTIONS (Internal Subscription ID + separate Razorpay Subscription ID)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_code text NOT NULL UNIQUE DEFAULT public.next_growx_code('GRX-SUB', 'public.growx_subscription_seq'),
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE RESTRICT,
  member_id uuid REFERENCES public.members(id) ON DELETE SET NULL,
  razorpay_customer_ref_id uuid REFERENCES public.razorpay_customers(id) ON DELETE SET NULL,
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
CREATE INDEX IF NOT EXISTS idx_subscriptions_member ON public.subscriptions (member_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_status ON public.subscriptions (status);

-- ----------------------------------------------------------------------------
-- 6. MEMBERSHIPS (Authoritative GrowX membership access state)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id uuid NOT NULL UNIQUE REFERENCES public.members(id) ON DELETE CASCADE,
  subscription_id uuid REFERENCES public.subscriptions(id) ON DELETE SET NULL,
  plan_code text NOT NULL DEFAULT 'GROWX_MONTHLY_99',
  amount_paise integer NOT NULL DEFAULT 9900,
  currency text NOT NULL DEFAULT 'INR',
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'authenticated', 'active', 'paused', 'halted', 'cancelled', 'payment_failed')),
  activated_at timestamptz,
  current_period_start timestamptz,
  current_period_end timestamptz,
  paused_at timestamptz,
  cancelled_at timestamptz,
  last_verified_payment_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_memberships_status ON public.memberships (status);

-- ----------------------------------------------------------------------------
-- 7. PAYMENTS (Internal Payment ID + separate Razorpay Payment ID)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_code text NOT NULL UNIQUE DEFAULT public.next_growx_code('GRX-PAY', 'public.growx_payment_seq'),
  lead_id uuid REFERENCES public.leads(id) ON DELETE SET NULL,
  member_id uuid REFERENCES public.members(id) ON DELETE SET NULL,
  subscription_id uuid REFERENCES public.subscriptions(id) ON DELETE SET NULL,
  razorpay_payment_id text NOT NULL UNIQUE,
  razorpay_order_id text,
  razorpay_subscription_id text,
  razorpay_invoice_id text,
  amount_paise integer NOT NULL DEFAULT 9900,
  currency text NOT NULL DEFAULT 'INR',
  method text,
  status text NOT NULL CHECK (status IN ('created', 'authorized', 'captured', 'failed', 'refunded')),
  verified_via text NOT NULL CHECK (verified_via IN ('checkout_callback', 'webhook', 'reconciliation')),
  failure_reason text,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payments_member ON public.payments (member_id);
CREATE INDEX IF NOT EXISTS idx_payments_subscription ON public.payments (subscription_id);
CREATE INDEX IF NOT EXISTS idx_payments_status ON public.payments (status);

-- ----------------------------------------------------------------------------
-- 8. RAZORPAY WEBHOOK EVENTS (Idempotent raw event audit log — never stores secrets)
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- 9. FAMILIES (Detailed Family & Student Profile Form — Family core record)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.families (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_code text NOT NULL UNIQUE DEFAULT public.next_growx_code('GRX-FAM', 'public.growx_family_seq'),
  member_id uuid UNIQUE REFERENCES public.members(id) ON DELETE SET NULL,
  lead_id uuid REFERENCES public.leads(id) ON DELETE SET NULL,
  payment_reference text,
  filled_by text NOT NULL,
  registered_name text NOT NULL,
  registered_whatsapp text NOT NULL,
  registered_email text NOT NULL DEFAULT '',
  total_students_declared text NOT NULL,
  students_submitted_count integer NOT NULL DEFAULT 1 CHECK (students_submitted_count >= 1),
  state_ut text NOT NULL,
  district text NOT NULL,
  city_town_village text NOT NULL,
  pin_code text NOT NULL CHECK (pin_code ~ '^[1-9][0-9]{5}$'),
  primary_contact_person text NOT NULL,
  suitable_contact_time text NOT NULL,
  preferred_language text NOT NULL,
  communication_mediums text[] NOT NULL DEFAULT '{}',
  update_types text[] NOT NULL DEFAULT '{}',
  update_frequency text NOT NULL,
  promotional_consent text NOT NULL DEFAULT 'Nahi',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_families_member ON public.families (member_id);
CREATE INDEX IF NOT EXISTS idx_families_state_district ON public.families (state_ut, district);

-- ----------------------------------------------------------------------------
-- 10. PARENTS & GUARDIANS (Supports Father, Mother & Guardian records per Family)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.parents_guardians (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id uuid NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('father', 'mother', 'guardian', 'primary_account_holder')),
  full_name text NOT NULL,
  relation_label text,
  mobile text,
  whatsapp_available boolean NOT NULL DEFAULT false,
  email text,
  occupation text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_parents_guardians_family ON public.parents_guardians (family_id);

-- ----------------------------------------------------------------------------
-- 11. ALTERNATE CONTACTS (messaging_allowed defaults FALSE — never auto-messaged)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.alternate_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id uuid NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  slot integer NOT NULL CHECK (slot IN (1, 2)),
  full_name text NOT NULL DEFAULT '',
  relation text NOT NULL DEFAULT '',
  mobile text NOT NULL DEFAULT '',
  whatsapp_available text NOT NULL DEFAULT '',
  messaging_allowed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (family_id, slot)
);

CREATE INDEX IF NOT EXISTS idx_alternate_contacts_family ON public.alternate_contacts (family_id);

-- ----------------------------------------------------------------------------
-- 12. STUDENTS (Distinct Student ID per student, linked by Family ID & Member ID)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.students (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_code text NOT NULL UNIQUE DEFAULT public.next_growx_code('GRX-STU', 'public.growx_student_seq'),
  family_id uuid NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  member_id uuid REFERENCES public.members(id) ON DELETE SET NULL,
  student_index integer NOT NULL CHECK (student_index >= 1),
  full_name text NOT NULL,
  relation_to_account_holder text NOT NULL,
  dob date,
  age_group text NOT NULL,
  gender text NOT NULL DEFAULT '',
  current_education text NOT NULL,
  class_11_or_12_stream text NOT NULL DEFAULT '',
  college_course_name text NOT NULL DEFAULT '',
  current_year_or_semester text NOT NULL DEFAULT '',
  institution_name text NOT NULL DEFAULT '',
  board_or_university text NOT NULL DEFAULT '',
  expected_passing_year text NOT NULL DEFAULT '',
  student_mobile text NOT NULL DEFAULT '',
  student_email text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (family_id, student_index)
);

CREATE INDEX IF NOT EXISTS idx_students_family ON public.students (family_id);
CREATE INDEX IF NOT EXISTS idx_students_member ON public.students (member_id);
CREATE INDEX IF NOT EXISTS idx_students_education ON public.students (current_education);

-- ----------------------------------------------------------------------------
-- 13. STUDENT INTERESTS (Per-student opportunities, skills & goals)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.student_interests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL UNIQUE REFERENCES public.students(id) ON DELETE CASCADE,
  info_types text[] NOT NULL DEFAULT '{}',
  skills_to_learn text[] NOT NULL DEFAULT '{}',
  main_goal text NOT NULL,
  current_skill_level text NOT NULL,
  weekly_learning_time text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_student_interests_info_types ON public.student_interests USING GIN (info_types);

-- ----------------------------------------------------------------------------
-- 14. DISABILITY DETAILS (STRICTLY RESTRICTED — NEVER synced to general CRM or Ads)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.disability_details (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id uuid NOT NULL UNIQUE REFERENCES public.families(id) ON DELETE CASCADE,
  has_disability text NOT NULL CHECK (has_disability IN ('Haan', 'Nahi', 'Prefer not to say')),
  affected_members text[] NOT NULL DEFAULT '{}',
  affected_member_name text NOT NULL DEFAULT '',
  disability_types text[] NOT NULL DEFAULT '{}',
  disability_certificate_status text NOT NULL DEFAULT '',
  wants_disability_schemes_info text NOT NULL DEFAULT '',
  special_assistance_note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 15. OPPORTUNITIES (Structured opportunity catalog for matching engine)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.opportunities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_code text NOT NULL UNIQUE DEFAULT public.next_growx_code('GRX-OPP', 'public.growx_opportunity_seq'),
  title text NOT NULL,
  description text NOT NULL,
  category text NOT NULL,
  source_url text NOT NULL,
  application_url text NOT NULL,
  eligibility_criteria text NOT NULL DEFAULT '',
  min_age integer CHECK (min_age IS NULL OR min_age >= 0),
  max_age integer CHECK (max_age IS NULL OR max_age >= 0),
  education_levels text[] NOT NULL DEFAULT '{}',
  classes_courses text[] NOT NULL DEFAULT '{}',
  streams text[] NOT NULL DEFAULT '{}',
  states text[] NOT NULL DEFAULT '{}',
  districts text[] NOT NULL DEFAULT '{}',
  deadline timestamptz,
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'important', 'urgent')),
  published boolean NOT NULL DEFAULT false,
  published_at timestamptz,
  requires_disability_eligibility boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_opportunities_published_priority ON public.opportunities (published, priority, deadline);

-- ----------------------------------------------------------------------------
-- 16. CONSENTS (Granular, auditable communication & privacy consents + opt-out)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid REFERENCES public.leads(id) ON DELETE SET NULL,
  member_id uuid REFERENCES public.members(id) ON DELETE SET NULL,
  family_id uuid REFERENCES public.families(id) ON DELETE SET NULL,
  consent_type text NOT NULL CHECK (
    consent_type IN (
      'whatsapp_service',
      'whatsapp_promotional',
      'marketing_updates',
      'terms_and_privacy',
      'disability_schemes_info'
    )
  ),
  granted boolean NOT NULL,
  source text NOT NULL,
  policy_version text NOT NULL DEFAULT '2026-12-10',
  granted_at timestamptz NOT NULL DEFAULT now(),
  opted_out_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_consents_member_type ON public.consents (member_id, consent_type, granted);
CREATE INDEX IF NOT EXISTS idx_consents_family_type ON public.consents (family_id, consent_type, granted);

-- ----------------------------------------------------------------------------
-- 17. NOTIFICATION QUEUE (Weekly Digest & Urgent Alerts with dedupe constraint)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notification_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id uuid NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  student_id uuid REFERENCES public.students(id) ON DELETE CASCADE,
  opportunity_id uuid REFERENCES public.opportunities(id) ON DELETE CASCADE,
  batch_key text NOT NULL,
  notification_type text NOT NULL CHECK (
    notification_type IN ('welcome_confirmation', 'weekly_digest', 'urgent_alert', 'membership_notice')
  ),
  channel text NOT NULL DEFAULT 'whatsapp' CHECK (channel IN ('whatsapp', 'email', 'sms')),
  recipient_contact text NOT NULL,
  template_name text,
  message_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'processing', 'sent', 'failed', 'skipped_disabled', 'skipped_no_consent')),
  retry_count integer NOT NULL DEFAULT 0,
  last_error text,
  scheduled_for timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (student_id, opportunity_id, batch_key, channel)
);

CREATE INDEX IF NOT EXISTS idx_notification_queue_status ON public.notification_queue (status, scheduled_for);

-- ----------------------------------------------------------------------------
-- 18. NOTIFICATION LOGS (Immutable delivery audit trail)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notification_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  queue_id uuid REFERENCES public.notification_queue(id) ON DELETE SET NULL,
  member_id uuid REFERENCES public.members(id) ON DELETE SET NULL,
  student_id uuid REFERENCES public.students(id) ON DELETE SET NULL,
  opportunity_id uuid REFERENCES public.opportunities(id) ON DELETE SET NULL,
  batch_key text,
  channel text NOT NULL CHECK (channel IN ('whatsapp', 'email', 'sms')),
  provider text NOT NULL,
  template_name text,
  provider_message_id text,
  delivery_status text NOT NULL CHECK (delivery_status IN ('sent', 'delivered', 'read', 'failed', 'disabled', 'blocked_no_consent')),
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notification_logs_member ON public.notification_logs (member_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- 19. INTEGRATION OUTBOX (Reliable Make.com event queue with safe retry)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.integration_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key text NOT NULL UNIQUE,
  target_system text NOT NULL DEFAULT 'make.com',
  scenario_name text NOT NULL,
  event_type text NOT NULL,
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'sent', 'failed', 'dead_letter')),
  retry_count integer NOT NULL DEFAULT 0,
  max_retries integer NOT NULL DEFAULT 5,
  next_retry_at timestamptz NOT NULL DEFAULT now(),
  last_http_status integer,
  last_error text,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_integration_outbox_pending ON public.integration_outbox (status, next_retry_at);

-- ----------------------------------------------------------------------------
-- 20. CRM SYNC LOGS (Tracks Google Sheets upsert results across all 15 CRM tabs)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_sync_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  outbox_id uuid REFERENCES public.integration_outbox(id) ON DELETE SET NULL,
  sheet_tab text NOT NULL,
  record_business_id text NOT NULL,
  operation text NOT NULL CHECK (operation IN ('insert', 'update', 'upsert')),
  sync_status text NOT NULL CHECK (sync_status IN ('success', 'failed', 'retrying')),
  error_message text,
  synced_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_crm_sync_logs_tab_record ON public.crm_sync_logs (sheet_tab, record_business_id);

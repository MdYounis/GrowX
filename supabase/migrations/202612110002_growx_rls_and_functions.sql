-- ============================================================================
-- GrowX by Wavorz Services — Row Level Security (RLS), Triggers & Helpers
-- Migration 0002: Strict Multi-Tenant Data Isolation & Restricted Storage
-- ============================================================================

-- 1. Automatic updated_at trigger
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'leads',
    'members',
    'razorpay_customers',
    'subscriptions',
    'memberships',
    'payments',
    'families',
    'parents_guardians',
    'alternate_contacts',
    'students',
    'student_interests',
    'disability_details',
    'opportunities',
    'notification_queue',
    'integration_outbox'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      tbl,
      tbl
    );
  END LOOP;
END;
$$;

-- 2. Enable and FORCE Row Level Security on EVERY GrowX table
--    Default posture: DENY ALL for anon and authenticated roles unless explicitly permitted.
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'leads',
    'members',
    'razorpay_customers',
    'subscriptions',
    'memberships',
    'payments',
    'razorpay_webhook_events',
    'families',
    'parents_guardians',
    'alternate_contacts',
    'students',
    'student_interests',
    'disability_details',
    'opportunities',
    'consents',
    'notification_queue',
    'notification_logs',
    'integration_outbox',
    'crm_sync_logs'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY;', tbl);
  END LOOP;
END;
$$;

-- 3. Revoke direct public table privileges so all public form writes go strictly
--    through validated server-side Edge Functions / Express backend (service_role).
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;

-- 4. Scoped self-read policies for future authenticated member sessions
--    (A member can ONLY read their own record / family / students — never another family!)
CREATE POLICY members_select_own
  ON public.members
  FOR SELECT
  TO authenticated
  USING (auth_user_id = auth.uid());

CREATE POLICY memberships_select_own
  ON public.memberships
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.members m
      WHERE m.id = memberships.member_id AND m.auth_user_id = auth.uid()
    )
  );

CREATE POLICY families_select_own
  ON public.families
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.members m
      WHERE m.id = families.member_id AND m.auth_user_id = auth.uid()
    )
  );

CREATE POLICY students_select_own
  ON public.students
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.members m
      WHERE m.id = students.member_id AND m.auth_user_id = auth.uid()
    )
  );

CREATE POLICY student_interests_select_own
  ON public.student_interests
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.students s
      JOIN public.members m ON m.id = s.member_id
      WHERE s.id = student_interests.student_id AND m.auth_user_id = auth.uid()
    )
  );

-- Published non-disability opportunities can be read by active authenticated members only
CREATE POLICY opportunities_select_published_for_active_members
  ON public.opportunities
  FOR SELECT
  TO authenticated
  USING (
    published = true
    AND requires_disability_eligibility = false
    AND EXISTS (
      SELECT 1
      FROM public.members m
      JOIN public.memberships ms ON ms.member_id = m.id
      WHERE m.auth_user_id = auth.uid() AND ms.status = 'active'
    )
  );

-- 5. STRICT ISOLATION FOR DISABILITY DETAILS
--    NO anon, NO general authenticated, NO general CRM access.
--    Only service_role (bypasses RLS) or explicitly authorized restricted admin claim.
CREATE POLICY disability_details_restricted_admin_only
  ON public.disability_details
  FOR SELECT
  TO authenticated
  USING (
    coalesce((auth.jwt() -> 'app_metadata' ->> 'growx_role'), '') = 'restricted_welfare_admin'
  );

-- 6. Safe view for general CRM / Make.com operational exports (explicitly EXCLUDES disability_details)
CREATE OR REPLACE VIEW public.crm_family_overview
WITH (security_invoker = true) AS
SELECT
  f.family_code,
  m.member_code,
  l.lead_code,
  f.filled_by,
  f.registered_name,
  f.registered_whatsapp,
  f.registered_email,
  f.total_students_declared,
  f.students_submitted_count,
  f.state_ut,
  f.district,
  f.city_town_village,
  f.pin_code,
  f.primary_contact_person,
  f.suitable_contact_time,
  f.preferred_language,
  f.communication_mediums,
  f.update_types,
  f.update_frequency,
  f.promotional_consent,
  ms.status AS membership_status,
  f.created_at
FROM public.families f
LEFT JOIN public.members m ON m.id = f.member_id
LEFT JOIN public.leads l ON l.id = f.lead_id
LEFT JOIN public.memberships ms ON ms.member_id = m.id;

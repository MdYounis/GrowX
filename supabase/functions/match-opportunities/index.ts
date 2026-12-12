// Supabase Edge Function: match-opportunities
// Admin/Cron-authenticated endpoint (protected by X-GrowX-Admin-Secret).
// Matches published opportunities to eligible individual students with:
//   - Active membership only
//   - Explicit WhatsApp service consent & not opted out
//   - Never messaging alternate contacts
//   - Deduplication per (student_id, opportunity_id, batch_key, channel)
//   - Separate flows: weekly_digest (normal/important) vs urgent_alert (priority='urgent' && published=true)
//   - Email & SMS remain strictly disabled.

import {
  getCorsHeaders,
  jsonResponse,
  queueAndDispatchMakeEvent,
  supabaseRest,
} from '../_shared/growx.ts';

interface MatchRequestBody {
  mode?: 'weekly_digest' | 'urgent_alert';
  batch_key?: string;
  opportunity_code?: string;
}

interface OpportunityRow {
  id: string;
  opportunity_code: string;
  title: string;
  description: string;
  category: string;
  application_url: string;
  min_age: number | null;
  max_age: number | null;
  education_levels: string[];
  classes_courses: string[];
  streams: string[];
  states: string[];
  districts: string[];
  deadline: string | null;
  priority: 'normal' | 'important' | 'urgent';
  published: boolean;
  requires_disability_eligibility: boolean;
}

function matchesListFilter(allowed: string[], candidate: string): boolean {
  if (!Array.isArray(allowed) || allowed.length === 0) return true;
  const norm = candidate.trim().toLowerCase();
  if (!norm) return false;
  return allowed.some((item) => {
    const target = item.trim().toLowerCase();
    return target === 'all' || target === norm || norm.includes(target);
  });
}

function computeAgeFromDob(dob: string | null): number | null {
  if (!dob || !/^\d{4}-\d{2}-\d{2}$/.test(dob)) return null;
  const birth = new Date(`${dob}T00:00:00Z`);
  if (Number.isNaN(birth.getTime())) return null;
  const now = new Date();
  let age = now.getUTCFullYear() - birth.getUTCFullYear();
  const monthDiff = now.getUTCMonth() - birth.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < birth.getUTCDate())) {
    age -= 1;
  }
  return age >= 0 ? age : null;
}

function constantTimeCompare(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

Deno.serve(async (req: Request): Promise<Response> => {
  const cors = getCorsHeaders(req);
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: cors });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, message: 'Method not allowed' }, 405, cors);
  }

  const expectedAdminSecret = Deno.env.get('GROWX_ADMIN_CRON_SECRET')?.trim() || '';
  const providedSecret = req.headers.get('x-growx-admin-secret')?.trim() || '';
  if (!expectedAdminSecret || !constantTimeCompare(expectedAdminSecret, providedSecret)) {
    return jsonResponse({ ok: false, message: 'Unauthorized' }, 401, cors);
  }

  let body: MatchRequestBody = {};
  try {
    body = (await req.json()) as MatchRequestBody;
  } catch {
    body = {};
  }

  const mode = body.mode === 'urgent_alert' ? 'urgent_alert' : 'weekly_digest';
  const batchKey =
    body.batch_key?.trim() ||
    (mode === 'urgent_alert'
      ? `urgent-${body.opportunity_code || new Date().toISOString().slice(0, 10)}`
      : `week-${new Date().toISOString().slice(0, 10)}`);

  // 1. Fetch ONLY published opportunities matching the requested mode
  const oppQuery =
    mode === 'urgent_alert'
      ? body.opportunity_code
        ? `opportunities?published=eq.true&priority=eq.urgent&opportunity_code=eq.${encodeURIComponent(body.opportunity_code)}`
        : 'opportunities?published=eq.true&priority=eq.urgent'
      : 'opportunities?published=eq.true&priority=in.(normal,important)';

  const oppRes = await supabaseRest<OpportunityRow[]>(oppQuery);
  const opportunities = oppRes.ok && oppRes.data ? oppRes.data : [];

  if (opportunities.length === 0) {
    return jsonResponse(
      { ok: true, mode, batch_key: batchKey, queued_count: 0, message: 'No matching published opportunities.' },
      200,
      cors,
    );
  }

  // 2. Fetch active members, families, students, interests, and WhatsApp service consents
  const [membersRes, familiesRes, studentsRes, interestsRes, consentsRes] = await Promise.all([
    supabaseRest<
      Array<{
        id: string;
        member_code: string;
        full_name: string;
        whatsapp_e164: string;
        membership_status: string;
      }>
    >('members?membership_status=eq.active&select=id,member_code,full_name,whatsapp_e164,membership_status'),
    supabaseRest<
      Array<{
        id: string;
        family_code: string;
        member_id: string | null;
        state_ut: string;
        district: string;
        preferred_language: string;
        communication_mediums: string[];
      }>
    >('families?select=id,family_code,member_id,state_ut,district,preferred_language,communication_mediums'),
    supabaseRest<
      Array<{
        id: string;
        student_code: string;
        family_id: string;
        member_id: string | null;
        full_name: string;
        dob: string | null;
        current_education: string;
        class_11_or_12_stream: string;
        college_course_name: string;
      }>
    >('students?select=id,student_code,family_id,member_id,full_name,dob,current_education,class_11_or_12_stream,college_course_name'),
    supabaseRest<Array<{ student_id: string; info_types: string[] }>>(
      'student_interests?select=student_id,info_types',
    ),
    supabaseRest<Array<{ member_id: string | null; granted: boolean; opted_out_at: string | null }>>(
      'consents?consent_type=eq.whatsapp_service&select=member_id,granted,opted_out_at',
    ),
  ]);

  const activeMembers = new Map((membersRes.data || []).map((m) => [m.id, m]));
  const familiesById = new Map((familiesRes.data || []).map((f) => [f.id, f]));
  const interestsByStudent = new Map((interestsRes.data || []).map((i) => [i.student_id, i.info_types || []]));

  const whatsappAllowedMembers = new Set<string>();
  for (const c of consentsRes.data || []) {
    if (c.member_id && c.granted && !c.opted_out_at) {
      whatsappAllowedMembers.add(c.member_id);
    }
  }

  let queuedCount = 0;

  for (const student of studentsRes.data || []) {
    const family = familiesById.get(student.family_id);
    const memberId = student.member_id || family?.member_id || null;
    if (!family || !memberId) continue;

    const member = activeMembers.get(memberId);
    if (!member || member.membership_status !== 'active') continue;
    if (!whatsappAllowedMembers.has(member.id)) continue;
    if (!family.communication_mediums.includes('WhatsApp')) continue;

    const age = computeAgeFromDob(student.dob);
    const studentInfoTypes = interestsByStudent.get(student.id) || [];

    const matchedOpps = opportunities.filter((opp) => {
      if (opp.requires_disability_eligibility) return false; // Handled exclusively by restricted welfare flow
      if (opp.deadline && new Date(opp.deadline).getTime() < Date.now()) return false;
      if (opp.min_age !== null && age !== null && age < opp.min_age) return false;
      if (opp.max_age !== null && age !== null && age > opp.max_age) return false;
      if (!matchesListFilter(opp.education_levels, student.current_education)) return false;
      if (
        !matchesListFilter(
          opp.classes_courses,
          `${student.current_education} ${student.college_course_name}`.trim(),
        )
      ) {
        return false;
      }
      if (!matchesListFilter(opp.streams, student.class_11_or_12_stream)) return false;
      if (!matchesListFilter(opp.states, family.state_ut)) return false;
      if (!matchesListFilter(opp.districts, family.district)) return false;
      if (
        studentInfoTypes.length > 0 &&
        opp.category &&
        !studentInfoTypes.some((t) =>
          t.toLowerCase().includes(opp.category.toLowerCase()) ||
          opp.category.toLowerCase().includes(t.toLowerCase()),
        )
      ) {
        return false;
      }
      return true;
    });

    for (const opp of matchedOpps) {
      // Unique constraint (student_id, opportunity_id, batch_key, channel) prevents duplicates
      const queueInsert = await supabaseRest<Array<{ id: string }>>('notification_queue', {
        method: 'POST',
        prefer: 'resolution=ignore-duplicates,return=representation',
        body: {
          member_id: member.id,
          student_id: student.id,
          opportunity_id: opp.id,
          batch_key: batchKey,
          notification_type: mode,
          channel: 'whatsapp',
          recipient_contact: member.whatsapp_e164,
          template_name:
            mode === 'urgent_alert'
              ? 'growx_urgent_opportunity_alert'
              : 'growx_weekly_opportunity_digest',
          message_payload: {
            member_code: member.member_code,
            family_code: family.family_code,
            student_code: student.student_code,
            student_name: student.full_name,
            preferred_language: family.preferred_language,
            opportunity_code: opp.opportunity_code,
            opportunity_title: opp.title,
            category: opp.category,
            deadline: opp.deadline,
            application_url: opp.application_url,
          },
          status: 'queued',
        },
      });

      if (queueInsert.ok && queueInsert.data && queueInsert.data.length > 0) {
        queuedCount += 1;
        await queueAndDispatchMakeEvent({
          idempotencyKey: `${mode}:${batchKey}:${student.student_code}:${opp.opportunity_code}`,
          scenarioName:
            mode === 'urgent_alert'
              ? 'scenario_6_urgent_opportunity_alert'
              : 'scenario_5_weekly_opportunity_digest',
          eventType: mode === 'urgent_alert' ? 'opportunity.urgent_matched' : 'opportunity.weekly_matched',
          webhookEnvVar:
            mode === 'urgent_alert'
              ? 'MAKE_URGENT_ALERT_WEBHOOK_URL'
              : 'MAKE_WEEKLY_DIGEST_WEBHOOK_URL',
          payload: {
            batch_key: batchKey,
            member_code: member.member_code,
            family_code: family.family_code,
            student_code: student.student_code,
            student_name: student.full_name,
            recipient_whatsapp_e164: member.whatsapp_e164,
            preferred_language: family.preferred_language,
            opportunity_code: opp.opportunity_code,
            opportunity_title: opp.title,
            category: opp.category,
            priority: opp.priority,
            deadline: opp.deadline,
            application_url: opp.application_url,
            channel: 'whatsapp',
            email_enabled: false,
            sms_enabled: false,
          },
        });
      }
    }
  }

  return jsonResponse(
    {
      ok: true,
      mode,
      batch_key: batchKey,
      queued_count: queuedCount,
    },
    200,
    cors,
  );
});

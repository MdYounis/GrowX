/**
 * GrowX Opportunity Matching Engine (Part 9 & Part 13).
 *
 * Pure, deterministic matching logic used by both Express admin/cron routes
 * and Supabase Edge Functions (`match-opportunities`).
 *
 * Guarantees:
 * 1. Matches against individual Student profiles (multiple students per family evaluated independently).
 * 2. Requires active membership AND explicit WhatsApp service consent (not opted out).
 * 3. NEVER targets alternate contacts for automated messaging.
 * 4. Separates Weekly Digest (`normal` / `important`) from Urgent Alerts (`urgent` + `published === true`).
 * 5. Prevents duplicate sends per `(studentId, opportunityId, batchKey)`.
 * 6. Keeps disability-restricted opportunities isolated from general broadcasts.
 * 7. Email & SMS remain strictly DISABLED (`channel: 'whatsapp'` only).
 */

export type OpportunityPriority = 'normal' | 'important' | 'urgent';
export type MatchingMode = 'weekly_digest' | 'urgent_alert';

export interface OpportunityRecord {
  opportunity_id: string;
  title: string;
  description: string;
  category: string;
  source_url: string;
  application_url: string;
  eligibility_criteria: string;
  min_age: number | null;
  max_age: number | null;
  education_levels: string[];
  classes_courses: string[];
  streams: string[];
  states: string[];
  districts: string[];
  deadline: string | null;
  priority: OpportunityPriority;
  published: boolean;
  requires_disability_eligibility?: boolean;
}

export interface StudentMatchProfile {
  student_id: string;
  family_id: string;
  member_id: string;
  student_name: string;
  dob: string | null;
  age_years?: number | null;
  current_education: string;
  class_11_or_12_stream: string;
  college_course_name: string;
  state_ut: string;
  district: string;
  interests: string[];
  preferred_language: string;
  membership_status:
    | 'pending_payment'
    | 'authenticated'
    | 'active'
    | 'paused'
    | 'halted'
    | 'cancelled'
    | 'payment_failed';
  primary_whatsapp_e164: string;
  whatsapp_service_consent: boolean;
  whatsapp_opted_out: boolean;
  /** Explicit flag indicating whether family explicitly opted into restricted disability scheme notifications */
  eligible_for_disability_schemes?: boolean;
  /** Optional alternate contacts stored for safety — MUST NEVER be selected as notification recipients */
  alternate_contact_numbers?: string[];
}

export interface MatchedNotificationItem {
  dedupe_key: string;
  batch_key: string;
  mode: MatchingMode;
  channel: 'whatsapp';
  member_id: string;
  family_id: string;
  student_id: string;
  student_name: string;
  recipient_whatsapp_e164: string;
  preferred_language: string;
  opportunity_id: string;
  opportunity_title: string;
  category: string;
  priority: OpportunityPriority;
  deadline: string | null;
  application_url: string;
  template_name: 'growx_weekly_opportunity_digest' | 'growx_urgent_opportunity_alert';
}

export interface MatchBatchResult {
  mode: MatchingMode;
  batch_key: string;
  schedule_cron: string;
  matched: MatchedNotificationItem[];
  skipped_duplicates: number;
  skipped_inactive_or_no_consent: number;
}

export const DEFAULT_WEEKLY_DIGEST_CRON = '0 10 * * 0'; // Sundays 10:00 AM IST (configurable via env)

export function getWeeklyDigestScheduleFromEnv(): string {
  return process.env.WEEKLY_DIGEST_SCHEDULE_CRON?.trim() || DEFAULT_WEEKLY_DIGEST_CRON;
}

export function calculateAgeYears(dob: string | null | undefined, nowDate = new Date()): number | null {
  if (!dob || !/^\d{4}-\d{2}-\d{2}$/.test(dob.trim())) return null;
  const birth = new Date(`${dob.trim()}T00:00:00Z`);
  if (Number.isNaN(birth.getTime())) return null;
  let age = nowDate.getUTCFullYear() - birth.getUTCFullYear();
  const monthDiff = nowDate.getUTCMonth() - birth.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && nowDate.getUTCDate() < birth.getUTCDate())) {
    age -= 1;
  }
  return age >= 0 ? age : null;
}

function matchesFilterList(allowed: string[], candidate: string): boolean {
  if (!Array.isArray(allowed) || allowed.length === 0) return true;
  const cleanCandidate = candidate.trim().toLowerCase();
  if (!cleanCandidate) return false;
  return allowed.some((entry) => {
    const target = entry.trim().toLowerCase();
    return target === 'all' || target === cleanCandidate || cleanCandidate.includes(target);
  });
}

function matchesInterest(studentInterests: string[], opportunityCategory: string): boolean {
  if (!opportunityCategory.trim()) return true;
  if (!Array.isArray(studentInterests) || studentInterests.length === 0) return true;
  const normCat = opportunityCategory.trim().toLowerCase();
  return studentInterests.some((interest) => {
    const normInt = interest.trim().toLowerCase();
    return normInt === 'all' || normInt.includes(normCat) || normCat.includes(normInt);
  });
}

export function buildNotificationDedupeKey(
  studentId: string,
  opportunityId: string,
  batchKey: string,
): string {
  return `${studentId.trim()}::${opportunityId.trim()}::${batchKey.trim()}`;
}

export function isStudentEligibleForOpportunity(
  student: StudentMatchProfile,
  opportunity: OpportunityRecord,
  mode: MatchingMode,
  nowDate = new Date(),
): boolean {
  // 1. Must be published
  if (!opportunity.published) return false;

  // 2. Mode separation: Urgent Alerts ONLY for priority === 'urgent'; Weekly Digest for normal/important
  if (mode === 'urgent_alert' && opportunity.priority !== 'urgent') return false;
  if (mode === 'weekly_digest' && opportunity.priority === 'urgent') return false;

  // 3. Deadline check
  if (opportunity.deadline) {
    const deadlineMs = new Date(opportunity.deadline).getTime();
    if (!Number.isNaN(deadlineMs) && deadlineMs < nowDate.getTime()) {
      return false;
    }
  }

  // 4. Restricted disability eligibility isolation
  if (opportunity.requires_disability_eligibility && !student.eligible_for_disability_schemes) {
    return false;
  }

  // 5. Age bounds
  const age =
    typeof student.age_years === 'number'
      ? student.age_years
      : calculateAgeYears(student.dob, nowDate);
  if (opportunity.min_age !== null && age !== null && age < opportunity.min_age) {
    return false;
  }
  if (opportunity.max_age !== null && age !== null && age > opportunity.max_age) {
    return false;
  }

  // 6. Education level, class/course, stream, location, and interest matching
  if (!matchesFilterList(opportunity.education_levels, student.current_education)) {
    return false;
  }
  const combinedClassCourse =
    `${student.current_education} ${student.college_course_name}`.trim();
  if (!matchesFilterList(opportunity.classes_courses, combinedClassCourse)) {
    return false;
  }
  if (!matchesFilterList(opportunity.streams, student.class_11_or_12_stream)) {
    return false;
  }
  if (!matchesFilterList(opportunity.states, student.state_ut)) {
    return false;
  }
  if (!matchesFilterList(opportunity.districts, student.district)) {
    return false;
  }
  if (!matchesInterest(student.interests, opportunity.category)) {
    return false;
  }

  return true;
}

export function matchOpportunitiesForBatch(params: {
  mode: MatchingMode;
  batchKey: string;
  students: StudentMatchProfile[];
  opportunities: OpportunityRecord[];
  alreadySentDedupeKeys?: Set<string>;
  scheduleCron?: string;
  nowDate?: Date;
}): MatchBatchResult {
  const {
    mode,
    batchKey,
    students,
    opportunities,
    alreadySentDedupeKeys = new Set<string>(),
    scheduleCron = getWeeklyDigestScheduleFromEnv(),
    nowDate = new Date(),
  } = params;

  const seenInBatch = new Set<string>(alreadySentDedupeKeys);
  const matched: MatchedNotificationItem[] = [];
  let skippedDuplicates = 0;
  let skippedInactiveOrNoConsent = 0;

  for (const student of students) {
    // Active membership + explicit WhatsApp service consent + not opted out + valid primary WhatsApp number
    if (
      student.membership_status !== 'active' ||
      !student.whatsapp_service_consent ||
      student.whatsapp_opted_out ||
      !student.primary_whatsapp_e164?.trim()
    ) {
      skippedInactiveOrNoConsent += 1;
      continue;
    }

    for (const opp of opportunities) {
      if (!isStudentEligibleForOpportunity(student, opp, mode, nowDate)) {
        continue;
      }

      const dedupeKey = buildNotificationDedupeKey(
        student.student_id,
        opp.opportunity_id,
        batchKey,
      );
      if (seenInBatch.has(dedupeKey)) {
        skippedDuplicates += 1;
        continue;
      }

      seenInBatch.add(dedupeKey);
      matched.push({
        dedupe_key: dedupeKey,
        batch_key: batchKey,
        mode,
        channel: 'whatsapp',
        member_id: student.member_id,
        family_id: student.family_id,
        student_id: student.student_id,
        student_name: student.student_name,
        // STRICTLY primary registered WhatsApp number — NEVER alternate contacts
        recipient_whatsapp_e164: student.primary_whatsapp_e164.trim(),
        preferred_language: student.preferred_language || 'Hindi',
        opportunity_id: opp.opportunity_id,
        opportunity_title: opp.title,
        category: opp.category,
        priority: opp.priority,
        deadline: opp.deadline,
        application_url: opp.application_url,
        template_name:
          mode === 'urgent_alert'
            ? 'growx_urgent_opportunity_alert'
            : 'growx_weekly_opportunity_digest',
      });
    }
  }

  return {
    mode,
    batch_key: batchKey,
    schedule_cron: scheduleCron,
    matched,
    skipped_duplicates: skippedDuplicates,
    skipped_inactive_or_no_consent: skippedInactiveOrNoConsent,
  };
}

import fs from 'node:fs';
import path from 'node:path';
import type { NormalizedFamilySheetPayload } from '../src/utils/studentProfileFormValidation';
import {
  dispatchMakeScenarioEvent,
  getMakeScenarioConfigFromEnv,
  stripSensitiveFieldsForCrm,
  type MakeScenarioConfig,
} from './makeAutomationService';
import {
  isSupabaseConfigured,
  supabaseRequest,
  updateFamilyWelcomeEmailStatusInSupabase,
  type SupabaseConfig,
} from './supabaseStore';
import {
  getWelcomeNotificationConfigFromEnv,
  sendProfileCompletionWelcomeEmail,
  type ChannelDeliveryStatus,
  type WelcomeNotificationConfig,
  type WelcomeNotificationDeps,
} from './welcomeNotificationService';

export interface FamilyProfileSubmissionInput extends NormalizedFamilySheetPayload {
  profile_token?: string;
  member_id?: string;
  lead_id?: string;
}

export interface StoredFamilyProfile {
  familyId: string;
  memberId: string | null;
  leadId: string | null;
  studentIds: string[];
  receivedAt: string;
  syncedToSupabase: boolean;
  syncedToMake: boolean;
  syncedToGoogleSheets: boolean;
  payload: NormalizedFamilySheetPayload;
}

export interface SaveFamilyProfileDeps {
  storageFilePath?: string;
  googleSheetsWebAppUrl?: string;
  supabaseConfig?: SupabaseConfig;
  makeConfig?: MakeScenarioConfig;
  welcomeNotificationConfig?: WelcomeNotificationConfig;
  sendMailFn?: WelcomeNotificationDeps['sendMailFn'];
  fetchFn?: typeof fetch;
  verifiedMemberId?: string | null;
  verifiedLeadId?: string | null;
}

const DEFAULT_DATA_DIR = path.join(process.cwd(), 'data');
const DEFAULT_PROFILES_FILE = path.join(DEFAULT_DATA_DIR, 'family-profiles.json');

function ensureStorageDir(filePath: string) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function readStoredProfiles(filePath: string): StoredFamilyProfile[] {
  ensureStorageDir(filePath);
  if (!fs.existsSync(filePath)) return [];
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredFamilyProfile[]) : [];
  } catch {
    return [];
  }
}

function writeStoredProfiles(filePath: string, records: StoredFamilyProfile[]) {
  ensureStorageDir(filePath);
  fs.writeFileSync(filePath, JSON.stringify(records, null, 2), 'utf8');
}

function formatFamilyId(sequenceNumber: number): string {
  return `GRX-FAM-${String(sequenceNumber).padStart(5, '0')}`;
}

function formatStudentId(sequenceNumber: number): string {
  return `GRX-STU-${String(sequenceNumber).padStart(5, '0')}`;
}

export function isValidGoogleAppsScriptUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'script.google.com' ||
        parsed.hostname === 'script.googleusercontent.com')
    );
  } catch {
    return false;
  }
}

/**
 * Builds the privacy-sanitized CRM payload for Make.com Scenario 3 & Google Sheets.
 * Strictly strips `disabilityDetails` and sets `messaging_allowed: false` on all alternate contacts.
 */
export function buildSanitizedFamilyCrmPayload(params: {
  familyId: string;
  memberId: string | null;
  leadId: string | null;
  studentIds: string[];
  payload: NormalizedFamilySheetPayload;
}): Record<string, unknown> {
  const { familyId, memberId, leadId, studentIds, payload } = params;
  const raw = {
    family_code: familyId,
    member_code: memberId || '',
    lead_code: leadId || '',
    payment_reference: payload.paymentId || '',
    submitted_at: payload.submittedAt,
    families: payload.families,
    alternate_contacts: (payload.alternateContacts || []).map((c) => ({
      ...c,
      messaging_allowed: false,
    })),
    students: payload.studentProfiles.map((s, idx) => ({
      student_code: studentIds[idx] || formatStudentId(idx + 1),
      ...s,
    })),
    interests: payload.interests.map((interest, idx) => ({
      student_code: studentIds[idx] || formatStudentId(idx + 1),
      ...interest,
    })),
    communication_preferences: payload.communicationPreferences,
    consent_records: payload.consentRecords,
    disability_details_omitted_for_privacy: true,
  };
  return stripSensitiveFieldsForCrm(raw);
}

export async function saveFamilyProfileSubmission(
  payload: FamilyProfileSubmissionInput,
  deps: SaveFamilyProfileDeps = {},
): Promise<{
  success: boolean;
  familyId: string;
  memberId: string | null;
  studentIds: string[];
  syncedToSupabase: boolean;
  syncedToMake: boolean;
  syncedToGoogleSheets: boolean;
  welcomeEmailStatus: ChannelDeliveryStatus;
}> {
  const storageFilePath = deps.storageFilePath ?? DEFAULT_PROFILES_FILE;
  const fetchImpl = deps.fetchFn ?? fetch;
  const existing = readStoredProfiles(storageFilePath);

  const priorStudentTotal = existing.reduce(
    (sum, item) => sum + (item.studentIds?.length || item.payload?.studentProfiles?.length || 0),
    0,
  );

  let familyId = formatFamilyId(existing.length + 1);
  let studentIds = payload.studentProfiles.map((_, idx) =>
    formatStudentId(priorStudentTotal + idx + 1),
  );
  const memberId =
    deps.verifiedMemberId ??
    (typeof payload.member_id === 'string' && payload.member_id.trim()
      ? payload.member_id.trim()
      : null);
  const leadId =
    deps.verifiedLeadId ??
    (typeof payload.lead_id === 'string' && payload.lead_id.trim()
      ? payload.lead_id.trim()
      : null);

  let syncedToSupabase = false;
  let syncedToMake = false;
  let syncedToGoogleSheets = false;
  let sbFamilyRowId: string | null = null;

  // 1. Primary Source of Truth: Supabase PostgreSQL (when configured)
  if (isSupabaseConfigured(deps.supabaseConfig)) {
    const familyInsert = await supabaseRequest<Array<{ id: string; family_code?: string | null }>>(
      'families',
      {
        method: 'POST',
        prefer: 'return=representation',
        body: {
          family_code: familyId,
          member_id: memberId,
          payment_id: payload.paymentId || null,
          filled_by: payload.families.filledBy,
          registered_name: payload.families.registeredName,
          registered_whatsapp: payload.families.registeredWhatsapp,
          registered_email: payload.families.registeredEmail || null,
          total_students_in_family: payload.families.totalStudentsDeclared,
          state_ut: payload.families.stateUt,
          district: payload.families.district,
          city_town_village: payload.families.cityTownVillage,
          pin_code: payload.families.pinCode,
          preferred_contact_person: payload.families.primaryContactPerson,
          preferred_contact_time: payload.families.suitableContactTime,
          preferred_language: payload.communicationPreferences.preferredLanguage,
          preferred_update_channels: payload.communicationPreferences.communicationMediums,
          preferred_update_types: payload.communicationPreferences.updateTypes,
          update_frequency: payload.communicationPreferences.updateFrequency,
          wants_courses_and_offers:
            payload.communicationPreferences.promotionalConsent === 'Haan',
          consent_accepted: Boolean(payload.consentRecords.confirmSingleConsent),
          consent_accepted_at: payload.submittedAt || new Date().toISOString(),
          membership_status: 'active',
        },
        config: deps.supabaseConfig,
        fetchFn: fetchImpl,
      },
    );

    const sbFamily = familyInsert.ok && familyInsert.data?.[0] ? familyInsert.data[0] : null;
    if (sbFamily) {
      syncedToSupabase = true;
      sbFamilyRowId = sbFamily.id;
      familyId = sbFamily.family_code || familyId;

      // Save alternate contacts with allow_automated_messaging strictly FALSE
      const validAltContacts = payload.alternateContacts.filter((c) => c.mobile.trim().length > 0);
      if (validAltContacts.length > 0) {
        await supabaseRequest('alternate_contacts', {
          method: 'POST',
          body: validAltContacts.map((c) => ({
            family_id: sbFamily.id,
            contact_slot: c.slot === 2 ? 2 : 1,
            contact_name: c.name || null,
            relation: c.relation || null,
            mobile_number: c.mobile,
            has_whatsapp: c.whatsappAvailable === 'Haan',
            allow_automated_messaging: false,
          })),
          config: deps.supabaseConfig,
          fetchFn: fetchImpl,
        });
      }

      // Save individual students (including interests & English fluency) into public.students
      const sbStudentIds: string[] = [];
      for (const s of payload.studentProfiles) {
        const interest = payload.interests.find((i) => i.studentIndex === s.studentIndex);
        const isExamPrep = s.currentEducation === 'Competitive Exam Preparation';
        const parsedPassingYear =
          s.expectedPassingYear && /^\d{4}$/.test(s.expectedPassingYear.trim())
            ? Number(s.expectedPassingYear.trim())
            : null;

        const stuRes = await supabaseRequest<Array<{ id: string; student_code?: string }>>(
          'students',
          {
            method: 'POST',
            prefer: 'return=representation',
            body: {
              family_id: sbFamily.id,
              full_name: s.fullName,
              relation_to_filer: s.relation,
              date_of_birth: s.dob && /^\d{4}-\d{2}-\d{2}$/.test(s.dob) ? s.dob : null,
              gender: s.gender || null,
              age_group: s.ageGroup,
              current_education_status: s.currentEducation,
              stream_11_12: s.class11Or12Stream || null,
              course_trade_degree_name: isExamPrep ? null : s.collegeCourseName || null,
              current_year_semester: s.currentYearOrSemester || null,
              institution_name: s.institutionName || null,
              board_or_university: s.boardOrUniversity || null,
              competitive_exam_target: isExamPrep ? s.collegeCourseName || null : null,
              expected_passing_year: parsedPassingYear,
              student_mobile: s.studentMobile || null,
              student_email: s.studentEmail || null,
              interested_info_types: interest?.infoTypes || [],
              desired_skills: interest?.skillsToLearn || [],
              english_fluency_level: s.speaksEnglishFluently || '',
              wants_to_learn_english: s.wantsToLearnEnglish || null,
              main_goal: interest?.mainGoal || '',
              current_skill_level: interest?.currentSkillLevel || '',
              weekly_learning_time: interest?.weeklyLearningTime || '',
            },
            config: deps.supabaseConfig,
            fetchFn: fetchImpl,
          },
        );
        const sbStudent = stuRes.ok && stuRes.data?.[0] ? stuRes.data[0] : null;
        if (sbStudent) {
          sbStudentIds.push(sbStudent.student_code || sbStudent.id);
        }
      }
      if (sbStudentIds.length === payload.studentProfiles.length) {
        studentIds = sbStudentIds;
      }

      // Store disability_support STRICTLY in isolated Supabase table (NEVER sent to CRM/Make/Ads)
      if (payload.disabilityDetails?.hasDisability) {
        await supabaseRequest('disability_support', {
          method: 'POST',
          body: {
            family_id: sbFamily.id,
            has_disability_in_family: payload.disabilityDetails.hasDisability,
            affected_family_members: payload.disabilityDetails.affectedMembers || [],
            affected_member_name: payload.disabilityDetails.affectedMemberName || null,
            disability_types: payload.disabilityDetails.disabilityTypes || [],
            has_certificate_or_udid:
              payload.disabilityDetails.disabilityCertificateStatus || null,
            wants_disability_scheme_updates:
              payload.disabilityDetails.wantsDisabilitySchemesInfo === 'Haan'
                ? true
                : payload.disabilityDetails.wantsDisabilitySchemesInfo === 'Nahi'
                  ? false
                  : null,
            special_assistance_notes: payload.disabilityDetails.specialAssistanceNote || null,
          },
          config: deps.supabaseConfig,
          fetchFn: fetchImpl,
        });
      }
    }
  }

  // 2. Dispatch SANITIZED payload to Make.com Scenario 3 (NO disabilityDetails!)
  const crmPayload = buildSanitizedFamilyCrmPayload({
    familyId,
    memberId,
    leadId,
    studentIds,
    payload,
  });

  const makeConfig = deps.makeConfig ?? getMakeScenarioConfigFromEnv();
  if (makeConfig.profileWebhookUrl || makeConfig.defaultWebhookUrl) {
    const makeRes = await dispatchMakeScenarioEvent({
      scenario: 'scenario_3_profile_sync',
      eventType: 'profile.submitted',
      idempotencyKey: `profile-submitted:${familyId}`,
      payload: crmPayload,
      config: makeConfig,
      supabaseConfig: deps.supabaseConfig,
      fetchFn: fetchImpl,
    });
    syncedToMake = makeRes.status === 'sent';
  }

  // 3. Optional direct Google Sheets Apps Script fallback (also strictly sanitized — NO disabilityDetails)
  const webAppUrl = (
    deps.googleSheetsWebAppUrl ??
    process.env.GOOGLE_SHEETS_WEBAPP_URL ??
    ''
  ).trim();
  if (webAppUrl && isValidGoogleAppsScriptUrl(webAppUrl)) {
    try {
      const response = await fetchImpl(webAppUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(crmPayload),
        redirect: 'follow',
        signal: AbortSignal.timeout(8000),
      });
      if (response.ok) {
        const json = (await response.json()) as {
          success?: boolean;
          familyId?: string;
        };
        if (json.success) {
          syncedToGoogleSheets = true;
        }
      }
    } catch {
      syncedToGoogleSheets = false;
    }
  }

  existing.push({
    familyId,
    memberId,
    leadId,
    studentIds,
    receivedAt: new Date().toISOString(),
    syncedToSupabase,
    syncedToMake,
    syncedToGoogleSheets: syncedToGoogleSheets || syncedToMake,
    payload,
  });
  writeStoredProfiles(storageFilePath, existing);

  // 4. Automatically send Welcome Email upon Detailed Profile completion (when SMTP is enabled)
  const recipientEmail =
    payload.families.registeredEmail?.trim() ||
    payload.studentProfiles.find((s) => s.studentEmail?.trim())?.studentEmail?.trim() ||
    '';
  const emailConfig =
    deps.welcomeNotificationConfig ?? getWelcomeNotificationConfigFromEnv();
  const welcomeEmailStatus = await sendProfileCompletionWelcomeEmail(
    {
      full_name: payload.families.registeredName,
      email: recipientEmail,
      member_id: memberId,
      family_id: familyId,
      student_names: payload.studentProfiles.map((s) => s.fullName).filter(Boolean),
      student_count: payload.studentProfiles.length,
      preferred_language: payload.communicationPreferences.preferredLanguage,
    },
    emailConfig,
    { sendMailFn: deps.sendMailFn },
  );

  if (
    sbFamilyRowId &&
    (welcomeEmailStatus === 'sent' || welcomeEmailStatus === 'failed') &&
    isSupabaseConfigured(deps.supabaseConfig)
  ) {
    void updateFamilyWelcomeEmailStatusInSupabase(sbFamilyRowId, welcomeEmailStatus, {
      config: deps.supabaseConfig,
      fetchFn: fetchImpl,
    });
  }

  return {
    success: true,
    familyId,
    memberId,
    studentIds,
    syncedToSupabase,
    syncedToMake,
    syncedToGoogleSheets: syncedToGoogleSheets || syncedToMake,
    welcomeEmailStatus,
  };
}

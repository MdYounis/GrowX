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
  type SupabaseConfig,
} from './supabaseStore';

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

  // 1. Primary Source of Truth: Supabase PostgreSQL (when configured)
  if (isSupabaseConfigured(deps.supabaseConfig)) {
    const familyInsert = await supabaseRequest<Array<{ id: string; family_code: string }>>(
      'families',
      {
        method: 'POST',
        prefer: 'return=representation',
        body: {
          payment_reference: payload.paymentId || null,
          filled_by: payload.families.filledBy,
          registered_name: payload.families.registeredName,
          registered_whatsapp: payload.families.registeredWhatsapp,
          registered_email: payload.families.registeredEmail || '',
          total_students_declared: payload.families.totalStudentsDeclared,
          students_submitted_count: payload.studentProfiles.length,
          state_ut: payload.families.stateUt,
          district: payload.families.district,
          city_town_village: payload.families.cityTownVillage,
          pin_code: payload.families.pinCode,
          primary_contact_person: payload.families.primaryContactPerson,
          suitable_contact_time: payload.families.suitableContactTime,
          preferred_language: payload.communicationPreferences.preferredLanguage,
          communication_mediums: payload.communicationPreferences.communicationMediums,
          update_types: payload.communicationPreferences.updateTypes,
          update_frequency: payload.communicationPreferences.updateFrequency,
          promotional_consent: payload.communicationPreferences.promotionalConsent || 'Nahi',
        },
        config: deps.supabaseConfig,
        fetchFn: fetchImpl,
      },
    );

    const sbFamily = familyInsert.ok && familyInsert.data?.[0] ? familyInsert.data[0] : null;
    if (sbFamily) {
      syncedToSupabase = true;
      familyId = sbFamily.family_code || familyId;

      // Save primary parent/guardian record
      await supabaseRequest('parents_guardians', {
        method: 'POST',
        body: {
          family_id: sbFamily.id,
          role: 'primary_account_holder',
          full_name: payload.families.registeredName,
          relation_label: payload.families.filledBy,
          mobile: payload.families.registeredWhatsapp,
          whatsapp_available: true,
          email: payload.families.registeredEmail || null,
        },
        config: deps.supabaseConfig,
        fetchFn: fetchImpl,
      });

      // Save alternate contacts with messaging_allowed strictly FALSE
      if (payload.alternateContacts.length > 0) {
        await supabaseRequest('alternate_contacts', {
          method: 'POST',
          body: payload.alternateContacts.map((c) => ({
            family_id: sbFamily.id,
            slot: c.slot === 2 ? 2 : 1,
            full_name: c.name,
            relation: c.relation,
            mobile: c.mobile,
            whatsapp_available: c.whatsappAvailable,
            messaging_allowed: false,
          })),
          config: deps.supabaseConfig,
          fetchFn: fetchImpl,
        });
      }

      // Save individual students (each receives a distinct Student ID GRX-STU-XXXXX) + interests
      const sbStudentIds: string[] = [];
      for (const s of payload.studentProfiles) {
        const stuRes = await supabaseRequest<Array<{ id: string; student_code: string }>>(
          'students',
          {
            method: 'POST',
            prefer: 'return=representation',
            body: {
              family_id: sbFamily.id,
              student_index: s.studentIndex,
              full_name: s.fullName,
              relation_to_account_holder: s.relation,
              dob: s.dob && /^\d{4}-\d{2}-\d{2}$/.test(s.dob) ? s.dob : null,
              age_group: s.ageGroup,
              gender: s.gender || '',
              current_education: s.currentEducation,
              class_11_or_12_stream: s.class11Or12Stream || '',
              college_course_name: s.collegeCourseName || '',
              current_year_or_semester: s.currentYearOrSemester || '',
              institution_name: s.institutionName || '',
              board_or_university: s.boardOrUniversity || '',
              expected_passing_year: s.expectedPassingYear || '',
              student_mobile: s.studentMobile || '',
              student_email: s.studentEmail || '',
            },
            config: deps.supabaseConfig,
            fetchFn: fetchImpl,
          },
        );
        const sbStudent = stuRes.ok && stuRes.data?.[0] ? stuRes.data[0] : null;
        if (sbStudent) {
          sbStudentIds.push(sbStudent.student_code);
          const interest = payload.interests.find((i) => i.studentIndex === s.studentIndex);
          if (interest) {
            await supabaseRequest('student_interests', {
              method: 'POST',
              body: {
                student_id: sbStudent.id,
                info_types: interest.infoTypes,
                skills_to_learn: interest.skillsToLearn,
                main_goal: interest.mainGoal,
                current_skill_level: interest.currentSkillLevel,
                weekly_learning_time: interest.weeklyLearningTime,
              },
              config: deps.supabaseConfig,
              fetchFn: fetchImpl,
            });
          }
        }
      }
      if (sbStudentIds.length === payload.studentProfiles.length) {
        studentIds = sbStudentIds;
      }

      // Store disability_details STRICTLY in isolated Supabase table (NEVER sent to CRM/Make/Ads)
      if (payload.disabilityDetails?.hasDisability) {
        await supabaseRequest('disability_details', {
          method: 'POST',
          body: {
            family_id: sbFamily.id,
            has_disability: payload.disabilityDetails.hasDisability,
            affected_members: payload.disabilityDetails.affectedMembers,
            affected_member_name: payload.disabilityDetails.affectedMemberName,
            disability_types: payload.disabilityDetails.disabilityTypes,
            disability_certificate_status:
              payload.disabilityDetails.disabilityCertificateStatus,
            wants_disability_schemes_info:
              payload.disabilityDetails.wantsDisabilitySchemesInfo,
            special_assistance_note: payload.disabilityDetails.specialAssistanceNote,
          },
          config: deps.supabaseConfig,
          fetchFn: fetchImpl,
        });
      }

      // Record explicit consents
      await supabaseRequest('consents', {
        method: 'POST',
        body: [
          {
            family_id: sbFamily.id,
            consent_type: 'terms_and_privacy',
            granted: Boolean(payload.consentRecords.confirmSingleConsent),
            source: 'detailed_profile_form',
          },
          {
            family_id: sbFamily.id,
            consent_type: 'whatsapp_service',
            granted: payload.communicationPreferences.communicationMediums.includes('WhatsApp'),
            source: 'detailed_profile_form',
          },
          {
            family_id: sbFamily.id,
            consent_type: 'whatsapp_promotional',
            granted: payload.communicationPreferences.promotionalConsent === 'Haan',
            source: 'detailed_profile_form',
          },
        ],
        config: deps.supabaseConfig,
        fetchFn: fetchImpl,
      });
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

  return {
    success: true,
    familyId,
    memberId,
    studentIds,
    syncedToSupabase,
    syncedToMake,
    syncedToGoogleSheets: syncedToGoogleSheets || syncedToMake,
  };
}

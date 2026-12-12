// Supabase Edge Function: submit-family-profile
// Validates and stores the existing GrowX detailed Family & Student Profile Form in Supabase:
// - Verifies short-lived profile completion token (when provided) or links by member_code / payment reference
// - Stores families, parents_guardians, alternate_contacts (messaging_allowed = false),
//   individual students with distinct Student IDs (GRX-STU-XXXXX), student_interests, consents,
//   and strictly isolated disability_details
// - Dispatches sanitized CRM payload to Make.com Scenario 3 (EXCLUDING disability_details!)

import {
  getCorsHeaders,
  hmacSha256Hex,
  jsonResponse,
  queueAndDispatchMakeEvent,
  supabaseRest,
} from '../_shared/growx.ts';

interface ProfileSubmissionBody {
  profile_token?: string;
  member_code?: string;
  lead_code?: string;
  paymentId?: string;
  families?: {
    filledBy: string;
    registeredName: string;
    registeredWhatsapp: string;
    registeredEmail: string;
    totalStudentsDeclared: string;
    studentsSubmittedCount: number;
    stateUt: string;
    district: string;
    cityTownVillage: string;
    pinCode: string;
    primaryContactPerson: string;
    suitableContactTime: string;
  };
  parentsGuardians?: Array<{
    role: 'father' | 'mother' | 'guardian' | 'primary_account_holder';
    fullName: string;
    relationLabel?: string;
    mobile?: string;
    whatsappAvailable?: boolean;
    email?: string;
    occupation?: string;
  }>;
  alternateContacts?: Array<{
    slot: number;
    name: string;
    relation: string;
    mobile: string;
    whatsappAvailable: string;
  }>;
  studentProfiles?: Array<{
    studentIndex: number;
    fullName: string;
    relation: string;
    dob: string;
    ageGroup: string;
    gender: string;
    currentEducation: string;
    class11Or12Stream: string;
    collegeCourseName: string;
    currentYearOrSemester: string;
    institutionName: string;
    boardOrUniversity: string;
    expectedPassingYear: string;
    studentMobile: string;
    studentEmail: string;
    speaksEnglishFluently?: string;
    wantsToLearnEnglish?: string;
  }>;
  interests?: Array<{
    studentIndex: number;
    studentName: string;
    infoTypes: string[];
    skillsToLearn: string[];
    mainGoal: string;
    currentSkillLevel: string;
    weeklyLearningTime: string;
  }>;
  disabilityDetails?: {
    hasDisability: string;
    affectedMembers: string[];
    affectedMemberName: string;
    disabilityTypes: string[];
    disabilityCertificateStatus: string;
    wantsDisabilitySchemesInfo: string;
    specialAssistanceNote: string;
  };
  communicationPreferences?: {
    preferredLanguage: string;
    communicationMediums: string[];
    updateTypes: string[];
    updateFrequency: string;
    promotionalConsent: string;
  };
  consentRecords?: {
    confirmSingleConsent: boolean;
    privacyPolicyUrl?: string;
    termsUrl?: string;
  };
}

Deno.serve(async (req: Request): Promise<Response> => {
  const cors = getCorsHeaders(req);
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: cors });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ success: false, message: 'Method not allowed' }, 405, cors);
  }

  let body: ProfileSubmissionBody;
  try {
    body = (await req.json()) as ProfileSubmissionBody;
  } catch {
    return jsonResponse({ success: false, message: 'Invalid JSON body.' }, 400, cors);
  }

  if (
    !body.families ||
    !Array.isArray(body.studentProfiles) ||
    body.studentProfiles.length === 0 ||
    !body.consentRecords?.confirmSingleConsent
  ) {
    return jsonResponse(
      {
        success: false,
        message: 'Form data incomplete ya invalid hai. Kripya sabhi zaroori fields check karein.',
      },
      400,
      cors,
    );
  }

  if (!/^[1-9][0-9]{5}$/.test(String(body.families.pinCode || '').trim())) {
    return jsonResponse(
      { success: false, message: 'Valid 6-digit PIN code is required.' },
      400,
      cors,
    );
  }

  // 1. Resolve Member ID & Lead ID securely via profile_token (preferred) or member_code
  let memberId: string | null = null;
  let memberCode: string | null = null;
  let leadId: string | null = null;

  const tokenSecret =
    Deno.env.get('THANK_YOU_TOKEN_SECRET')?.trim() ||
    Deno.env.get('RAZORPAY_WEBHOOK_SECRET')?.trim() ||
    Deno.env.get('RAZORPAY_KEY_SECRET')?.trim() ||
    '';

  if (body.profile_token && tokenSecret) {
    const tokenHash = await hmacSha256Hex(tokenSecret, body.profile_token.trim());
    const memberRes = await supabaseRest<
      Array<{
        id: string;
        member_code: string;
        lead_id: string | null;
        profile_token_expires_at: string | null;
      }>
    >(
      `members?profile_token_hash=eq.${encodeURIComponent(tokenHash)}&select=id,member_code,lead_id,profile_token_expires_at&limit=1`,
    );
    const matched = memberRes.ok && memberRes.data?.[0] ? memberRes.data[0] : null;
    if (!matched) {
      return jsonResponse(
        { success: false, message: 'Invalid or already used profile completion link.' },
        403,
        cors,
      );
    }
    if (
      matched.profile_token_expires_at &&
      Date.now() > new Date(matched.profile_token_expires_at).getTime()
    ) {
      return jsonResponse(
        { success: false, message: 'Profile completion link has expired.' },
        403,
        cors,
      );
    }
    memberId = matched.id;
    memberCode = matched.member_code;
    leadId = matched.lead_id;
  } else if (body.member_code) {
    const memberRes = await supabaseRest<
      Array<{ id: string; member_code: string; lead_id: string | null }>
    >(
      `members?member_code=eq.${encodeURIComponent(body.member_code.trim())}&select=id,member_code,lead_id&limit=1`,
    );
    const matched = memberRes.ok && memberRes.data?.[0] ? memberRes.data[0] : null;
    if (matched) {
      memberId = matched.id;
      memberCode = matched.member_code;
      leadId = matched.lead_id;
    }
  }

  const comm = body.communicationPreferences || {
    preferredLanguage: 'Hindi',
    communicationMediums: ['WhatsApp'],
    updateTypes: [],
    updateFrequency: 'Weekly Digest',
    promotionalConsent: 'Nahi',
  };

  // 2. Insert Family record (auto-generates unique family_code GRX-FAM-XXXXX)
  const familyInsert = await supabaseRest<Array<{ id: string; family_code: string }>>(
    'families',
    {
      method: 'POST',
      prefer: 'return=representation',
      body: {
        member_id: memberId,
        lead_id: leadId,
        payment_reference: (body.paymentId || '').trim() || null,
        filled_by: body.families.filledBy,
        registered_name: body.families.registeredName.trim(),
        registered_whatsapp: body.families.registeredWhatsapp.trim(),
        registered_email: (body.families.registeredEmail || '').trim(),
        total_students_declared: body.families.totalStudentsDeclared,
        students_submitted_count: body.studentProfiles.length,
        state_ut: body.families.stateUt,
        district: body.families.district.trim(),
        city_town_village: body.families.cityTownVillage.trim(),
        pin_code: body.families.pinCode.trim(),
        primary_contact_person: body.families.primaryContactPerson,
        suitable_contact_time: body.families.suitableContactTime,
        preferred_language: comm.preferredLanguage,
        communication_mediums: comm.communicationMediums,
        update_types: comm.updateTypes,
        update_frequency: comm.updateFrequency,
        promotional_consent: comm.promotionalConsent || 'Nahi',
      },
    },
  );

  const familyRow = familyInsert.ok && familyInsert.data?.[0] ? familyInsert.data[0] : null;
  if (!familyRow) {
    return jsonResponse(
      { success: false, message: 'Could not save family profile to database.' },
      500,
      cors,
    );
  }

  // 3. Save Parents / Guardians (supports primary account holder + optional Father/Mother/Guardian)
  const parentRows =
    body.parentsGuardians && body.parentsGuardians.length > 0
      ? body.parentsGuardians.map((p) => ({
          family_id: familyRow.id,
          role: p.role,
          full_name: p.fullName,
          relation_label: p.relationLabel || null,
          mobile: p.mobile || null,
          whatsapp_available: Boolean(p.whatsappAvailable),
          email: p.email || null,
          occupation: p.occupation || null,
        }))
      : [
          {
            family_id: familyRow.id,
            role: 'primary_account_holder',
            full_name: body.families.registeredName.trim(),
            relation_label: body.families.filledBy,
            mobile: body.families.registeredWhatsapp.trim(),
            whatsapp_available: true,
            email: (body.families.registeredEmail || '').trim() || null,
          },
        ];

  await supabaseRest('parents_guardians', { method: 'POST', body: parentRows });

  // 4. Save Alternate Contacts with messaging_allowed STRICTLY false
  if (Array.isArray(body.alternateContacts) && body.alternateContacts.length > 0) {
    await supabaseRest('alternate_contacts', {
      method: 'POST',
      body: body.alternateContacts.map((c) => ({
        family_id: familyRow.id,
        slot: c.slot === 2 ? 2 : 1,
        full_name: c.name || '',
        relation: c.relation || '',
        mobile: c.mobile || '',
        whatsapp_available: c.whatsappAvailable || '',
        messaging_allowed: false,
      })),
    });
  }

  // 5. Save Individual Students (auto-generates distinct GRX-STU-XXXXX per student) + Student Interests
  const savedStudents: Array<{
    student_code: string;
    student_index: number;
    full_name: string;
    current_education: string;
    age_group: string;
    speaks_english_fluently: string;
    wants_to_learn_english: string;
  }> = [];

  for (const s of body.studentProfiles) {
    const stuRes = await supabaseRest<Array<{ id: string; student_code: string }>>(
      'students',
      {
        method: 'POST',
        prefer: 'return=representation',
        body: {
          family_id: familyRow.id,
          member_id: memberId,
          student_index: s.studentIndex,
          full_name: s.fullName.trim(),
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
          speaks_english_fluently: s.speaksEnglishFluently || '',
          wants_to_learn_english: s.wantsToLearnEnglish || '',
        },
      },
    );
    const stuRow = stuRes.ok && stuRes.data?.[0] ? stuRes.data[0] : null;
    if (stuRow) {
      savedStudents.push({
        student_code: stuRow.student_code,
        student_index: s.studentIndex,
        full_name: s.fullName.trim(),
        current_education: s.currentEducation,
        age_group: s.ageGroup,
        speaks_english_fluently: s.speaksEnglishFluently || '',
        wants_to_learn_english: s.wantsToLearnEnglish || '',
      });

      const matchingInterest = (body.interests || []).find(
        (i) => i.studentIndex === s.studentIndex,
      );
      if (matchingInterest) {
        await supabaseRest('student_interests', {
          method: 'POST',
          body: {
            student_id: stuRow.id,
            info_types: matchingInterest.infoTypes || [],
            skills_to_learn: matchingInterest.skillsToLearn || [],
            main_goal: matchingInterest.mainGoal || '',
            current_skill_level: matchingInterest.currentSkillLevel || '',
            weekly_learning_time: matchingInterest.weeklyLearningTime || '',
          },
        });
      }
    }
  }

  // 6. Store Disability Details STRICTLY in restricted `disability_details` table ONLY
  //    NEVER copy this object to Make.com CRM syncs, Google Sheets, or Ads!
  if (body.disabilityDetails?.hasDisability) {
    const normalizedDisability =
      body.disabilityDetails.hasDisability === 'Haan' ||
      body.disabilityDetails.hasDisability === 'Nahi' ||
      body.disabilityDetails.hasDisability === 'Prefer not to say'
        ? body.disabilityDetails.hasDisability
        : 'Prefer not to say';

    await supabaseRest('disability_details', {
      method: 'POST',
      body: {
        family_id: familyRow.id,
        has_disability: normalizedDisability,
        affected_members: body.disabilityDetails.affectedMembers || [],
        affected_member_name: body.disabilityDetails.affectedMemberName || '',
        disability_types: body.disabilityDetails.disabilityTypes || [],
        disability_certificate_status:
          body.disabilityDetails.disabilityCertificateStatus || '',
        wants_disability_schemes_info:
          body.disabilityDetails.wantsDisabilitySchemesInfo || '',
        special_assistance_note: body.disabilityDetails.specialAssistanceNote || '',
      },
    });
  }

  // 7. Record explicit consents & invalidate one-time profile token
  const consentsToInsert = [
    {
      lead_id: leadId,
      member_id: memberId,
      family_id: familyRow.id,
      consent_type: 'terms_and_privacy',
      granted: true,
      source: 'detailed_profile_form',
    },
    {
      lead_id: leadId,
      member_id: memberId,
      family_id: familyRow.id,
      consent_type: 'whatsapp_service',
      granted: comm.communicationMediums.includes('WhatsApp'),
      source: 'detailed_profile_form',
    },
    {
      lead_id: leadId,
      member_id: memberId,
      family_id: familyRow.id,
      consent_type: 'whatsapp_promotional',
      granted: comm.promotionalConsent === 'Haan',
      source: 'detailed_profile_form',
    },
  ];
  await supabaseRest('consents', { method: 'POST', body: consentsToInsert });

  if (memberId) {
    await supabaseRest(`members?id=eq.${encodeURIComponent(memberId)}`, {
      method: 'PATCH',
      body: {
        profile_completed: true,
        profile_completed_at: new Date().toISOString(),
        profile_token_hash: null,
        profile_token_expires_at: null,
      },
    });
  }

  // 8. Dispatch SANITIZED payload to Make.com Scenario 3 (NO disability_details!)
  const makeResult = await queueAndDispatchMakeEvent({
    idempotencyKey: `profile-submitted:${familyRow.family_code}`,
    scenarioName: 'scenario_3_profile_sync',
    eventType: 'profile.submitted',
    webhookEnvVar: 'MAKE_PROFILE_WEBHOOK_URL',
    payload: {
      family_code: familyRow.family_code,
      member_code: memberCode || '',
      payment_reference: (body.paymentId || '').trim(),
      registered_name: body.families.registeredName.trim(),
      registered_whatsapp: body.families.registeredWhatsapp.trim(),
      registered_email: (body.families.registeredEmail || '').trim(),
      state_ut: body.families.stateUt,
      district: body.families.district.trim(),
      city_town_village: body.families.cityTownVillage.trim(),
      pin_code: body.families.pinCode.trim(),
      preferred_language: comm.preferredLanguage,
      communication_mediums: comm.communicationMediums,
      update_frequency: comm.updateFrequency,
      promotional_consent: comm.promotionalConsent,
      alternate_contacts: (body.alternateContacts || []).map((c) => ({
        slot: c.slot,
        name: c.name,
        relation: c.relation,
        mobile: c.mobile,
        whatsapp_available: c.whatsappAvailable,
        messaging_allowed: false,
      })),
      students: savedStudents,
      // Explicitly omit disability_details from general CRM sync
      disability_details_omitted_for_privacy: true,
    },
  });

  return jsonResponse(
    {
      success: true,
      familyId: familyRow.family_code,
      memberCode,
      studentIds: savedStudents.map((s) => s.student_code),
      syncedToGoogleSheets: makeResult.makeStatus === 'sent',
    },
    200,
    cors,
  );
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  buildSanitizedFamilyCrmPayload,
  saveFamilyProfileSubmission,
} from './studentProfileFormBackend';
import { stripSensitiveFieldsForCrm } from './makeAutomationService';
import type { NormalizedFamilySheetPayload } from '../src/utils/studentProfileFormValidation';

function makeMultiStudentPayload(): NormalizedFamilySheetPayload {
  return {
    submittedAt: '2026-12-11T10:00:00.000Z',
    paymentId: 'pay_test_12345',
    families: {
      filledBy: 'Parent / Guardian',
      registeredName: 'Ramesh Verma',
      registeredWhatsapp: '9876543210',
      registeredEmail: 'ramesh@example.com',
      totalStudentsDeclared: '2',
      studentsSubmittedCount: 2,
      stateUt: 'Jammu and Kashmir',
      district: 'Doda',
      cityTownVillage: 'Bhaderwah',
      pinCode: '182221',
      primaryContactPerson: 'Father / Parent',
      suitableContactTime: 'Evening (5 PM – 8 PM)',
    },
    alternateContacts: [
      {
        slot: 1,
        name: 'Sunita Verma',
        relation: 'Mother',
        mobile: '9876501234',
        whatsappAvailable: 'Haan',
      },
    ],
    studentProfiles: [
      {
        studentIndex: 1,
        fullName: 'Aarav Verma',
        relation: 'Son',
        dob: '2009-04-10',
        ageGroup: '16–18 years',
        gender: 'Male',
        currentEducation: 'Class 12',
        class11Or12Stream: 'Science (PCM)',
        collegeCourseName: '',
        currentYearOrSemester: '',
        institutionName: 'Govt HSS',
        boardOrUniversity: 'JKBOSE',
        expectedPassingYear: '2027',
        studentMobile: '',
        studentEmail: '',
      },
      {
        studentIndex: 2,
        fullName: 'Diya Verma',
        relation: 'Daughter',
        dob: '2012-08-22',
        ageGroup: '13–15 years',
        gender: 'Female',
        currentEducation: 'Class 9',
        class11Or12Stream: '',
        collegeCourseName: '',
        currentYearOrSemester: '',
        institutionName: 'Model Academy',
        boardOrUniversity: 'CBSE',
        expectedPassingYear: '2030',
        studentMobile: '',
        studentEmail: '',
      },
    ],
    disabilityDetails: {
      hasDisability: 'Haan',
      affectedMembers: ['Student 1'],
      affectedMemberName: 'Aarav Verma',
      disabilityTypes: ['Visual Impairment'],
      disabilityCertificateStatus: 'Available',
      wantsDisabilitySchemesInfo: 'Haan',
      specialAssistanceNote: 'Large print material needed',
    },
    interests: [
      {
        studentIndex: 1,
        studentName: 'Aarav Verma',
        infoTypes: ['Scholarships', 'Internships'],
        skillsToLearn: ['Coding'],
        mainGoal: 'Engineering College',
        currentSkillLevel: 'Intermediate',
        weeklyLearningTime: '4–6 hours',
      },
      {
        studentIndex: 2,
        studentName: 'Diya Verma',
        infoTypes: ['Olympiads', 'Free Courses'],
        skillsToLearn: ['English Speaking'],
        mainGoal: 'Academic Excellence',
        currentSkillLevel: 'Beginner',
        weeklyLearningTime: '2–4 hours',
      },
    ],
    communicationPreferences: {
      preferredLanguage: 'Hindi',
      communicationMediums: ['WhatsApp'],
      updateTypes: ['Scholarships'],
      updateFrequency: 'Weekly Digest',
      promotionalConsent: 'Nahi',
    },
    consentRecords: {
      confirmSingleConsent: true,
      privacyPolicyUrl: 'https://wavorzservices.com/privacy-policy',
      termsUrl: 'https://wavorzservices.com/terms-and-conditions',
    },
  };
}

test('buildSanitizedFamilyCrmPayload strips ALL disability details and locks alternate_contacts.messaging_allowed = false', () => {
  const payload = makeMultiStudentPayload();
  const sanitized = buildSanitizedFamilyCrmPayload({
    familyId: 'GRX-FAM-00001',
    memberId: 'GRX-MEM-00001',
    leadId: 'GRX-LEAD-00001',
    studentIds: ['GRX-STU-00001', 'GRX-STU-00002'],
    payload,
  });

  const json = JSON.stringify(sanitized);
  assert.equal(json.includes('Visual Impairment'), false);
  assert.equal(json.includes('Large print material'), false);
  assert.equal(json.includes('disabilityCertificateStatus'), false);
  assert.equal(sanitized.disability_details_omitted_for_privacy, true);

  const altContacts = sanitized.alternate_contacts as Array<{ messaging_allowed: boolean }>;
  assert.equal(altContacts.length, 1);
  assert.equal(altContacts[0].messaging_allowed, false);
});

test('stripSensitiveFieldsForCrm recursively removes disability and secret keys', () => {
  const cleaned = stripSensitiveFieldsForCrm({
    family_code: 'GRX-FAM-00001',
    disabilityDetails: { hasDisability: 'Haan' },
    nested: {
      disability_types: ['Hearing'],
      razorpay_key_secret: 'secret_123',
      safe_key: 'keep_me',
    },
  }) as Record<string, unknown>;

  assert.equal('disabilityDetails' in cleaned, false);
  const nested = cleaned.nested as Record<string, unknown>;
  assert.equal('disability_types' in nested, false);
  assert.equal('razorpay_key_secret' in nested, false);
  assert.equal(nested.safe_key, 'keep_me');
});

test('saveFamilyProfileSubmission assigns distinct Family ID and distinct Student IDs for multi-student family and sends sanitized payload to Make.com', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'growx-profile-test-'));
  const tmpFile = path.join(tmpDir, 'family-profiles.json');
  const sentBodies: string[] = [];

  const mockFetch: typeof fetch = async (_url, init) => {
    sentBodies.push(String(init?.body || ''));
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  try {
    const outcome = await saveFamilyProfileSubmission(makeMultiStudentPayload(), {
      storageFilePath: tmpFile,
      verifiedMemberId: 'GRX-MEM-00009',
      verifiedLeadId: 'GRX-LEAD-00009',
      supabaseConfig: { url: '', serviceRoleKey: '' },
      makeConfig: {
        profileWebhookUrl: 'https://hook.eu2.make.com/test-profile-scenario',
        webhookSecret: 'test_make_secret',
      },
      fetchFn: mockFetch,
    });

    assert.equal(outcome.success, true);
    assert.equal(outcome.familyId, 'GRX-FAM-00001');
    assert.equal(outcome.memberId, 'GRX-MEM-00009');
    assert.deepEqual(outcome.studentIds, ['GRX-STU-00001', 'GRX-STU-00002']);
    assert.equal(outcome.syncedToMake, true);
    assert.equal(sentBodies.length, 1);
    assert.equal(sentBodies[0].includes('Visual Impairment'), false);
    assert.equal(sentBodies[0].includes('GRX-STU-00001'), true);
    assert.equal(sentBodies[0].includes('GRX-STU-00002'), true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('saveFamilyProfileSubmission writes exact live Supabase schema for families, alternate_contacts, students, and disability_support', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'growx-sb-profile-test-'));
  const tmpFile = path.join(tmpDir, 'family-profiles.json');
  const calls: Array<{ url: string; body: unknown; headers: Record<string, string> }> = [];

  const mockFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    const headers = (init?.headers || {}) as Record<string, string>;
    calls.push({ url, body, headers });

    if (url.endsWith('/rest/v1/families')) {
      return new Response(
        JSON.stringify([{ id: 'fam-uuid-1', family_code: 'GRX-FAM-00001' }]),
        { status: 201 },
      );
    }
    if (url.endsWith('/rest/v1/students')) {
      return new Response(
        JSON.stringify([{ id: `stu-uuid-${calls.length}` }]),
        { status: 201 },
      );
    }
    return new Response(JSON.stringify([{ id: 'ok-uuid' }]), { status: 201 });
  };

  try {
    const payload = makeMultiStudentPayload();
    payload.studentProfiles[0].speaksEnglishFluently = 'Thoda bahut bol leta hai';
    payload.studentProfiles[0].wantsToLearnEnglish = 'Haan, seekhna chahta hai';

    const outcome = await saveFamilyProfileSubmission(payload, {
      storageFilePath: tmpFile,
      verifiedMemberId: 'GRX-MEM-00099',
      supabaseConfig: {
        url: 'https://example-project.supabase.co',
        serviceRoleKey: 'sb_secret_mock_key_1234567890abcdef',
      },
      makeConfig: {},
      fetchFn: mockFetch,
    });

    assert.equal(outcome.syncedToSupabase, true);
    assert.equal(calls.length, 5); // families + alternate_contacts + 2 students + disability_support
    // New sb_secret_* key uses apikey header without Authorization Bearer
    assert.equal(calls[0].headers.apikey, 'sb_secret_mock_key_1234567890abcdef');
    assert.equal(calls[0].headers.Authorization, undefined);

    const famBody = calls[0].body as Record<string, unknown>;
    assert.equal(famBody.total_students_in_family, '2');
    assert.equal(famBody.consent_accepted, true);
    assert.equal(famBody.wants_courses_and_offers, false);

    const altBody = calls[1].body as Array<Record<string, unknown>>;
    assert.equal(altBody[0].allow_automated_messaging, false);
    assert.equal(altBody[0].has_whatsapp, true);

    const stu1Body = calls[2].body as Record<string, unknown>;
    assert.equal(stu1Body.expected_passing_year, 2027);
    assert.equal(stu1Body.english_fluency_level, 'Thoda bahut bol leta hai');
    assert.equal(stu1Body.wants_to_learn_english, 'Haan, seekhna chahta hai');

    const disBody = calls[4].body as Record<string, unknown>;
    assert.equal(calls[4].url.endsWith('/rest/v1/disability_support'), true);
    assert.equal(disBody.wants_disability_scheme_updates, true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});


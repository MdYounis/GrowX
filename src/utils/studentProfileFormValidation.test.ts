import test from 'node:test';
import assert from 'node:assert/strict';
import { INDIAN_STATES_AND_UTS } from '../data/studentProfileFormOptions';
import {
  MOBILE_ERROR_MSG,
  applyQueryParamsToDraft,
  buildFamilySheetPayload,
  createEmptyStudent,
  createInitialFamilyProfileDraft,
  getEducationFieldConfig,
  isValidEmail,
  isValidIndianMobile,
  isValidIndianPin,
  needsEnglishLearningQuestion,
  sanitizeTenDigitMobileInput,
  validateAllSteps,
  validateStep,
  type FamilyProfileDraft,
} from './studentProfileFormValidation';

function buildValidCompleteDraft(): FamilyProfileDraft {
  const s1 = {
    ...createEmptyStudent(1),
    fullName: 'Aarav Sharma',
    relation: 'Main khud',
    dob: '2009-05-12',
    ageGroup: '15–18 years',
    gender: 'Male',
    currentEducation: 'Class 11',
    class11Or12Stream: 'Science',
    institutionName: 'Govt Higher Secondary School, Doda',
    boardOrUniversity: 'JKBOSE',
    expectedPassingYear: '2028',
    infoTypes: ['Scholarships', 'Free Courses', 'Competitive Exams'],
    skillsToLearn: ['English Speaking', 'Coding / Programming'],
    speaksEnglishFluently: 'Thoda bahut bol leta hai',
    wantsToLearnEnglish: 'Haan, seekhna chahta hai',
    mainGoal: 'Scholarship hasil karna',
    currentSkillLevel: 'Beginner – Abhi seekhna start karna hai',
    weeklyLearningTime: '3–5 hours',
  };

  const s2 = {
    ...createEmptyStudent(2),
    fullName: 'Ananya Sharma',
    relation: 'Brother / Sister',
    ageGroup: '19–21 years',
    gender: 'Female',
    currentEducation: 'Graduation (UG)',
    collegeCourseName: 'B.Com',
    currentYearOrSemester: '2nd Year',
    studentMobile: '9812345678',
    studentEmail: 'ananya@example.com',
    infoTypes: ['Internships', 'Government Jobs'],
    skillsToLearn: ['Digital Marketing', 'Interview Preparation'],
    speaksEnglishFluently: 'Haan, fluently bol sakta hai',
    wantsToLearnEnglish: '',
    mainGoal: 'Internship karna',
    currentSkillLevel: 'Intermediate – Thoda knowledge hai',
    weeklyLearningTime: '6–10 hours',
  };

  return {
    ...createInitialFamilyProfileDraft(),
    paymentId: 'pay_RZP123456',
    filledBy: 'Student khud',
    registeredName: 'Aarav Sharma',
    registeredWhatsapp: '9876543210',
    registeredEmail: 'aarav@example.com',
    totalStudents: '2 Students',
    stateUt: 'Jammu and Kashmir',
    district: 'Doda',
    cityTownVillage: 'Doda',
    pinCode: '182221',

    primaryContactPerson: 'Father',
    suitableContactTime: 'Evening',
    alternateContact1: {
      name: 'Rajesh Sharma',
      relation: 'Father',
      mobile: '9858960633',
      whatsappAvailable: 'Haan',
    },
    alternateContact2: {
      name: '',
      relation: '',
      mobile: '',
      whatsappAvailable: '',
    },

    students: [s1, s2],

    hasDisability: 'Nahi',
    preferredLanguage: 'Hinglish',
    communicationMediums: ['WhatsApp', 'Email'],
    updateTypes: ['Scholarship & Government Schemes', 'Free Courses & Learning'],
    updateFrequency: 'All relevant opportunities aur deadlines',
    promotionalConsent: 'Haan',

    confirmSingleConsent: true,
  };
}

test('includes all 36 Indian States and Union Territories', () => {
  assert.equal(INDIAN_STATES_AND_UTS.length, 36);
  assert.ok(INDIAN_STATES_AND_UTS.includes('Jammu and Kashmir'));
  assert.ok(INDIAN_STATES_AND_UTS.includes('Delhi (NCT)'));
});

test('strictly enforces 10-digit Indian mobile numbers (never >10 digits)', () => {
  assert.equal(isValidIndianMobile('9876543210'), true);
  assert.equal(isValidIndianMobile('98765432101'), false);
  assert.equal(isValidIndianMobile('919876543210'), false);
  assert.equal(isValidIndianMobile('5876543210'), false);
  assert.equal(sanitizeTenDigitMobileInput('9876543210999'), '9876543210');

  assert.equal(isValidIndianPin('182221'), true);
  assert.equal(isValidIndianPin('082221'), false);
  assert.equal(isValidEmail('support@wavorzservices.com'), true);
  assert.equal(isValidEmail('bad-email'), false);
});

test('pre-fills registered name, whatsapp, email and payment_id from URL query params', () => {
  const filled = applyQueryParamsToDraft(
    createInitialFamilyProfileDraft(),
    '?name=Sana+Khan&whatsapp=%2B919876543210&email=sana%40example.com&payment_id=pay_ABC99',
  );
  assert.equal(filled.registeredName, 'Sana Khan');
  assert.equal(filled.registeredWhatsapp, '9876543210');
  assert.equal(filled.registeredEmail, 'sana@example.com');
  assert.equal(filled.paymentId, 'pay_ABC99');
});

test('Step 1 returns Hinglish error for invalid mobile', () => {
  const draft = buildValidCompleteDraft();
  draft.registeredWhatsapp = '1234567890';
  const result = validateStep(1, draft);
  assert.equal(result.valid, false);
  assert.equal(result.errors.registeredWhatsapp, MOBILE_ERROR_MSG);
});

test('Step 2 requires primary contact preference + time and validates optional alternate mobile', () => {
  const draft = buildValidCompleteDraft();
  draft.alternateContact1 = { name: '', relation: '', mobile: '', whatsappAvailable: '' };
  assert.equal(validateStep(2, draft).valid, true);

  draft.alternateContact1.mobile = '12345';
  const badAlt = validateStep(2, draft);
  assert.equal(badAlt.valid, false);
  assert.equal(badAlt.errors.alt1Mobile, MOBILE_ERROR_MSG);
});

test('Step 3 validates repeatable students, Class 11/12 stream, and embedded interests', () => {
  const draft = buildValidCompleteDraft();
  draft.students[0].class11Or12Stream = '';
  draft.students[1].infoTypes = [];

  const res = validateStep(3, draft);
  assert.equal(res.valid, false);
  assert.ok(res.errors.student_0_class11Or12Stream);
  assert.ok(res.errors.student_1_infoTypes);
});

test('Step 4 validates optional disability conditionally and required preferences', () => {
  const draft = buildValidCompleteDraft();
  draft.hasDisability = 'Haan';
  const missingDis = validateStep(4, draft);
  assert.equal(missingDis.valid, false);
  assert.ok(missingDis.errors.affectedMembers);
  assert.ok(missingDis.errors.disabilityTypes);

  draft.hasDisability = 'Nahi';
  draft.preferredLanguage = '';
  const missingLang = validateStep(4, draft);
  assert.equal(missingLang.valid, false);
  assert.ok(missingLang.errors.preferredLanguage);
});

test('Step 5 requires only the single unified consent checkbox', () => {
  const draft = buildValidCompleteDraft();
  draft.confirmSingleConsent = false;
  assert.equal(validateStep(5, draft).valid, false);

  draft.confirmSingleConsent = true;
  assert.equal(validateStep(5, draft).valid, true);
});

test('builds complete normalized 7-tab payload with independent student rows', () => {
  const draft = buildValidCompleteDraft();
  assert.equal(validateAllSteps(draft).valid, true);

  const payload = buildFamilySheetPayload(draft, '2026-12-10T10:00:00.000Z');
  assert.equal(payload.families.primaryContactPerson, 'Father');
  assert.equal(payload.families.suitableContactTime, 'Evening');
  assert.equal(payload.alternateContacts.length, 1);
  assert.equal(payload.alternateContacts[0].relation, 'Father');
  assert.equal(payload.studentProfiles.length, 2);
  assert.equal(payload.studentProfiles[0].speaksEnglishFluently, 'Thoda bahut bol leta hai');
  assert.equal(payload.studentProfiles[0].wantsToLearnEnglish, 'Haan, seekhna chahta hai');
  assert.equal(payload.studentProfiles[1].speaksEnglishFluently, 'Haan, fluently bol sakta hai');
  assert.equal(payload.studentProfiles[1].wantsToLearnEnglish, '');
  assert.equal(payload.interests.length, 2);
  assert.equal(payload.consentRecords.confirmSingleConsent, true);
});

test('getEducationFieldConfig shows only relevant fields per education level', () => {
  const class12 = getEducationFieldConfig('Class 12');
  assert.equal(class12.showStream, true);
  assert.equal(class12.showCourseName, false);
  assert.equal(class12.showYearOrSemester, false);
  assert.equal(class12.showInstitution, true);
  assert.equal(class12.showBoardOrUniversity, true);
  assert.equal(class12.showPassingYear, true);

  const junior = getEducationFieldConfig('Nursery / LKG / UKG');
  assert.equal(junior.showStream, false);
  assert.equal(junior.showCourseName, false);
  assert.equal(junior.showYearOrSemester, false);
  assert.equal(junior.showPassingYear, false);
  assert.equal(junior.showInstitution, true);

  const ug = getEducationFieldConfig('Graduation (UG)');
  assert.equal(ug.showStream, false);
  assert.equal(ug.showCourseName, true);
  assert.equal(ug.showYearOrSemester, true);
  assert.equal(ug.showInstitution, true);
  assert.equal(ug.showPassingYear, true);

  const notStudying = getEducationFieldConfig('Abhi padhai nahi kar raha');
  assert.equal(notStudying.showStream, false);
  assert.equal(notStudying.showCourseName, false);
  assert.equal(notStudying.showYearOrSemester, false);
  assert.equal(notStudying.showInstitution, false);
  assert.equal(notStudying.showBoardOrUniversity, false);
  assert.equal(notStudying.showPassingYear, false);
});

test('English fluency validation requires follow-up learning choice only when not already fluent', () => {
  assert.equal(needsEnglishLearningQuestion('Haan, fluently bol sakta hai'), false);
  assert.equal(needsEnglishLearningQuestion('Thoda bahut bol leta hai'), true);
  assert.equal(needsEnglishLearningQuestion('Nahi, abhi nahi bol pata'), true);

  const draft = buildValidCompleteDraft();
  draft.students[0].speaksEnglishFluently = 'Nahi, abhi nahi bol pata';
  draft.students[0].wantsToLearnEnglish = '';
  const missingFollowUp = validateStep(3, draft);
  assert.equal(missingFollowUp.valid, false);
  assert.ok(missingFollowUp.errors.student_0_wantsToLearnEnglish);

  draft.students[0].speaksEnglishFluently = 'Haan, fluently bol sakta hai';
  draft.students[0].wantsToLearnEnglish = 'Haan, seekhna chahta hai';
  assert.equal(validateStep(3, draft).valid, true);
  const payload = buildFamilySheetPayload(draft);
  assert.equal(payload.studentProfiles[0].wantsToLearnEnglish, '');
});


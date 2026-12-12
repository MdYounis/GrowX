/**
 * Pure data models, strict 10-digit mobile/PIN/email validation, URL query pre-fill,
 * and normalized 7-tab Google Sheets payload builder for the rebuilt GrowX Family & Student Profile Form.
 * Streamlined to 5 easy steps with NO redundant Father/Mother contact fields and 1 single final consent checkbox.
 */

export const INDIAN_MOBILE_REGEX = /^[6-9][0-9]{9}$/;
export const INDIAN_PIN_REGEX = /^[1-9][0-9]{5}$/;
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const MOBILE_ERROR_MSG =
  'Kripya valid 10-digit mobile number enter karein.';
export const PIN_ERROR_MSG =
  'Kripya valid 6-digit PIN code enter karein (e.g. 182221).';
export const EMAIL_ERROR_MSG = 'Kripya valid Email ID enter karein.';

export const TOTAL_FORM_STEPS = 5;

export interface StudentProfileEntry {
  id: string;
  // Basic Details
  fullName: string;
  relation: string;
  dob: string;
  ageGroup: string;
  gender: string;
  // Education Details
  currentEducation: string;
  class11Or12Stream: string;
  collegeCourseName: string;
  currentYearOrSemester: string;
  institutionName: string;
  boardOrUniversity: string;
  expectedPassingYear: string;
  // Optional Student Contact
  studentMobile: string;
  studentEmail: string;
  // Interests & Opportunities (Per Student)
  infoTypes: string[];
  skillsToLearn: string[];
  speaksEnglishFluently: string;
  wantsToLearnEnglish: string;
  mainGoal: string;
  currentSkillLevel: string;
  weeklyLearningTime: string;
}

export interface AlternateContactEntry {
  name: string;
  relation: string;
  mobile: string;
  whatsappAvailable: string;
}

export interface FamilyProfileDraft {
  paymentId: string;

  // Step 1: Family & Location
  filledBy: string;
  registeredName: string;
  registeredWhatsapp: string;
  registeredEmail: string;
  totalStudents: string;
  stateUt: string;
  district: string;
  cityTownVillage: string;
  pinCode: string;

  // Step 2: Preferred & Alternate Contacts (No repetitive Father/Mother section!)
  primaryContactPerson: string;
  suitableContactTime: string;
  alternateContact1: AlternateContactEntry;
  alternateContact2: AlternateContactEntry;

  // Step 3: Student Details & Interests (Repeatable Cards)
  students: StudentProfileEntry[];

  // Step 4: Special Support (Optional) & Preferences
  hasDisability: string;
  affectedMembers: string[];
  affectedMemberName: string;
  disabilityTypes: string[];
  disabilityCertificateStatus: string;
  wantsDisabilitySchemesInfo: string;
  specialAssistanceNote: string;

  preferredLanguage: string;
  communicationMediums: string[];
  updateTypes: string[];
  updateFrequency: string;
  promotionalConsent: string;

  // Step 5: Single Final Consent Checkbox
  confirmSingleConsent: boolean;
}

export type ValidationErrorMap = Record<string, string>;

export interface StepValidationResult {
  valid: boolean;
  errors: ValidationErrorMap;
}

/**
 * Strips non-digits and strictly caps mobile inputs to 10 digits.
 * Only strips a pasted +91 prefix when extracting from URL query params.
 */
export function sanitizeTenDigitMobileInput(value: string): string {
  return value.replace(/\D/g, '').slice(0, 10);
}

export function normalizeQueryMobile(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits.slice(0, 10);
}

export function isValidIndianMobile(value: string): boolean {
  const digits = value.replace(/\D/g, '');
  return digits.length === 10 && INDIAN_MOBILE_REGEX.test(digits);
}

export function isValidIndianPin(value: string): boolean {
  return INDIAN_PIN_REGEX.test(value.trim());
}

export function isValidEmail(value: string): boolean {
  return EMAIL_REGEX.test(value.trim());
}

export function isClass11Or12(education: string): boolean {
  return education === 'Class 11' || education === 'Class 12';
}

export type EducationCategory =
  | 'none'
  | 'school_junior'
  | 'school_senior'
  | 'college'
  | 'exam_prep'
  | 'completed'
  | 'not_studying';

export interface EducationFieldConfig {
  category: EducationCategory;
  showStream: boolean;
  showCourseName: boolean;
  courseLabel: string;
  coursePlaceholder: string;
  showYearOrSemester: boolean;
  showInstitution: boolean;
  institutionLabel: string;
  institutionPlaceholder: string;
  showBoardOrUniversity: boolean;
  boardLabel: string;
  boardPlaceholder: string;
  showPassingYear: boolean;
  passingYearLabel: string;
  passingYearPlaceholder: string;
}

const JUNIOR_SCHOOL_SET = new Set([
  'Nursery / LKG / UKG',
  'Class 1–5',
  'Class 6–8',
]);

const SENIOR_SCHOOL_SET = new Set([
  'Class 9',
  'Class 10',
  'Class 11',
  'Class 12',
]);

const COLLEGE_HIGHER_SET = new Set([
  'ITI',
  'Diploma',
  'Graduation (UG)',
  'Post Graduation (PG)',
  'PhD / Research',
]);

/**
 * Returns ONLY the education fields relevant to the selected `currentEducation` option,
 * so school students never see college/semester fields and non-studying students aren't shown school/college fields.
 */
export function getEducationFieldConfig(
  currentEducation: string,
): EducationFieldConfig {
  const ed = currentEducation.trim();

  if (!ed) {
    return {
      category: 'none',
      showStream: false,
      showCourseName: false,
      courseLabel: '',
      coursePlaceholder: '',
      showYearOrSemester: false,
      showInstitution: false,
      institutionLabel: '',
      institutionPlaceholder: '',
      showBoardOrUniversity: false,
      boardLabel: '',
      boardPlaceholder: '',
      showPassingYear: false,
      passingYearLabel: '',
      passingYearPlaceholder: '',
    };
  }

  if (JUNIOR_SCHOOL_SET.has(ed)) {
    return {
      category: 'school_junior',
      showStream: false,
      showCourseName: false,
      courseLabel: '',
      coursePlaceholder: '',
      showYearOrSemester: false,
      showInstitution: true,
      institutionLabel: 'School ka naam (Optional)',
      institutionPlaceholder: 'School ka naam likhein',
      showBoardOrUniversity: true,
      boardLabel: 'School Board (Optional)',
      boardPlaceholder: 'e.g. CBSE, JKBOSE, ICSE, State Board',
      showPassingYear: false,
      passingYearLabel: '',
      passingYearPlaceholder: '',
    };
  }

  if (SENIOR_SCHOOL_SET.has(ed)) {
    return {
      category: 'school_senior',
      showStream: isClass11Or12(ed),
      showCourseName: false,
      courseLabel: '',
      coursePlaceholder: '',
      showYearOrSemester: false,
      showInstitution: true,
      institutionLabel: 'School ka naam (Optional)',
      institutionPlaceholder: 'School ka naam likhein',
      showBoardOrUniversity: true,
      boardLabel: 'Board (Optional)',
      boardPlaceholder: 'e.g. CBSE, JKBOSE, ICSE, UP Board',
      showPassingYear: true,
      passingYearLabel: 'Expected passing year (Optional)',
      passingYearPlaceholder: 'e.g. 2027',
    };
  }

  if (COLLEGE_HIGHER_SET.has(ed)) {
    const isTechnical = ed === 'ITI' || ed === 'Diploma';
    return {
      category: 'college',
      showStream: false,
      showCourseName: true,
      courseLabel: isTechnical
        ? 'Trade / Diploma course ka naam (Optional)'
        : 'College course / degree ka naam (Optional)',
      coursePlaceholder: isTechnical
        ? 'e.g. Electrician, Fitter, Polytechnic CS, Civil'
        : 'e.g. BA, B.Com, B.Tech, BCA, BBA, MBA',
      showYearOrSemester: true,
      showInstitution: true,
      institutionLabel: isTechnical
        ? 'Institute / Polytechnic ka naam (Optional)'
        : 'College / University ka naam (Optional)',
      institutionPlaceholder: isTechnical
        ? 'ITI ya Polytechnic institute ka naam likhein'
        : 'College ya University ka naam likhein',
      showBoardOrUniversity: true,
      boardLabel: isTechnical
        ? 'Board / Council (Optional)'
        : 'University (Optional)',
      boardPlaceholder: isTechnical
        ? 'e.g. NCVT, SCVT, State Technical Board'
        : 'e.g. DU, Kashmir University, AKTU, IGNOU',
      showPassingYear: true,
      passingYearLabel: 'Expected passing year (Optional)',
      passingYearPlaceholder: 'e.g. 2028',
    };
  }

  if (ed === 'Competitive Exam Preparation') {
    return {
      category: 'exam_prep',
      showStream: false,
      showCourseName: true,
      courseLabel: 'Kis exam ki taiyari kar rahe hain? (Optional)',
      coursePlaceholder: 'e.g. NEET, JEE, UPSC, SSC, JKSSB, Banking',
      showYearOrSemester: false,
      showInstitution: true,
      institutionLabel: 'Coaching / Last School-College (Optional)',
      institutionPlaceholder: 'Coaching institute ya last qualification likhein',
      showBoardOrUniversity: false,
      boardLabel: '',
      boardPlaceholder: '',
      showPassingYear: false,
      passingYearLabel: '',
      passingYearPlaceholder: '',
    };
  }

  if (ed === 'Course complete kar chuka hai') {
    return {
      category: 'completed',
      showStream: false,
      showCourseName: true,
      courseLabel: 'Completed course / degree ka naam (Optional)',
      coursePlaceholder: 'e.g. 12th, BA, B.Com, B.Tech, ITI, Diploma',
      showYearOrSemester: false,
      showInstitution: true,
      institutionLabel: 'Last School / College / University (Optional)',
      institutionPlaceholder: 'Institution ka naam likhein',
      showBoardOrUniversity: false,
      boardLabel: '',
      boardPlaceholder: '',
      showPassingYear: true,
      passingYearLabel: 'Passing year (Optional)',
      passingYearPlaceholder: 'e.g. 2025',
    };
  }

  // 'Abhi padhai nahi kar raha' or any other custom status
  return {
    category: 'not_studying',
    showStream: false,
    showCourseName: false,
    courseLabel: '',
    coursePlaceholder: '',
    showYearOrSemester: false,
    showInstitution: false,
    institutionLabel: '',
    institutionPlaceholder: '',
    showBoardOrUniversity: false,
    boardLabel: '',
    boardPlaceholder: '',
    showPassingYear: false,
    passingYearLabel: '',
    passingYearPlaceholder: '',
  };
}

export function needsEnglishLearningQuestion(speaksEnglishFluently: string): boolean {
  const clean = speaksEnglishFluently.trim();
  return Boolean(clean) && clean !== 'Haan, fluently bol sakta hai';
}

export function createEmptyStudent(index = 1): StudentProfileEntry {
  return {
    id: `student-${index}-${Date.now().toString(36)}`,
    fullName: '',
    relation: '',
    dob: '',
    ageGroup: '',
    gender: '',
    currentEducation: '',
    class11Or12Stream: '',
    collegeCourseName: '',
    currentYearOrSemester: '',
    institutionName: '',
    boardOrUniversity: '',
    expectedPassingYear: '',
    studentMobile: '',
    studentEmail: '',
    infoTypes: [],
    skillsToLearn: [],
    speaksEnglishFluently: '',
    wantsToLearnEnglish: '',
    mainGoal: '',
    currentSkillLevel: '',
    weeklyLearningTime: '',
  };
}

export function createInitialFamilyProfileDraft(): FamilyProfileDraft {
  return {
    paymentId: '',
    filledBy: '',
    registeredName: '',
    registeredWhatsapp: '',
    registeredEmail: '',
    totalStudents: '',
    stateUt: '',
    district: '',
    cityTownVillage: '',
    pinCode: '',

    primaryContactPerson: '',
    suitableContactTime: '',
    alternateContact1: {
      name: '',
      relation: '',
      mobile: '',
      whatsappAvailable: '',
    },
    alternateContact2: {
      name: '',
      relation: '',
      mobile: '',
      whatsappAvailable: '',
    },

    students: [createEmptyStudent(1)],

    hasDisability: '',
    affectedMembers: [],
    affectedMemberName: '',
    disabilityTypes: [],
    disabilityCertificateStatus: '',
    wantsDisabilitySchemesInfo: '',
    specialAssistanceNote: '',

    preferredLanguage: '',
    communicationMediums: [],
    updateTypes: [],
    updateFrequency: '',
    promotionalConsent: '',

    confirmSingleConsent: false,
  };
}

/**
 * Parses URL query parameters (?name=...&whatsapp=...&email=...&payment_id=...)
 * and pre-fills Step 1 fields while keeping them editable.
 */
export function applyQueryParamsToDraft(
  baseDraft: FamilyProfileDraft,
  search: string,
): FamilyProfileDraft {
  const params = new URLSearchParams(search);
  const name = params.get('name')?.trim() || '';
  const whatsappRaw = params.get('whatsapp')?.trim() || '';
  const whatsapp = whatsappRaw ? normalizeQueryMobile(whatsappRaw) : '';
  const email = params.get('email')?.trim() || '';
  const paymentId = params.get('payment_id')?.trim() || '';

  if (!name && !whatsapp && !email && !paymentId) {
    return baseDraft;
  }

  const next = { ...baseDraft };
  const isNewPayment = Boolean(paymentId && paymentId !== baseDraft.paymentId);

  if (paymentId) next.paymentId = paymentId;
  if (name && (!next.registeredName || isNewPayment)) {
    next.registeredName = name;
  }
  if (whatsapp && (!next.registeredWhatsapp || isNewPayment)) {
    next.registeredWhatsapp = whatsapp;
  }
  if (email && (!next.registeredEmail || isNewPayment)) {
    next.registeredEmail = email;
  }

  return next;
}

export function validateStep(
  step: number,
  draft: FamilyProfileDraft,
): StepValidationResult {
  const errors: ValidationErrorMap = {};

  if (step === 1) {
    if (!draft.filledBy) {
      errors.filledBy = 'Kripya batayein ki yeh form kaun fill kar raha hai.';
    }
    if (!draft.registeredName.trim() || draft.registeredName.trim().length < 2) {
      errors.registeredName =
        'Kripya GrowX account par registered poora naam enter karein.';
    }
    if (!isValidIndianMobile(draft.registeredWhatsapp)) {
      errors.registeredWhatsapp = MOBILE_ERROR_MSG;
    }
    if (draft.registeredEmail.trim() && !isValidEmail(draft.registeredEmail)) {
      errors.registeredEmail = EMAIL_ERROR_MSG;
    }
    if (!draft.totalStudents) {
      errors.totalStudents =
        'Kripya apni family mein total students ki sankhya select karein.';
    }
    if (!draft.stateUt) {
      errors.stateUt = 'Kripya apna State / UT select karein.';
    }
    if (!draft.district.trim()) {
      errors.district = 'Kripya apna District enter karein.';
    }
    if (!draft.cityTownVillage.trim()) {
      errors.cityTownVillage = 'Kripya apna City / Town / Village enter karein.';
    }
    if (!isValidIndianPin(draft.pinCode)) {
      errors.pinCode = PIN_ERROR_MSG;
    }
  }

  if (step === 2) {
    if (!draft.primaryContactPerson) {
      errors.primaryContactPerson =
        'Kripya select karein ki important updates ke liye kisse contact karna best rahega.';
    }
    if (!draft.suitableContactTime) {
      errors.suitableContactTime =
        'Kripya contact karne ka suitable time select karein.';
    }
    if (
      draft.alternateContact1.mobile.trim() &&
      !isValidIndianMobile(draft.alternateContact1.mobile)
    ) {
      errors.alt1Mobile = MOBILE_ERROR_MSG;
    }
    if (
      draft.alternateContact2.mobile.trim() &&
      !isValidIndianMobile(draft.alternateContact2.mobile)
    ) {
      errors.alt2Mobile = MOBILE_ERROR_MSG;
    }
  }

  if (step === 3) {
    if (!draft.students || draft.students.length === 0) {
      errors.students = 'Kam se kam 1 student ki details add karna zaroori hai.';
    } else {
      draft.students.forEach((student, idx) => {
        const prefix = `student_${idx}`;
        if (!student.fullName.trim() || student.fullName.trim().length < 2) {
          errors[`${prefix}_fullName`] =
            `Student ${idx + 1} ka poora naam enter karein.`;
        }
        if (!student.relation) {
          errors[`${prefix}_relation`] =
            `Student ${idx + 1} ka relation select karein.`;
        }
        if (!student.ageGroup) {
          errors[`${prefix}_ageGroup`] =
            `Student ${idx + 1} ka age group select karein.`;
        }
        if (!student.currentEducation) {
          errors[`${prefix}_currentEducation`] =
            `Student ${idx + 1} abhi kya kar raha hai, yeh select karein.`;
        }
        if (
          isClass11Or12(student.currentEducation) &&
          !student.class11Or12Stream
        ) {
          errors[`${prefix}_class11Or12Stream`] =
            `Class 11/12 ke liye Student ${idx + 1} ki stream select karein.`;
        }
        if (
          student.studentMobile.trim() &&
          !isValidIndianMobile(student.studentMobile)
        ) {
          errors[`${prefix}_studentMobile`] = MOBILE_ERROR_MSG;
        }
        if (
          student.studentEmail.trim() &&
          !isValidEmail(student.studentEmail)
        ) {
          errors[`${prefix}_studentEmail`] = EMAIL_ERROR_MSG;
        }
        if (student.infoTypes.length === 0) {
          errors[`${prefix}_infoTypes`] =
            `Student ${idx + 1} ke liye kam se kam 1 information type select karein.`;
        }
        if (!student.speaksEnglishFluently) {
          errors[`${prefix}_speaksEnglishFluently`] =
            `Kripya batayein ki kya Student ${idx + 1} fluently aur confidently English bol sakta hai.`;
        }
        if (
          needsEnglishLearningQuestion(student.speaksEnglishFluently) &&
          !student.wantsToLearnEnglish
        ) {
          errors[`${prefix}_wantsToLearnEnglish`] =
            `Kripya batayein ki kya Student ${idx + 1} fluent English bolna seekhna chahta hai.`;
        }
        if (!student.mainGoal) {
          errors[`${prefix}_mainGoal`] =
            `Student ${idx + 1} ka main goal select karein.`;
        }
        if (!student.currentSkillLevel) {
          errors[`${prefix}_currentSkillLevel`] =
            `Student ${idx + 1} ka current skill level select karein.`;
        }
        if (!student.weeklyLearningTime) {
          errors[`${prefix}_weeklyLearningTime`] =
            `Student ${idx + 1} ka weekly learning time select karein.`;
        }
      });
    }
  }

  if (step === 4) {
    if (!draft.hasDisability) {
      errors.hasDisability = 'Kripya ek option select karein.';
    }
    if (draft.hasDisability === 'Haan') {
      if (draft.affectedMembers.length === 0) {
        errors.affectedMembers =
          'Kripya select karein ki kis family member ko disability hai.';
      }
      if (draft.disabilityTypes.length === 0) {
        errors.disabilityTypes =
          'Kripya kam se kam ek disability / difficulty type select karein.';
      }
      if (!draft.disabilityCertificateStatus) {
        errors.disabilityCertificateStatus =
          'Kripya certificate / UDID card status select karein.';
      }
      if (!draft.wantsDisabilitySchemesInfo) {
        errors.wantsDisabilitySchemesInfo =
          'Kripya batayein ki kya aap disability schemes ki info chahte hain.';
      }
    }

    if (!draft.preferredLanguage) {
      errors.preferredLanguage = 'Kripya apni preferred language select karein.';
    }
    if (draft.communicationMediums.length === 0) {
      errors.communicationMediums =
        'Kripya kam se kam 1 communication medium select karein.';
    }
    if (draft.updateTypes.length === 0) {
      errors.updateTypes =
        'Kripya kam se kam 1 update category select karein.';
    }
    if (!draft.updateFrequency) {
      errors.updateFrequency =
        'Kripya updates receive karne ki frequency select karein.';
    }
    if (!draft.promotionalConsent) {
      errors.promotionalConsent =
        'Kripya promotional updates ke liye Haan ya Nahi select karein.';
    }
  }

  if (step === 5) {
    if (!draft.confirmSingleConsent) {
      errors.confirmSingleConsent =
        'Submit karne ke liye upar diya gaya confirmation checkbox tick karein.';
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validateAllSteps(draft: FamilyProfileDraft): {
  valid: boolean;
  firstInvalidStep: number | null;
  errors: ValidationErrorMap;
} {
  let allErrors: ValidationErrorMap = {};
  let firstInvalidStep: number | null = null;

  for (let step = 1; step <= TOTAL_FORM_STEPS; step += 1) {
    const res = validateStep(step, draft);
    if (!res.valid) {
      if (firstInvalidStep === null) firstInvalidStep = step;
      allErrors = { ...allErrors, ...res.errors };
    }
  }

  return {
    valid: firstInvalidStep === null,
    firstInvalidStep,
    errors: allErrors,
  };
}

/**
 * Normalized 7-tab payload matching `google-apps-script/Code.gs`:
 * 1. Families
 * 2. Family & Alternate Contacts
 * 3. Student Profiles
 * 4. Interests
 * 5. Disability Details
 * 6. Communication Preferences
 * 7. Consent Records
 */
export interface NormalizedFamilySheetPayload {
  submittedAt: string;
  paymentId: string;
  families: {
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
  alternateContacts: Array<{
    slot: number;
    name: string;
    relation: string;
    mobile: string;
    whatsappAvailable: string;
  }>;
  studentProfiles: Array<{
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
  disabilityDetails: {
    hasDisability: string;
    affectedMembers: string[];
    affectedMemberName: string;
    disabilityTypes: string[];
    disabilityCertificateStatus: string;
    wantsDisabilitySchemesInfo: string;
    specialAssistanceNote: string;
  };
  interests: Array<{
    studentIndex: number;
    studentName: string;
    infoTypes: string[];
    skillsToLearn: string[];
    mainGoal: string;
    currentSkillLevel: string;
    weeklyLearningTime: string;
  }>;
  communicationPreferences: {
    preferredLanguage: string;
    communicationMediums: string[];
    updateTypes: string[];
    updateFrequency: string;
    promotionalConsent: string;
  };
  consentRecords: {
    confirmSingleConsent: boolean;
    privacyPolicyUrl: string;
    termsUrl: string;
  };
}

export function buildFamilySheetPayload(
  draft: FamilyProfileDraft,
  submittedAt = new Date().toISOString(),
): NormalizedFamilySheetPayload {
  const alternateContacts: NormalizedFamilySheetPayload['alternateContacts'] = [];
  if (
    draft.alternateContact1.name.trim() ||
    draft.alternateContact1.mobile.trim()
  ) {
    alternateContacts.push({
      slot: 1,
      name: draft.alternateContact1.name.trim(),
      relation: draft.alternateContact1.relation,
      mobile: sanitizeTenDigitMobileInput(draft.alternateContact1.mobile),
      whatsappAvailable: draft.alternateContact1.whatsappAvailable,
    });
  }
  if (
    draft.alternateContact2.name.trim() ||
    draft.alternateContact2.mobile.trim()
  ) {
    alternateContacts.push({
      slot: 2,
      name: draft.alternateContact2.name.trim(),
      relation: draft.alternateContact2.relation,
      mobile: sanitizeTenDigitMobileInput(draft.alternateContact2.mobile),
      whatsappAvailable: draft.alternateContact2.whatsappAvailable,
    });
  }

  return {
    submittedAt,
    paymentId: draft.paymentId.trim(),
    families: {
      filledBy: draft.filledBy,
      registeredName: draft.registeredName.trim(),
      registeredWhatsapp: sanitizeTenDigitMobileInput(draft.registeredWhatsapp),
      registeredEmail: draft.registeredEmail.trim(),
      totalStudentsDeclared: draft.totalStudents,
      studentsSubmittedCount: draft.students.length,
      stateUt: draft.stateUt,
      district: draft.district.trim(),
      cityTownVillage: draft.cityTownVillage.trim(),
      pinCode: draft.pinCode.trim(),
      primaryContactPerson: draft.primaryContactPerson,
      suitableContactTime: draft.suitableContactTime,
    },
    alternateContacts,
    studentProfiles: draft.students.map((s, idx) => {
      const edCfg = getEducationFieldConfig(s.currentEducation);
      return {
        studentIndex: idx + 1,
        fullName: s.fullName.trim(),
        relation: s.relation,
        dob: s.dob,
        ageGroup: s.ageGroup,
        gender: s.gender,
        currentEducation: s.currentEducation,
        class11Or12Stream: edCfg.showStream ? s.class11Or12Stream : '',
        collegeCourseName: edCfg.showCourseName ? s.collegeCourseName.trim() : '',
        currentYearOrSemester: edCfg.showYearOrSemester
          ? s.currentYearOrSemester.trim()
          : '',
        institutionName: edCfg.showInstitution ? s.institutionName.trim() : '',
        boardOrUniversity: edCfg.showBoardOrUniversity
          ? s.boardOrUniversity.trim()
          : '',
        expectedPassingYear: edCfg.showPassingYear
          ? s.expectedPassingYear.trim()
          : '',
        studentMobile: s.studentMobile.trim()
          ? sanitizeTenDigitMobileInput(s.studentMobile)
          : '',
        studentEmail: s.studentEmail.trim(),
        speaksEnglishFluently: s.speaksEnglishFluently,
        wantsToLearnEnglish: needsEnglishLearningQuestion(s.speaksEnglishFluently)
          ? s.wantsToLearnEnglish
          : '',
      };
    }),
    disabilityDetails: {
      hasDisability: draft.hasDisability,
      affectedMembers:
        draft.hasDisability === 'Haan' ? [...draft.affectedMembers] : [],
      affectedMemberName:
        draft.hasDisability === 'Haan' ? draft.affectedMemberName.trim() : '',
      disabilityTypes:
        draft.hasDisability === 'Haan' ? [...draft.disabilityTypes] : [],
      disabilityCertificateStatus:
        draft.hasDisability === 'Haan' ? draft.disabilityCertificateStatus : '',
      wantsDisabilitySchemesInfo:
        draft.hasDisability === 'Haan' ? draft.wantsDisabilitySchemesInfo : '',
      specialAssistanceNote:
        draft.hasDisability === 'Haan'
          ? draft.specialAssistanceNote.trim()
          : '',
    },
    interests: draft.students.map((s, idx) => ({
      studentIndex: idx + 1,
      studentName: s.fullName.trim(),
      infoTypes: [...s.infoTypes],
      skillsToLearn: [...s.skillsToLearn],
      mainGoal: s.mainGoal,
      currentSkillLevel: s.currentSkillLevel,
      weeklyLearningTime: s.weeklyLearningTime,
    })),
    communicationPreferences: {
      preferredLanguage: draft.preferredLanguage,
      communicationMediums: [...draft.communicationMediums],
      updateTypes: [...draft.updateTypes],
      updateFrequency: draft.updateFrequency,
      promotionalConsent: draft.promotionalConsent,
    },
    consentRecords: {
      confirmSingleConsent: draft.confirmSingleConsent,
      privacyPolicyUrl: 'https://wavorzservices.com/privacy-policy',
      termsUrl: 'https://wavorzservices.com/terms-and-conditions',
    },
  };
}

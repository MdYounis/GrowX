import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  GraduationCap,
  HeartHandshake,
  Loader2,
  Mail,
  MapPin,
  Phone,
  PlusCircle,
  RotateCcw,
  ShieldCheck,
  User,
} from 'lucide-react';
import { SITE_CONFIG } from '../config/websiteSettings';
import {
  ALTERNATE_RELATION_OPTIONS,
  COMMUNICATION_MEDIUM_OPTIONS,
  DISABILITY_CERTIFICATE_OPTIONS,
  DISABILITY_PRESENCE_OPTIONS,
  DISABILITY_STATIC_MEMBERS,
  DISABILITY_TYPE_OPTIONS,
  FORM_FILLER_OPTIONS,
  INDIAN_STATES_AND_UTS,
  LANGUAGE_PREFERENCE_OPTIONS,
  PRIMARY_CONTACT_PERSON_OPTIONS,
  PROFILE_FORM_STEPS,
  SUITABLE_CONTACT_TIME_OPTIONS,
  TOTAL_STUDENTS_OPTIONS,
  UPDATE_FREQUENCY_OPTIONS,
  UPDATE_TYPES_OPTIONS,
  YES_NO_OPTIONS,
} from '../data/studentProfileFormOptions';
import {
  TOTAL_FORM_STEPS,
  applyQueryParamsToDraft,
  buildFamilySheetPayload,
  createEmptyStudent,
  createInitialFamilyProfileDraft,
  getEducationFieldConfig,
  needsEnglishLearningQuestion,
  sanitizeTenDigitMobileInput,
  validateAllSteps,
  validateStep,
  type FamilyProfileDraft,
  type StudentProfileEntry,
  type ValidationErrorMap,
} from '../utils/studentProfileFormValidation';
import {
  AccentRaysIcon,
  CheckSpeechBubbleIcon,
  WhatsAppOutlineIcon,
} from './BrandIcons';
import {
  CheckboxOptionGrid,
  FieldShell,
  InfoBanner,
  LavenderInput,
  LavenderSelect,
  RadioOptionGrid,
} from './student-profile-form/FormInputFields';
import { StudentCardStep } from './student-profile-form/StudentDetailsSection';

const DRAFT_STORAGE_KEY = 'growx_family_profile_draft_v2';
const STEP_STORAGE_KEY = 'growx_family_profile_step_v2';

interface SubmittedProfileConfirmation {
  familyId: string;
  registeredName: string;
  registeredWhatsapp: string;
  registeredEmail: string;
  studentCount: number;
  syncedToGoogleSheets: boolean;
}

function loadInitialDraft(): FamilyProfileDraft {
  const fresh = createInitialFamilyProfileDraft();
  let draft = fresh;

  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem(DRAFT_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<FamilyProfileDraft>;
        draft = {
          ...fresh,
          ...parsed,
          alternateContact1: {
            ...fresh.alternateContact1,
            ...(parsed.alternateContact1 || {}),
          },
          alternateContact2: {
            ...fresh.alternateContact2,
            ...(parsed.alternateContact2 || {}),
          },
          students:
            Array.isArray(parsed.students) && parsed.students.length > 0
              ? parsed.students.map((s, idx) => ({
                  ...createEmptyStudent(idx + 1),
                  ...s,
                }))
              : fresh.students,
        };
      }
    } catch {
      draft = fresh;
    }

    draft = applyQueryParamsToDraft(draft, window.location.search);
  }

  return draft;
}

function loadInitialStep(): number {
  if (typeof window === 'undefined') return 1;
  try {
    const raw = window.localStorage.getItem(STEP_STORAGE_KEY);
    const num = Number(raw);
    if (num >= 1 && num <= TOTAL_FORM_STEPS) return num;
  } catch {
    // Ignore storage read issues
  }
  return 1;
}

export const FamilyProfileFormPage: React.FC = () => {
  const [draft, setDraft] = useState<FamilyProfileDraft>(loadInitialDraft);
  const [currentStep, setCurrentStep] = useState<number>(loadInitialStep);
  const [expandedStudentIdx, setExpandedStudentIdx] = useState<number>(0);
  const [showSecondAlternate, setShowSecondAlternate] = useState<boolean>(() =>
    Boolean(
      draft.alternateContact2.name.trim() ||
        draft.alternateContact2.mobile.trim(),
    ),
  );
  const [errors, setErrors] = useState<ValidationErrorMap>({});
  const [stepBannerError, setStepBannerError] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submittedConfirmation, setSubmittedConfirmation] =
    useState<SubmittedProfileConfirmation | null>(null);
  const [studentImgFailed, setStudentImgFailed] = useState<boolean>(false);
  const [draftSavedAt, setDraftSavedAt] = useState<string>('');

  const cardTopRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.title = 'GrowX Family & Student Profile Form — Wavorz Services';
  }, []);

  // Auto-save draft to localStorage
  useEffect(() => {
    if (submittedConfirmation) return;
    try {
      window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
      window.localStorage.setItem(STEP_STORAGE_KEY, String(currentStep));
      setDraftSavedAt('Auto-saved');
    } catch {
      // Ignore storage quota errors
    }
  }, [draft, currentStep, submittedConfirmation]);

  const scrollToFormTop = () => {
    cardTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const clearErrorKey = (key: string) => {
    setErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    if (stepBannerError) setStepBannerError('');
  };

  const updateField = <K extends keyof FamilyProfileDraft>(
    field: K,
    value: FamilyProfileDraft[K],
  ) => {
    setDraft((prev) => ({ ...prev, [field]: value }));
    clearErrorKey(field as string);
  };

  const toggleDraftArray = (
    field:
      | 'affectedMembers'
      | 'disabilityTypes'
      | 'communicationMediums'
      | 'updateTypes',
    option: string,
  ) => {
    setDraft((prev) => {
      const list = prev[field];
      const nextList = list.includes(option)
        ? list.filter((item) => item !== option)
        : [...list, option];
      return { ...prev, [field]: nextList };
    });
    clearErrorKey(field);
  };

  const updateAlternateContact = (
    slot: 'alternateContact1' | 'alternateContact2',
    field: 'name' | 'relation' | 'mobile' | 'whatsappAvailable',
    value: string,
  ) => {
    setDraft((prev) => ({
      ...prev,
      [slot]: { ...prev[slot], [field]: value },
    }));
    if (field === 'mobile') {
      clearErrorKey(slot === 'alternateContact1' ? 'alt1Mobile' : 'alt2Mobile');
    }
  };

  const updateStudentField = <K extends keyof StudentProfileEntry>(
    idx: number,
    field: K,
    value: StudentProfileEntry[K],
  ) => {
    setDraft((prev) => {
      const nextStudents = prev.students.map((s, i) => {
        if (i !== idx) return s;
        const updated = { ...s, [field]: value };
        if (field === 'currentEducation') {
          const cfg = getEducationFieldConfig(String(value));
          if (!cfg.showStream) updated.class11Or12Stream = '';
          if (!cfg.showCourseName) updated.collegeCourseName = '';
          if (!cfg.showYearOrSemester) updated.currentYearOrSemester = '';
          if (!cfg.showInstitution) updated.institutionName = '';
          if (!cfg.showBoardOrUniversity) updated.boardOrUniversity = '';
          if (!cfg.showPassingYear) updated.expectedPassingYear = '';
        }
        if (
          field === 'speaksEnglishFluently' &&
          !needsEnglishLearningQuestion(String(value))
        ) {
          updated.wantsToLearnEnglish = '';
        }
        return updated;
      });
      return { ...prev, students: nextStudents };
    });
    clearErrorKey(`student_${idx}_${String(field)}`);
    if (field === 'currentEducation') {
      clearErrorKey(`student_${idx}_class11Or12Stream`);
    }
    if (field === 'speaksEnglishFluently') {
      clearErrorKey(`student_${idx}_wantsToLearnEnglish`);
    }
  };

  const toggleStudentArray = (
    idx: number,
    field: 'infoTypes' | 'skillsToLearn',
    option: string,
  ) => {
    setDraft((prev) => {
      const nextStudents = prev.students.map((s, i) => {
        if (i !== idx) return s;
        const list = s[field];
        const nextList = list.includes(option)
          ? list.filter((item) => item !== option)
          : [...list, option];
        return { ...s, [field]: nextList };
      });
      return { ...prev, students: nextStudents };
    });
    clearErrorKey(`student_${idx}_${field}`);
  };

  const handleAddStudent = () => {
    const nextIdx = draft.students.length;
    setDraft((prev) => ({
      ...prev,
      students: [...prev.students, createEmptyStudent(nextIdx + 1)],
    }));
    setExpandedStudentIdx(nextIdx);
  };

  const handleRemoveStudent = (idx: number) => {
    if (draft.students.length <= 1) return;
    setDraft((prev) => ({
      ...prev,
      students: prev.students.filter((_, i) => i !== idx),
    }));
    setExpandedStudentIdx((prevIdx) =>
      prevIdx >= idx ? Math.max(0, prevIdx - 1) : prevIdx,
    );
    setErrors({});
  };

  const handleNextStep = () => {
    const validation = validateStep(currentStep, draft);
    if (!validation.valid) {
      setErrors(validation.errors);
      setStepBannerError(
        'Kripya aage badhne se pehle highlight ki gayi zaroori details sahi se fill karein.',
      );

      if (currentStep === 3) {
        const firstStudentErr = Object.keys(validation.errors).find((k) =>
          k.startsWith('student_'),
        );
        if (firstStudentErr) {
          const parsedIdx = Number(firstStudentErr.split('_')[1]);
          if (!Number.isNaN(parsedIdx)) {
            setExpandedStudentIdx(parsedIdx);
          }
        }
      }
      scrollToFormTop();
      return;
    }

    setErrors({});
    setStepBannerError('');
    setCurrentStep((prev) => Math.min(TOTAL_FORM_STEPS, prev + 1));
    scrollToFormTop();
  };

  const handlePrevStep = () => {
    setErrors({});
    setStepBannerError('');
    setCurrentStep((prev) => Math.max(1, prev - 1));
    scrollToFormTop();
  };

  const handleJumpToStep = (targetStep: number) => {
    if (targetStep === currentStep) return;
    if (targetStep < currentStep) {
      setErrors({});
      setStepBannerError('');
      setCurrentStep(targetStep);
      scrollToFormTop();
      return;
    }
    const validation = validateStep(currentStep, draft);
    if (!validation.valid) {
      setErrors(validation.errors);
      setStepBannerError(
        'Agle step par jaane se pehle is step ki zaroori details complete karein.',
      );
      return;
    }
    setErrors({});
    setStepBannerError('');
    setCurrentStep(targetStep);
    scrollToFormTop();
  };

  const handleResetDraft = () => {
    try {
      window.localStorage.removeItem(DRAFT_STORAGE_KEY);
      window.localStorage.removeItem(STEP_STORAGE_KEY);
    } catch {
      // Ignore storage error
    }
    const resetDraft = applyQueryParamsToDraft(
      createInitialFamilyProfileDraft(),
      typeof window !== 'undefined' ? window.location.search : '',
    );
    setDraft(resetDraft);
    setCurrentStep(1);
    setExpandedStudentIdx(0);
    setShowSecondAlternate(false);
    setErrors({});
    setStepBannerError('');
    scrollToFormTop();
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) return;

    const fullCheck = validateAllSteps(draft);
    if (!fullCheck.valid) {
      setErrors(fullCheck.errors);
      setStepBannerError(
        'Kuch zaroori fields incomplete hain. Kripya neeche highlight ki gayi details check karein.',
      );
      if (
        fullCheck.firstInvalidStep &&
        fullCheck.firstInvalidStep !== currentStep
      ) {
        setCurrentStep(fullCheck.firstInvalidStep);
      }
      scrollToFormTop();
      return;
    }

    setErrors({});
    setStepBannerError('');
    setIsSubmitting(true);

    try {
      const payload = buildFamilySheetPayload(draft);
      const urlParams =
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search)
          : new URLSearchParams();
      const profileToken = urlParams.get('profile_token')?.trim() || '';
      const memberIdParam = urlParams.get('member_id')?.trim() || '';

      const apiRes = await fetch('/api/family-profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          ...(profileToken ? { profile_token: profileToken } : {}),
          ...(memberIdParam ? { member_id: memberIdParam } : {}),
        }),
      });
      const apiJson = (await apiRes.json()) as {
        success?: boolean;
        familyId?: string;
        syncedToGoogleSheets?: boolean;
        message?: string;
      };
      if (!apiRes.ok || !apiJson.success || !apiJson.familyId) {
        throw new Error(
          apiJson.message ||
            'Profile save karne mein error aaya. Kripya dobara try karein.',
        );
      }
      const familyId = apiJson.familyId;
      const syncedToGoogleSheets = Boolean(apiJson.syncedToGoogleSheets);

      try {
        window.localStorage.removeItem(DRAFT_STORAGE_KEY);
        window.localStorage.removeItem(STEP_STORAGE_KEY);
      } catch {
        // Ignore storage error
      }

      setSubmittedConfirmation({
        familyId,
        registeredName: payload.families.registeredName,
        registeredWhatsapp: payload.families.registeredWhatsapp,
        registeredEmail: payload.families.registeredEmail || '',
        studentCount: payload.studentProfiles.length,
        syncedToGoogleSheets,
      });
      scrollToFormTop();
    } catch (err) {
      setStepBannerError(
        err instanceof Error
          ? err.message
          : 'Network error aaya hai. Kripya apna internet check karein aur dobara submit karein.',
      );
      scrollToFormTop();
    } finally {
      setIsSubmitting(false);
    }
  };

  const dynamicDisabilityMembers = useMemo(() => {
    const studentLabels = draft.students.map((s, idx) =>
      s.fullName.trim()
        ? `Student ${idx + 1} (${s.fullName.trim()})`
        : `Student ${idx + 1}`,
    );
    return [...studentLabels, ...DISABILITY_STATIC_MEMBERS];
  }, [draft.students]);

  const activeStepMeta = PROFILE_FORM_STEPS[currentStep - 1];
  const progressPercent = Math.round((currentStep / TOTAL_FORM_STEPS) * 100);

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-gradient-to-b from-[#F5F3FF] via-[#FAF6FF] to-[#EFE8FF] py-5 sm:py-8 px-3 sm:px-6">
      {/* Subtle GrowX Lavender Ambient Glows */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -top-24 -left-24 h-80 w-80 rounded-full bg-[#DDD6FE]/60 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed bottom-0 -right-24 h-96 w-96 rounded-full bg-[#C4B5FD]/45 blur-3xl"
      />

      <main className="relative z-10 mx-auto w-full max-w-[760px]">
        {/* Top Brand Bar above Card */}
        <div
          ref={cardTopRef}
          className="mb-4 flex flex-wrap items-center justify-between gap-2 px-1"
        >
          <div className="flex items-center gap-3">
            <img
              src={SITE_CONFIG.assets.logo}
              alt="GrowX by Wavorz Services"
              width={600}
              height={200}
              fetchPriority="high"
              decoding="async"
              className="h-9 sm:h-11 w-auto object-contain select-none"
              referrerPolicy="no-referrer"
            />
            <span className="hidden sm:inline text-xs font-semibold text-[#2D1B69]/75 border-l border-[#DDD6FE] pl-3">
              Learn • Apply • Earn • Grow
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs sm:text-[13px] font-semibold text-[#6D28D9]">
            <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Estimated time: 4–5 minutes</span>
          </div>
        </div>

        {/* Main Card — Matches GrowX Signup Popup Visual Design */}
        <div className="rounded-[24px] sm:rounded-[28px] bg-[#FAF6FF] border border-[#DDD6FE] shadow-[0_28px_72px_-18px_rgba(45,27,105,0.24)] overflow-hidden">
          {/* SIGNUP-POPUP STYLE LAVENDER HEADER */}
          <header className="relative overflow-hidden bg-gradient-to-br from-[#F4EBFF] via-[#E9DAFE] to-[#DEC7FD] pt-4 sm:pt-5 px-4 sm:px-7 pb-0">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-12 -left-10 h-44 w-44 rounded-full bg-white/45 blur-2xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-10 right-6 h-40 w-40 rounded-full bg-[#C4B5FD]/40 blur-2xl"
            />

            <div className="relative z-10 grid grid-cols-12 items-end gap-2 sm:gap-4">
              {/* Left: Smiling Thumbs-Up Student Image */}
              <div className="col-span-4 flex items-end justify-start">
                {!studentImgFailed ? (
                  <img
                    src={SITE_CONFIG.assets.popupStudent}
                    alt="Smiling Indian student in purple hoodie giving a thumbs up"
                    width={540}
                    height={360}
                    fetchPriority="high"
                    decoding="async"
                    className="w-full max-w-[140px] sm:max-w-[215px] -ml-1 h-auto object-contain object-bottom select-none drop-shadow-[0_10px_20px_rgba(45,27,105,0.16)]"
                    referrerPolicy="no-referrer"
                    onError={() => setStudentImgFailed(true)}
                  />
                ) : (
                  <div className="h-28 sm:h-36 w-full flex items-center justify-center text-[#6D28D9]">
                    <GraduationCap className="w-12 h-12" aria-hidden="true" />
                  </div>
                )}
              </div>

              {/* Right: Heading + Pill Badge + Subtitle */}
              <div className="col-span-8 flex flex-col items-start sm:items-center text-left sm:text-center pb-5 sm:pb-6 pt-1 sm:pt-3">
                <div className="flex items-center gap-1.5 sm:gap-2">
                  <CheckSpeechBubbleIcon className="w-6 h-6 sm:w-8 sm:h-8 text-[#6D28D9] shrink-0" />
                  <h1 className="text-[1.15rem] sm:text-[1.85rem] font-extrabold leading-tight tracking-tight text-[#2D1B69]">
                    Family &amp; Student Profile
                  </h1>
                </div>

                <div className="mt-1.5 sm:mt-2 flex items-center gap-1.5 sm:gap-2">
                  <span className="inline-flex items-center justify-center rounded-full bg-gradient-to-r from-[#6D28D9] to-[#9333EA] px-4 sm:px-6 py-0.5 sm:py-1 text-[0.88rem] sm:text-[1.15rem] font-extrabold leading-tight text-white shadow-[0_10px_22px_-6px_rgba(109,40,217,0.52)]">
                    GrowX Profile Form
                  </span>
                  <AccentRaysIcon className="w-4 h-5 sm:w-5 sm:h-6 text-[#6D28D9] shrink-0" />
                </div>

                <p className="mt-2 text-[12.5px] sm:text-[14px] font-medium leading-snug text-[#2D1B69]/85 max-w-[400px]">
                  Scholarships, government schemes, free courses aur jobs ki
                  sahi updates ke liye apni family details share karein.
                </p>
              </div>
            </div>
          </header>

          {/* WHITE FORM BODY / POST-SUBMIT CONFIRMATION */}
          <div className="relative z-10 -mt-2 rounded-t-[24px] bg-white px-4 sm:px-8 pt-5 sm:pt-7 pb-7 sm:pb-8 shadow-[0_-10px_28px_-14px_rgba(109,40,217,0.16)]">
            {submittedConfirmation ? (
              /* INLINE POST-SUBMIT PROFILE COMPLETION CONFIRMATION (GrowX Brand Purple — Distinct from Payment Thank You Page) */
              <section
                aria-live="polite"
                className="py-4 sm:py-6 flex flex-col items-center text-center space-y-5"
              >
                <span className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-[#F3E8FF] to-[#EDE9FE] border border-[#DDD6FE] text-[#6D28D9] shadow-[0_8px_20px_-6px_rgba(109,40,217,0.28)]">
                  <CheckCircle2
                    className="w-9 h-9"
                    strokeWidth={2.2}
                    aria-hidden="true"
                  />
                </span>

                <div className="space-y-2 max-w-xl">
                  <p className="text-sm font-bold text-[#6D28D9]">
                    All Set • Profile Successfully Saved
                  </p>
                  <h2 className="text-2xl sm:text-3xl font-extrabold text-[#2D1B69] tracking-tight">
                    Profile Complete Ho Gaya, {submittedConfirmation.registeredName}!
                  </h2>
                  <p className="text-[15px] sm:text-base leading-relaxed text-[#2D1B69]/90">
                    Aapka GrowX Family &amp; Student Profile successfully save
                    ho gaya hai! Ab aap yeh page safely close/exit kar sakte
                    hain. Aapko aur aapke family students ko ab aapki profile
                    aur interests ke according WhatsApp aur Email par relevant
                    scholarships, courses aur opportunities ki personalised
                    notifications milni shuru ho jayengi.
                  </p>
                </div>

                {/* Short Welcome Email Inbox & Spam Check Reminder */}
                <div className="w-full max-w-xl rounded-2xl bg-[#FAF5FF] border border-[#DDD6FE] p-4 sm:p-5 text-left space-y-2">
                  <div className="flex items-center gap-2.5 text-sm sm:text-[15px] font-extrabold text-[#2D1B69]">
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#EDE9FE] text-[#6D28D9] shrink-0">
                      <Mail className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <span>Check Your Welcome Email Now</span>
                  </div>
                  <p className="text-xs sm:text-[13.5px] leading-relaxed text-[#2D1B69]/85">
                    Aapke registered email
                    {submittedConfirmation.registeredEmail ? (
                      <>
                        {' '}
                        (
                        <strong className="text-[#6D28D9] break-all">
                          {submittedConfirmation.registeredEmail}
                        </strong>
                        )
                      </>
                    ) : null}{' '}
                    par GrowX ki taraf se <strong>Welcome Email</strong> aayega.
                    Kripya abhi apna email check karein —{' '}
                    <strong className="text-[#2D1B69]">All Inboxes</strong> aur{' '}
                    <strong className="text-[#2D1B69]">Spam folder</strong> dono
                    check karein. Agar email Spam mein aaya ho, toh usse{' '}
                    <strong className="text-[#6D28D9]">
                      &ldquo;Report as Not Spam&rdquo;
                    </strong>{' '}
                    zaroor karein taaki future mein GrowX ki saari emails seedha
                    aapke Primary Inbox mein aayein aur aap unka easily access
                    le sakein.
                  </p>
                </div>

                {/* Clean Member Summary Card (Internal Family ID kept strictly backend/CRM-only) */}
                <div className="w-full max-w-xl rounded-2xl bg-[#F5F3FF] border border-[#DDD6FE] p-5">
                  <div className="grid grid-cols-2 gap-3 text-xs sm:text-[13.5px] text-[#2D1B69]/80">
                    <div>
                      <span className="block text-[#6D28D9] font-semibold">
                        Registered WhatsApp
                      </span>
                      <span className="mt-0.5 block font-bold text-[#2D1B69]">
                        +91 {submittedConfirmation.registeredWhatsapp}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[#6D28D9] font-semibold">
                        Students Added
                      </span>
                      <span className="mt-0.5 block font-bold text-[#2D1B69]">
                        {submittedConfirmation.studentCount}{' '}
                        {submittedConfirmation.studentCount === 1
                          ? 'Student'
                          : 'Students'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Support email ONLY (no phone number) */}
                <p className="pt-1 text-xs sm:text-sm text-[#2D1B69]/75">
                  Need help? Email us at{' '}
                  <a
                    href="mailto:team@wavorzservices.com"
                    className="font-semibold text-[#6D28D9] hover:underline"
                  >
                    team@wavorzservices.com
                  </a>
                </p>
              </section>
            ) : (
              /* STREAMLINED 5-STEP FORM */
              <form onSubmit={handleSubmit} noValidate className="space-y-6">
                {/* Step Progress Bar */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-[13.5px]">
                    <span className="font-extrabold text-[#2D1B69]">
                      Step {currentStep} of {TOTAL_FORM_STEPS} —{' '}
                      {activeStepMeta.shortTitle}
                    </span>
                    <div className="flex items-center gap-3">
                      {draftSavedAt && (
                        <span className="text-xs font-medium text-[#6D28D9]">
                          Draft {draftSavedAt.toLowerCase()}
                        </span>
                      )}
                      <span className="font-bold text-[#6D28D9] tabular-nums">
                        {progressPercent}%
                      </span>
                    </div>
                  </div>

                  <div
                    className="h-2.5 w-full rounded-full bg-[#EDE9FE] overflow-hidden"
                    role="progressbar"
                    aria-valuenow={progressPercent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`Form progress: Step ${currentStep} of ${TOTAL_FORM_STEPS}`}
                  >
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#6D28D9] to-[#9333EA] transition-all duration-300"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>

                  {/* 5 Clean Clickable Step Indicators */}
                  <nav
                    aria-label="Form steps"
                    className="grid grid-cols-5 gap-1.5 pt-1"
                  >
                    {PROFILE_FORM_STEPS.map((s) => {
                      const isActive = s.step === currentStep;
                      const isCompleted = s.step < currentStep;
                      return (
                        <button
                          key={s.step}
                          type="button"
                          onClick={() => handleJumpToStep(s.step)}
                          aria-current={isActive ? 'step' : undefined}
                          className={`flex flex-col items-center justify-center rounded-xl py-1.5 px-1 text-center transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D28D9] ${
                            isActive
                              ? 'bg-[#EFE6FF] text-[#6D28D9] ring-1 ring-[#6D28D9]'
                              : isCompleted
                                ? 'bg-[#F5F3FF] text-[#2D1B69] hover:bg-[#EFE6FF]'
                                : 'bg-transparent text-[#2D1B69]/55 hover:bg-[#FAF7FF]'
                          }`}
                        >
                          <span
                            className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold mb-0.5 ${
                              isActive
                                ? 'bg-gradient-to-r from-[#6D28D9] to-[#9333EA] text-white'
                                : isCompleted
                                  ? 'bg-[#6D28D9] text-white'
                                  : 'bg-[#EDE9FE] text-[#6D28D9]'
                            }`}
                          >
                            {isCompleted ? (
                              <Check className="w-3 h-3" strokeWidth={3} />
                            ) : (
                              s.step
                            )}
                          </span>
                          <span className="text-[11px] sm:text-xs font-bold leading-none truncate w-full">
                            {s.shortTitle}
                          </span>
                        </button>
                      );
                    })}
                  </nav>
                </div>

                {/* Active Section Heading */}
                <div className="border-b border-[#EDE9FE] pb-3">
                  <h2 className="text-lg sm:text-[1.35rem] font-extrabold text-[#2D1B69] leading-snug">
                    {activeStepMeta.sectionTitle}
                  </h2>
                  <p className="mt-0.5 text-[13.5px] sm:text-[14.5px] text-[#2D1B69]/75">
                    {activeStepMeta.subtitle}
                  </p>
                </div>

                {/* Validation Error Banner */}
                {stepBannerError && (
                  <div
                    role="alert"
                    className="rounded-2xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 flex items-start gap-2.5 text-[13.5px] sm:text-sm font-medium text-[#DC2626]"
                  >
                    <AlertCircle
                      className="w-5 h-5 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>{stepBannerError}</span>
                  </div>
                )}

                {/* ======================================================
                    STEP 1: Family & Location Details
                    ====================================================== */}
                {currentStep === 1 && (
                  <div className="space-y-5">
                    <InfoBanner>
                      <strong className="font-bold text-[#2D1B69]">
                        Welcome to GrowX!
                      </strong>{' '}
                      Is simple form ko fill karne se humein aapki family ke
                      students ke baare mein samajhne mein help milegi, taaki
                      hum aapko scholarships, government schemes, free courses,
                      internships aur jobs ki bilkul relevant updates bhej
                      sakein.
                    </InfoBanner>

                    <FieldShell
                      questionNumber={1}
                      label="Yeh form kaun fill kar raha hai?"
                      required
                      error={errors.filledBy}
                    >
                      <RadioOptionGrid
                        name="filledBy"
                        options={FORM_FILLER_OPTIONS}
                        value={draft.filledBy}
                        onChange={(v) => updateField('filledBy', v)}
                        hasError={Boolean(errors.filledBy)}
                      />
                    </FieldShell>

                    <FieldShell
                      id="q2-registeredName"
                      questionNumber={2}
                      label="GrowX account par registered naam"
                      required
                      error={errors.registeredName}
                    >
                      <LavenderInput
                        id="q2-registeredName"
                        type="text"
                        autoComplete="name"
                        value={draft.registeredName}
                        onValueChange={(v) => updateField('registeredName', v)}
                        placeholder="Apna registered poora naam enter karein"
                        icon={<User className="w-5 h-5" aria-hidden="true" />}
                        hasError={Boolean(errors.registeredName)}
                      />
                    </FieldShell>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <FieldShell
                        id="q3-registeredWhatsapp"
                        questionNumber={3}
                        label="Registered WhatsApp number"
                        required
                        error={errors.registeredWhatsapp}
                      >
                        <LavenderInput
                          id="q3-registeredWhatsapp"
                          type="tel"
                          inputMode="numeric"
                          maxLength={10}
                          value={draft.registeredWhatsapp}
                          onValueChange={(v) =>
                            updateField(
                              'registeredWhatsapp',
                              sanitizeTenDigitMobileInput(v),
                            )
                          }
                          placeholder="10-digit WhatsApp number"
                          icon={<WhatsAppOutlineIcon className="w-5 h-5" />}
                          hasError={Boolean(errors.registeredWhatsapp)}
                        />
                      </FieldShell>

                      <FieldShell
                        id="q4-registeredEmail"
                        questionNumber={4}
                        label="Registered Email ID (Optional)"
                        error={errors.registeredEmail}
                      >
                        <LavenderInput
                          id="q4-registeredEmail"
                          type="email"
                          autoComplete="email"
                          value={draft.registeredEmail}
                          onValueChange={(v) =>
                            updateField('registeredEmail', v.replace(/\s+/g, ''))
                          }
                          placeholder="name@example.com"
                          icon={<Mail className="w-5 h-5" aria-hidden="true" />}
                          hasError={Boolean(errors.registeredEmail)}
                        />
                      </FieldShell>
                    </div>

                    <FieldShell
                      questionNumber={5}
                      label="Aapki family mein total kitne students hain?"
                      required
                      helperText="Un sabhi students ko count karein jo school, college, ITI ya kisi course mein padh rahe hain."
                      error={errors.totalStudents}
                    >
                      <RadioOptionGrid
                        name="totalStudents"
                        options={TOTAL_STUDENTS_OPTIONS}
                        value={draft.totalStudents}
                        onChange={(v) => updateField('totalStudents', v)}
                        hasError={Boolean(errors.totalStudents)}
                        columnsClass="grid-cols-2 sm:grid-cols-3"
                      />
                    </FieldShell>

                    <div className="rounded-2xl bg-[#FAF7FF] border border-[#DDD6FE] p-4 sm:p-5 space-y-4">
                      <div className="flex items-center gap-2 text-[15px] font-extrabold text-[#2D1B69]">
                        <MapPin
                          className="w-5 h-5 text-[#6D28D9] shrink-0"
                          aria-hidden="true"
                        />
                        <span>
                          <span className="text-[#6D28D9] mr-1">6.</span>
                          Family kis location mein rehti hai?{' '}
                          <span className="text-[#DC2626]" aria-hidden="true">
                            *
                          </span>
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <FieldShell
                          id="q6-stateUt"
                          label="State / UT"
                          required
                          error={errors.stateUt}
                        >
                          <LavenderSelect
                            id="q6-stateUt"
                            value={draft.stateUt}
                            onValueChange={(v) => updateField('stateUt', v)}
                            placeholder="Apna State / UT select karein"
                            options={INDIAN_STATES_AND_UTS}
                            hasError={Boolean(errors.stateUt)}
                          />
                        </FieldShell>

                        <FieldShell
                          id="q6-district"
                          label="District"
                          required
                          error={errors.district}
                        >
                          <LavenderInput
                            id="q6-district"
                            type="text"
                            value={draft.district}
                            onValueChange={(v) => updateField('district', v)}
                            placeholder="Apna District enter karein"
                            hasError={Boolean(errors.district)}
                          />
                        </FieldShell>

                        <FieldShell
                          id="q6-city"
                          label="City / Town / Village"
                          required
                          error={errors.cityTownVillage}
                        >
                          <LavenderInput
                            id="q6-city"
                            type="text"
                            value={draft.cityTownVillage}
                            onValueChange={(v) =>
                              updateField('cityTownVillage', v)
                            }
                            placeholder="Apna City / Town / Village enter karein"
                            hasError={Boolean(errors.cityTownVillage)}
                          />
                        </FieldShell>

                        <FieldShell
                          id="q6-pinCode"
                          label="PIN Code"
                          required
                          error={errors.pinCode}
                        >
                          <LavenderInput
                            id="q6-pinCode"
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            value={draft.pinCode}
                            onValueChange={(v) =>
                              updateField(
                                'pinCode',
                                v.replace(/\D/g, '').slice(0, 6),
                              )
                            }
                            placeholder="6-digit PIN Code"
                            hasError={Boolean(errors.pinCode)}
                          />
                        </FieldShell>
                      </div>
                    </div>
                  </div>
                )}

                {/* ======================================================
                    STEP 2: Preferred & Alternate Contact (Clean, No Repetition!)
                    ====================================================== */}
                {currentStep === 2 && (
                  <div className="space-y-6">
                    {/* Primary Contact Preference */}
                    <div className="rounded-2xl bg-[#FAF7FF] border border-[#DDD6FE] p-4 sm:p-5 space-y-5">
                      <FieldShell
                        questionNumber={7}
                        label="GrowX ki important updates ke liye kisse contact karna best rahega?"
                        required
                        error={errors.primaryContactPerson}
                      >
                        <RadioOptionGrid
                          name="primaryContactPerson"
                          options={PRIMARY_CONTACT_PERSON_OPTIONS}
                          value={draft.primaryContactPerson}
                          onChange={(v) =>
                            updateField('primaryContactPerson', v)
                          }
                          hasError={Boolean(errors.primaryContactPerson)}
                          columnsClass="grid-cols-2 sm:grid-cols-3"
                        />
                      </FieldShell>

                      <FieldShell
                        questionNumber={8}
                        label="Contact karne ka suitable time kya rahega?"
                        required
                        error={errors.suitableContactTime}
                      >
                        <RadioOptionGrid
                          name="suitableContactTime"
                          options={SUITABLE_CONTACT_TIME_OPTIONS}
                          value={draft.suitableContactTime}
                          onChange={(v) =>
                            updateField('suitableContactTime', v)
                          }
                          hasError={Boolean(errors.suitableContactTime)}
                          columnsClass="grid-cols-2 sm:grid-cols-4"
                        />
                      </FieldShell>
                    </div>

                    {/* Alternate Contact 1 (Optional) */}
                    <div className="rounded-2xl bg-[#FAF7FF] border border-[#DDD6FE] p-4 sm:p-5 space-y-4">
                      <div>
                        <h3 className="text-base font-extrabold text-[#2D1B69]">
                          Alternate Family Number (Optional)
                        </h3>
                        <p className="mt-0.5 text-[13px] text-[#2D1B69]/75">
                          Backup ke liye Father, Mother, Brother, Sister ya
                          Guardian ka number yahan add kar sakte hain.
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <FieldShell
                          id="alt1-name"
                          label="Contact person ka naam"
                        >
                          <LavenderInput
                            id="alt1-name"
                            type="text"
                            value={draft.alternateContact1.name}
                            onValueChange={(v) =>
                              updateAlternateContact(
                                'alternateContact1',
                                'name',
                                v,
                              )
                            }
                            placeholder="Family member ka naam"
                            icon={
                              <User className="w-5 h-5" aria-hidden="true" />
                            }
                          />
                        </FieldShell>

                        <FieldShell
                          id="alt1-relation"
                          label="Yeh alternate number kiska hai?"
                        >
                          <LavenderSelect
                            id="alt1-relation"
                            value={draft.alternateContact1.relation}
                            onValueChange={(v) =>
                              updateAlternateContact(
                                'alternateContact1',
                                'relation',
                                v,
                              )
                            }
                            placeholder="Relation select karein"
                            options={ALTERNATE_RELATION_OPTIONS}
                          />
                        </FieldShell>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                        <FieldShell
                          id="alt1-mobile"
                          label="Alternate mobile number"
                          error={errors.alt1Mobile}
                        >
                          <LavenderInput
                            id="alt1-mobile"
                            type="tel"
                            inputMode="numeric"
                            maxLength={10}
                            value={draft.alternateContact1.mobile}
                            onValueChange={(v) =>
                              updateAlternateContact(
                                'alternateContact1',
                                'mobile',
                                sanitizeTenDigitMobileInput(v),
                              )
                            }
                            placeholder="10-digit mobile number"
                            icon={
                              <Phone className="w-5 h-5" aria-hidden="true" />
                            }
                            hasError={Boolean(errors.alt1Mobile)}
                          />
                        </FieldShell>

                        <FieldShell label="Kya is number par WhatsApp hai?">
                          <RadioOptionGrid
                            name="alt1Whatsapp"
                            options={YES_NO_OPTIONS}
                            value={draft.alternateContact1.whatsappAvailable}
                            onChange={(v) =>
                              updateAlternateContact(
                                'alternateContact1',
                                'whatsappAvailable',
                                v,
                              )
                            }
                            columnsClass="grid-cols-2"
                          />
                        </FieldShell>
                      </div>
                    </div>

                    {/* Optional Expandable 2nd Alternate Contact */}
                    {!showSecondAlternate ? (
                      <button
                        type="button"
                        onClick={() => setShowSecondAlternate(true)}
                        className="inline-flex items-center gap-2 rounded-full border border-[#DDD6FE] bg-[#FAF7FF] px-4 py-2 text-sm font-bold text-[#6D28D9] hover:border-[#6D28D9] hover:bg-[#EFE6FF] transition-colors cursor-pointer"
                      >
                        <PlusCircle className="w-4 h-4" aria-hidden="true" />
                        <span>+ Ek aur Alternate Number add karein (Optional)</span>
                      </button>
                    ) : (
                      <div className="rounded-2xl bg-[#FAF7FF] border border-[#DDD6FE] p-4 sm:p-5 space-y-4">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-base font-extrabold text-[#2D1B69]">
                            Alternate Contact 2 (Optional)
                          </h3>
                          <button
                            type="button"
                            onClick={() => {
                              setShowSecondAlternate(false);
                              setDraft((prev) => ({
                                ...prev,
                                alternateContact2: {
                                  name: '',
                                  relation: '',
                                  mobile: '',
                                  whatsappAvailable: '',
                                },
                              }));
                              clearErrorKey('alt2Mobile');
                            }}
                            className="text-xs font-semibold text-[#DC2626] hover:underline cursor-pointer"
                          >
                            Hide
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <FieldShell
                            id="alt2-name"
                            label="Contact person ka naam"
                          >
                            <LavenderInput
                              id="alt2-name"
                              type="text"
                              value={draft.alternateContact2.name}
                              onValueChange={(v) =>
                                updateAlternateContact(
                                  'alternateContact2',
                                  'name',
                                  v,
                                )
                              }
                              placeholder="Family member ka naam"
                              icon={
                                <User className="w-5 h-5" aria-hidden="true" />
                              }
                            />
                          </FieldShell>

                          <FieldShell id="alt2-relation" label="Relation">
                            <LavenderSelect
                              id="alt2-relation"
                              value={draft.alternateContact2.relation}
                              onValueChange={(v) =>
                                updateAlternateContact(
                                  'alternateContact2',
                                  'relation',
                                  v,
                                )
                              }
                              placeholder="Relation select karein"
                              options={ALTERNATE_RELATION_OPTIONS}
                            />
                          </FieldShell>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                          <FieldShell
                            id="alt2-mobile"
                            label="Alternate mobile number"
                            error={errors.alt2Mobile}
                          >
                            <LavenderInput
                              id="alt2-mobile"
                              type="tel"
                              inputMode="numeric"
                              maxLength={10}
                              value={draft.alternateContact2.mobile}
                              onValueChange={(v) =>
                                updateAlternateContact(
                                  'alternateContact2',
                                  'mobile',
                                  sanitizeTenDigitMobileInput(v),
                                )
                              }
                              placeholder="10-digit mobile number"
                              icon={
                                <Phone className="w-5 h-5" aria-hidden="true" />
                              }
                              hasError={Boolean(errors.alt2Mobile)}
                            />
                          </FieldShell>

                          <FieldShell label="Kya is number par WhatsApp hai?">
                            <RadioOptionGrid
                              name="alt2Whatsapp"
                              options={YES_NO_OPTIONS}
                              value={draft.alternateContact2.whatsappAvailable}
                              onChange={(v) =>
                                updateAlternateContact(
                                  'alternateContact2',
                                  'whatsappAvailable',
                                  v,
                                )
                              }
                              columnsClass="grid-cols-2"
                            />
                          </FieldShell>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* ======================================================
                    STEP 3: Repeatable Student Cards + Interests
                    ====================================================== */}
                {currentStep === 3 && (
                  <StudentCardStep
                    students={draft.students}
                    totalStudentsDeclared={draft.totalStudents}
                    expandedIndex={expandedStudentIdx}
                    onExpandIndex={setExpandedStudentIdx}
                    onUpdateStudent={updateStudentField}
                    onToggleStudentArray={toggleStudentArray}
                    onAddStudent={handleAddStudent}
                    onRemoveStudent={handleRemoveStudent}
                    onProceedToNextStep={handleNextStep}
                    errors={errors}
                  />
                )}

                {/* ======================================================
                    STEP 4: Special Support (Optional) & Preferences
                    ====================================================== */}
                {currentStep === 4 && (
                  <div className="space-y-6">
                    {/* Optional Disability / Divyangta Support Block */}
                    <div className="rounded-2xl bg-[#FAF7FF] border border-[#DDD6FE] p-4 sm:p-5 space-y-4">
                      <div className="flex items-start gap-2.5">
                        <HeartHandshake
                          className="w-5 h-5 text-[#6D28D9] shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <div>
                          <h3 className="text-base font-extrabold text-[#2D1B69]">
                            Special Support / Divyangta Schemes (Optional)
                          </h3>
                          <p className="mt-0.5 text-[13px] text-[#2D1B69]/75">
                            Yeh information sirf relevant scholarships aur
                            government support schemes batane ke liye hai. Koi
                            document upload nahi karna hai.
                          </p>
                        </div>
                      </div>

                      <FieldShell
                        label="Kya aapke ghar mein kisi student ya family member ko koi disability / divyangta hai?"
                        required
                        error={errors.hasDisability}
                      >
                        <RadioOptionGrid
                          name="hasDisability"
                          options={DISABILITY_PRESENCE_OPTIONS}
                          value={draft.hasDisability}
                          onChange={(v) => updateField('hasDisability', v)}
                          hasError={Boolean(errors.hasDisability)}
                          columnsClass="grid-cols-1 sm:grid-cols-3"
                        />
                      </FieldShell>

                      {draft.hasDisability === 'Haan' && (
                        <div className="pt-3 border-t border-[#EDE9FE] space-y-4">
                          <FieldShell
                            label="Kis family member ko disability hai?"
                            required
                            error={errors.affectedMembers}
                          >
                            <CheckboxOptionGrid
                              options={dynamicDisabilityMembers}
                              selectedValues={draft.affectedMembers}
                              onToggle={(opt) =>
                                toggleDraftArray('affectedMembers', opt)
                              }
                              hasError={Boolean(errors.affectedMembers)}
                            />
                          </FieldShell>

                          <FieldShell
                            id="dis-member-name"
                            label="Affected member ka naam (Optional)"
                          >
                            <LavenderInput
                              id="dis-member-name"
                              type="text"
                              value={draft.affectedMemberName}
                              onValueChange={(v) =>
                                updateField('affectedMemberName', v)
                              }
                              placeholder="Agar chahein toh naam enter karein"
                            />
                          </FieldShell>

                          <FieldShell
                            label="Kis tarah ki disability / difficulty hai?"
                            required
                            error={errors.disabilityTypes}
                          >
                            <CheckboxOptionGrid
                              options={DISABILITY_TYPE_OPTIONS}
                              selectedValues={draft.disabilityTypes}
                              onToggle={(opt) =>
                                toggleDraftArray('disabilityTypes', opt)
                              }
                              hasError={Boolean(errors.disabilityTypes)}
                            />
                          </FieldShell>

                          <FieldShell
                            label="Kya disability certificate ya UDID card available hai?"
                            required
                            error={errors.disabilityCertificateStatus}
                          >
                            <RadioOptionGrid
                              name="disabilityCertificateStatus"
                              options={DISABILITY_CERTIFICATE_OPTIONS}
                              value={draft.disabilityCertificateStatus}
                              onChange={(v) =>
                                updateField('disabilityCertificateStatus', v)
                              }
                              hasError={Boolean(
                                errors.disabilityCertificateStatus,
                              )}
                            />
                          </FieldShell>

                          <FieldShell
                            label="Kya aap disability-related scholarships aur government schemes ki updates chahenge?"
                            required
                            error={errors.wantsDisabilitySchemesInfo}
                          >
                            <RadioOptionGrid
                              name="wantsDisabilitySchemesInfo"
                              options={YES_NO_OPTIONS}
                              value={draft.wantsDisabilitySchemesInfo}
                              onChange={(v) =>
                                updateField('wantsDisabilitySchemesInfo', v)
                              }
                              hasError={Boolean(
                                errors.wantsDisabilitySchemesInfo,
                              )}
                              columnsClass="grid-cols-2"
                            />
                          </FieldShell>

                          <FieldShell
                            id="dis-assistance"
                            label="Koi special assistance chahiye? (Optional)"
                          >
                            <textarea
                              id="dis-assistance"
                              rows={2}
                              value={draft.specialAssistanceNote}
                              onChange={(e) =>
                                updateField(
                                  'specialAssistanceNote',
                                  e.target.value,
                                )
                              }
                              placeholder="Agar koi khaas guidance chahiye toh yahan likhein..."
                              className="w-full rounded-xl bg-[#F3EEFF] border border-[#B794F4]/75 px-3.5 py-2.5 text-[15px] text-[#2D1B69] placeholder:text-[#2D1B69]/50 focus:border-[#6D28D9] focus:ring-2 focus:ring-[#8B5CF6]/25 focus:outline-none"
                            />
                          </FieldShell>
                        </div>
                      )}
                    </div>

                    {/* Language & Communication Preferences */}
                    <div className="space-y-5">
                      <FieldShell
                        label="Aapko kis language mein updates samajhna easy lagta hai?"
                        required
                        error={errors.preferredLanguage}
                      >
                        <RadioOptionGrid
                          name="preferredLanguage"
                          options={LANGUAGE_PREFERENCE_OPTIONS}
                          value={draft.preferredLanguage}
                          onChange={(v) => updateField('preferredLanguage', v)}
                          hasError={Boolean(errors.preferredLanguage)}
                          columnsClass="grid-cols-2"
                        />
                      </FieldShell>

                      <FieldShell
                        label="Aap updates kis medium par receive karna chahenge?"
                        required
                        error={errors.communicationMediums}
                      >
                        <CheckboxOptionGrid
                          options={COMMUNICATION_MEDIUM_OPTIONS}
                          selectedValues={draft.communicationMediums}
                          onToggle={(opt) =>
                            toggleDraftArray('communicationMediums', opt)
                          }
                          hasError={Boolean(errors.communicationMediums)}
                          columnsClass="grid-cols-1 sm:grid-cols-3"
                        />
                      </FieldShell>

                      <FieldShell
                        label="Kis type ke updates receive karna chahenge?"
                        required
                        error={errors.updateTypes}
                      >
                        <CheckboxOptionGrid
                          options={UPDATE_TYPES_OPTIONS}
                          selectedValues={draft.updateTypes}
                          onToggle={(opt) =>
                            toggleDraftArray('updateTypes', opt)
                          }
                          hasError={Boolean(errors.updateTypes)}
                        />
                      </FieldShell>

                      <FieldShell
                        label="Aap kitni frequently updates receive karna chahenge?"
                        required
                        error={errors.updateFrequency}
                      >
                        <RadioOptionGrid
                          name="updateFrequency"
                          options={UPDATE_FREQUENCY_OPTIONS}
                          value={draft.updateFrequency}
                          onChange={(v) => updateField('updateFrequency', v)}
                          hasError={Boolean(errors.updateFrequency)}
                          columnsClass="grid-cols-1"
                        />
                      </FieldShell>

                      <FieldShell
                        label="Kya aap GrowX se new courses aur special offers ke updates bhi receive karna chahenge?"
                        required
                        error={errors.promotionalConsent}
                      >
                        <RadioOptionGrid
                          name="promotionalConsent"
                          options={YES_NO_OPTIONS}
                          value={draft.promotionalConsent}
                          onChange={(v) => updateField('promotionalConsent', v)}
                          hasError={Boolean(errors.promotionalConsent)}
                          columnsClass="grid-cols-2"
                        />
                      </FieldShell>
                    </div>
                  </div>
                )}

                {/* ======================================================
                    STEP 5: Quick Summary + ONE SINGLE CONSENT CHECKBOX
                    ====================================================== */}
                {currentStep === 5 && (
                  <div className="space-y-5">
                    {/* Quick Profile Summary */}
                    <div className="rounded-2xl bg-[#F5F3FF] border border-[#DDD6FE] p-4 sm:p-5 space-y-3">
                      <h3 className="text-sm sm:text-[15px] font-extrabold text-[#2D1B69]">
                        Aapki Profile Summary
                      </h3>
                      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13.5px]">
                        <div>
                          <dt className="text-[#6D28D9] font-semibold">
                            Registered Name
                          </dt>
                          <dd className="font-bold text-[#2D1B69]">
                            {draft.registeredName || '—'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[#6D28D9] font-semibold">
                            WhatsApp Number
                          </dt>
                          <dd className="font-bold text-[#2D1B69]">
                            +91 {draft.registeredWhatsapp || '—'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[#6D28D9] font-semibold">
                            Location
                          </dt>
                          <dd className="font-bold text-[#2D1B69]">
                            {[
                              draft.cityTownVillage,
                              draft.district,
                              draft.stateUt,
                              draft.pinCode,
                            ]
                              .filter(Boolean)
                              .join(', ') || '—'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[#6D28D9] font-semibold">
                            Students Added
                          </dt>
                          <dd className="font-bold text-[#2D1B69]">
                            {draft.students
                              .map((s, i) => s.fullName.trim() || `Student ${i + 1}`)
                              .join(', ')}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    {/* SINGLE UNIFIED CONSENT BOX (Only 1 Checkbox!) */}
                    <div className="rounded-2xl bg-[#FAF7FF] border border-[#DDD6FE] p-4 sm:p-5 space-y-3.5">
                      <div className="flex items-center gap-2 text-[#2D1B69]">
                        <ShieldCheck
                          className="w-5 h-5 text-[#6D28D9] shrink-0"
                          aria-hidden="true"
                        />
                        <h3 className="text-[15px] font-extrabold">
                          Confirmation &amp; Consent{' '}
                          <span className="text-[#DC2626]" aria-hidden="true">
                            *
                          </span>
                        </h3>
                      </div>

                      <p className="text-[13.5px] leading-relaxed text-[#2D1B69]/80">
                        Aapki details sirf relevant scholarships, courses,
                        government schemes aur career opportunities match karne
                        ke liye use ki jayengi aur safe rakhi jayengi.
                      </p>

                      <label className="flex items-start gap-3 rounded-xl bg-white border border-[#DDD6FE] p-3.5 cursor-pointer text-[14px] sm:text-[14.5px] leading-relaxed text-[#2D1B69] hover:border-[#6D28D9] transition-colors">
                        <input
                          id="single-consent-checkbox"
                          type="checkbox"
                          checked={draft.confirmSingleConsent}
                          onChange={(e) =>
                            updateField(
                              'confirmSingleConsent',
                              e.target.checked,
                            )
                          }
                          className="mt-1 h-4 w-4 rounded border-[#B794F4] accent-[#6D28D9] cursor-pointer shrink-0"
                        />
                        <span>
                          Main confirm karta/karti hoon ki upar di gayi family
                          aur student details sahi hain, aur maine GrowX ki{' '}
                          <a
                            href="https://wavorzservices.com/privacy-policy"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-bold text-[#6D28D9] underline underline-offset-2 hover:text-[#2D1B69]"
                          >
                            Privacy Policy
                          </a>{' '}
                          aur{' '}
                          <a
                            href="https://wavorzservices.com/terms-and-conditions"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-bold text-[#6D28D9] underline underline-offset-2 hover:text-[#2D1B69]"
                          >
                            Terms &amp; Conditions
                          </a>{' '}
                          padh kar samajh li hain.
                        </span>
                      </label>

                      {errors.confirmSingleConsent && (
                        <p
                          role="alert"
                          className="flex items-start gap-1.5 text-[13px] font-medium text-[#DC2626]"
                        >
                          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                          <span>{errors.confirmSingleConsent}</span>
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* Navigation Controls */}
                <div className="pt-4 border-t border-[#EDE9FE] flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-3">
                  <div className="flex items-center justify-between sm:justify-start gap-2.5">
                    {currentStep > 1 && (
                      <button
                        type="button"
                        onClick={handlePrevStep}
                        className="inline-flex items-center justify-center gap-2 rounded-full border border-[#DDD6FE] bg-white px-5 py-3 min-h-[46px] text-sm sm:text-[15px] font-bold text-[#2D1B69] hover:border-[#6D28D9] hover:text-[#6D28D9] transition-colors cursor-pointer"
                      >
                        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                        <span>Peechhe Jaayein</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handleResetDraft}
                      className="inline-flex items-center justify-center gap-1.5 rounded-full px-3.5 py-2.5 text-xs sm:text-[13px] font-semibold text-[#2D1B69]/65 hover:text-[#DC2626] transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Reset Draft</span>
                    </button>
                  </div>

                  {currentStep < TOTAL_FORM_STEPS ? (
                    <button
                      key="next-step-btn"
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        handleNextStep();
                      }}
                      className="growx-wave-btn inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#6D28D9] to-[#9333EA] hover:brightness-105 active:scale-[0.99] px-7 py-3 min-h-[48px] text-[15px] sm:text-base font-bold text-white shadow-[0_14px_30px_-8px_rgba(109,40,217,0.52)] transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D28D9] focus-visible:ring-offset-2"
                    >
                      <span>
                        Aage Badhein (Step {currentStep + 1}/{TOTAL_FORM_STEPS})
                      </span>
                      <ArrowRight
                        className="w-5 h-5 shrink-0"
                        strokeWidth={2.4}
                        aria-hidden="true"
                      />
                    </button>
                  ) : (
                    <button
                      key="submit-profile-btn"
                      type="submit"
                      disabled={isSubmitting}
                      className="growx-wave-btn inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#6D28D9] to-[#9333EA] hover:brightness-105 active:scale-[0.99] px-8 py-3 min-h-[50px] text-[15.5px] sm:text-base font-bold text-white shadow-[0_14px_30px_-8px_rgba(109,40,217,0.52)] transition-all disabled:opacity-70 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D28D9] focus-visible:ring-offset-2"
                    >
                      {isSubmitting ? (
                        <>
                          <Loader2
                            className="w-5 h-5 animate-spin"
                            aria-hidden="true"
                          />
                          <span>Profile Save Ho Raha Hai…</span>
                        </>
                      ) : (
                        <>
                          <span>Profile Submit Karein</span>
                          <ArrowRight
                            className="w-5 h-5 shrink-0"
                            strokeWidth={2.4}
                            aria-hidden="true"
                          />
                        </>
                      )}
                    </button>
                  )}
                </div>
              </form>
            )}
          </div>
        </div>

        {/* Quiet Footer: Show ONLY company support email (no phone number!) */}
        <footer className="mt-5 px-2 text-center text-xs sm:text-[13px] text-[#2D1B69]/75">
          <p>
            Need help? Contact us at{' '}
            <a
              href="mailto:team@wavorzservices.com"
              className="font-semibold text-[#6D28D9] hover:underline"
            >
              team@wavorzservices.com
            </a>
          </p>
        </footer>
      </main>
    </div>
  );
};

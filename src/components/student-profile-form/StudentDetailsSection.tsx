import React from 'react';
import {
  BookOpen,
  Building2,
  Calendar,
  ChevronDown,
  ChevronUp,
  GraduationCap,
  Mail,
  Phone,
  PlusCircle,
  Sparkles,
  Trash2,
  User,
} from 'lucide-react';
import {
  CLASS_11_12_STREAM_OPTIONS,
  ENGLISH_FLUENCY_OPTIONS,
  STUDENT_AGE_GROUP_OPTIONS,
  STUDENT_EDUCATION_STATUS_OPTIONS,
  STUDENT_GENDER_OPTIONS,
  STUDENT_INFO_TYPES_OPTIONS,
  STUDENT_MAIN_GOAL_OPTIONS,
  STUDENT_RELATION_OPTIONS,
  STUDENT_SKILL_LEVEL_OPTIONS,
  STUDENT_SKILLS_OPTIONS,
  STUDENT_WEEKLY_TIME_OPTIONS,
  WANTS_ENGLISH_LEARNING_OPTIONS,
} from '../../data/studentProfileFormOptions';
import {
  getEducationFieldConfig,
  needsEnglishLearningQuestion,
  sanitizeTenDigitMobileInput,
  type StudentProfileEntry,
  type ValidationErrorMap,
} from '../../utils/studentProfileFormValidation';
import {
  CheckboxOptionGrid,
  FieldShell,
  InfoBanner,
  LavenderInput,
  LavenderSelect,
  RadioOptionGrid,
} from './FormInputFields';

interface StudentCardStepProps {
  students: StudentProfileEntry[];
  totalStudentsDeclared: string;
  expandedIndex: number;
  onExpandIndex: (index: number) => void;
  onUpdateStudent: <K extends keyof StudentProfileEntry>(
    index: number,
    field: K,
    value: StudentProfileEntry[K],
  ) => void;
  onToggleStudentArray: (
    index: number,
    field: 'infoTypes' | 'skillsToLearn',
    option: string,
  ) => void;
  onAddStudent: () => void;
  onRemoveStudent: (index: number) => void;
  onProceedToNextStep: () => void;
  errors: ValidationErrorMap;
}

export const StudentCardStep: React.FC<StudentCardStepProps> = ({
  students,
  totalStudentsDeclared,
  expandedIndex,
  onExpandIndex,
  onUpdateStudent,
  onToggleStudentArray,
  onAddStudent,
  onRemoveStudent,
  onProceedToNextStep,
  errors,
}) => {
  return (
    <div className="space-y-6">
      <InfoBanner
        title="Har student ke liye alag card fill karein"
        icon={<GraduationCap className="w-5 h-5" aria-hidden="true" />}
      >
        Apni family ke har student (1 se 6+ students tak) ki padhai, skills aur
        goals yahan add karein.
        {totalStudentsDeclared && (
          <span className="block mt-1 font-semibold text-[#6D28D9]">
            Step 1 mein selected: {totalStudentsDeclared} · Abhi added:{' '}
            {students.length} {students.length === 1 ? 'Student' : 'Students'}
          </span>
        )}
      </InfoBanner>

      {/* Repeatable Student Cards */}
      <div className="space-y-4">
        {students.map((student, idx) => {
          const isOpen = expandedIndex === idx;
          const prefix = `student_${idx}`;
          const studentErrorKeys = Object.keys(errors).filter((k) =>
            k.startsWith(`${prefix}_`),
          );
          const hasErrors = studentErrorKeys.length > 0;
          const edCfg = getEducationFieldConfig(student.currentEducation);

          return (
            <section
              key={student.id}
              aria-label={`Student ${idx + 1} profile`}
              className={`rounded-2xl border bg-white transition-all overflow-hidden ${
                hasErrors
                  ? 'border-[#DC2626]/70 shadow-[0_10px_28px_-14px_rgba(220,38,38,0.2)]'
                  : 'border-[#DDD6FE] shadow-[0_10px_28px_-14px_rgba(109,40,217,0.14)]'
              }`}
            >
              {/* Accordion Header */}
              <div className="flex items-center justify-between gap-3 bg-[#F5F3FF] px-4 sm:px-5 py-3.5 border-b border-[#DDD6FE]">
                <button
                  type="button"
                  onClick={() => onExpandIndex(isOpen ? -1 : idx)}
                  aria-expanded={isOpen}
                  className="flex flex-1 items-center gap-3 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D28D9] rounded-lg"
                >
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-r from-[#6D28D9] to-[#9333EA] text-sm font-bold text-white">
                    {idx + 1}
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-[15.5px] sm:text-base font-extrabold text-[#2D1B69] truncate">
                      Student {idx + 1}
                      {student.fullName.trim()
                        ? ` — ${student.fullName.trim()}`
                        : ''}
                    </h3>
                    <p className="text-xs sm:text-[13px] text-[#2D1B69]/70 truncate">
                      {student.currentEducation ||
                        'Basic details, education & interests'}
                      {hasErrors
                        ? ` · ${studentErrorKeys.length} required ${
                            studentErrorKeys.length === 1 ? 'field' : 'fields'
                          } pending`
                        : ''}
                    </p>
                  </div>
                </button>

                <div className="flex items-center gap-2 shrink-0">
                  {students.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onRemoveStudent(idx)}
                      aria-label={`Remove Student ${idx + 1}`}
                      className="inline-flex items-center gap-1 rounded-full border border-[#FCA5A5] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#DC2626] hover:bg-[#FEF2F2] transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span className="hidden sm:inline">Remove</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onExpandIndex(isOpen ? -1 : idx)}
                    aria-label={
                      isOpen
                        ? `Collapse Student ${idx + 1}`
                        : `Expand Student ${idx + 1}`
                    }
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white border border-[#DDD6FE] text-[#6D28D9] hover:bg-[#EDE9FE] transition-colors cursor-pointer"
                  >
                    {isOpen ? (
                      <ChevronUp className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {isOpen && (
                <div className="p-4 sm:p-6 space-y-6">
                  {/* Basic Details */}
                  <div className="space-y-4">
                    <h4 className="text-sm font-extrabold text-[#6D28D9] border-b border-[#EDE9FE] pb-1.5">
                      Basic Details (Student {idx + 1})
                    </h4>

                    <FieldShell
                      id={`${prefix}-fullName`}
                      label="Student ka poora naam"
                      required
                      error={errors[`${prefix}_fullName`]}
                    >
                      <LavenderInput
                        id={`${prefix}-fullName`}
                        type="text"
                        value={student.fullName}
                        onValueChange={(v) =>
                          onUpdateStudent(idx, 'fullName', v)
                        }
                        placeholder="Student ka poora naam enter karein"
                        icon={<User className="w-5 h-5" aria-hidden="true" />}
                        hasError={Boolean(errors[`${prefix}_fullName`])}
                      />
                    </FieldShell>

                    <FieldShell
                      label="Student ka relation"
                      required
                      error={errors[`${prefix}_relation`]}
                    >
                      <RadioOptionGrid
                        name={`${prefix}_relation`}
                        options={STUDENT_RELATION_OPTIONS}
                        value={student.relation}
                        onChange={(v) => onUpdateStudent(idx, 'relation', v)}
                        hasError={Boolean(errors[`${prefix}_relation`])}
                      />
                    </FieldShell>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <FieldShell
                        id={`${prefix}-dob`}
                        label="Date of Birth (Optional)"
                      >
                        <LavenderInput
                          id={`${prefix}-dob`}
                          type="date"
                          value={student.dob}
                          onValueChange={(v) => onUpdateStudent(idx, 'dob', v)}
                          icon={
                            <Calendar className="w-5 h-5" aria-hidden="true" />
                          }
                        />
                      </FieldShell>

                      <FieldShell
                        id={`${prefix}-gender`}
                        label="Gender (Optional)"
                      >
                        <LavenderSelect
                          id={`${prefix}-gender`}
                          value={student.gender}
                          onValueChange={(v) =>
                            onUpdateStudent(idx, 'gender', v)
                          }
                          placeholder="Gender select karein (Optional)"
                          options={STUDENT_GENDER_OPTIONS}
                        />
                      </FieldShell>
                    </div>

                    <FieldShell
                      label="Student ki age group"
                      required
                      error={errors[`${prefix}_ageGroup`]}
                    >
                      <RadioOptionGrid
                        name={`${prefix}_ageGroup`}
                        options={STUDENT_AGE_GROUP_OPTIONS}
                        value={student.ageGroup}
                        onChange={(v) => onUpdateStudent(idx, 'ageGroup', v)}
                        hasError={Boolean(errors[`${prefix}_ageGroup`])}
                        columnsClass="grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
                      />
                    </FieldShell>
                  </div>

                  {/* Education Details */}
                  <div className="space-y-4 pt-2 border-t border-[#EDE9FE]">
                    <h4 className="text-sm font-extrabold text-[#6D28D9] border-b border-[#EDE9FE] pb-1.5">
                      Education Details (Student {idx + 1})
                    </h4>

                    <FieldShell
                      id={`${prefix}-currentEducation`}
                      label="Student abhi kya kar raha hai?"
                      required
                      error={errors[`${prefix}_currentEducation`]}
                    >
                      <LavenderSelect
                        id={`${prefix}-currentEducation`}
                        value={student.currentEducation}
                        onValueChange={(v) =>
                          onUpdateStudent(idx, 'currentEducation', v)
                        }
                        placeholder="Current class ya course select karein"
                        options={STUDENT_EDUCATION_STATUS_OPTIONS}
                        icon={
                          <GraduationCap
                            className="w-5 h-5"
                            aria-hidden="true"
                          />
                        }
                        hasError={Boolean(errors[`${prefix}_currentEducation`])}
                      />
                    </FieldShell>

                    {edCfg.showStream && (
                      <FieldShell
                        label="Class 11 / 12 Stream"
                        required
                        error={errors[`${prefix}_class11Or12Stream`]}
                      >
                        <RadioOptionGrid
                          name={`${prefix}_stream`}
                          options={CLASS_11_12_STREAM_OPTIONS}
                          value={student.class11Or12Stream}
                          onChange={(v) =>
                            onUpdateStudent(idx, 'class11Or12Stream', v)
                          }
                          hasError={Boolean(
                            errors[`${prefix}_class11Or12Stream`],
                          )}
                          columnsClass="grid-cols-1 sm:grid-cols-3"
                        />
                      </FieldShell>
                    )}

                    {(edCfg.showCourseName || edCfg.showYearOrSemester) && (
                      <div
                        className={`grid grid-cols-1 ${
                          edCfg.showCourseName && edCfg.showYearOrSemester
                            ? 'sm:grid-cols-2'
                            : ''
                        } gap-4`}
                      >
                        {edCfg.showCourseName && (
                          <FieldShell
                            id={`${prefix}-collegeCourseName`}
                            label={edCfg.courseLabel}
                          >
                            <LavenderInput
                              id={`${prefix}-collegeCourseName`}
                              type="text"
                              value={student.collegeCourseName}
                              onValueChange={(v) =>
                                onUpdateStudent(idx, 'collegeCourseName', v)
                              }
                              placeholder={edCfg.coursePlaceholder}
                              icon={
                                <BookOpen
                                  className="w-5 h-5"
                                  aria-hidden="true"
                                />
                              }
                            />
                          </FieldShell>
                        )}

                        {edCfg.showYearOrSemester && (
                          <FieldShell
                            id={`${prefix}-currentYearOrSemester`}
                            label="Current year / semester (Optional)"
                          >
                            <LavenderInput
                              id={`${prefix}-currentYearOrSemester`}
                              type="text"
                              value={student.currentYearOrSemester}
                              onValueChange={(v) =>
                                onUpdateStudent(idx, 'currentYearOrSemester', v)
                              }
                              placeholder="e.g. 1st Year, 3rd Semester"
                            />
                          </FieldShell>
                        )}
                      </div>
                    )}

                    {edCfg.showInstitution && (
                      <FieldShell
                        id={`${prefix}-institutionName`}
                        label={edCfg.institutionLabel}
                      >
                        <LavenderInput
                          id={`${prefix}-institutionName`}
                          type="text"
                          value={student.institutionName}
                          onValueChange={(v) =>
                            onUpdateStudent(idx, 'institutionName', v)
                          }
                          placeholder={edCfg.institutionPlaceholder}
                          icon={
                            <Building2 className="w-5 h-5" aria-hidden="true" />
                          }
                        />
                      </FieldShell>
                    )}

                    {(edCfg.showBoardOrUniversity || edCfg.showPassingYear) && (
                      <div
                        className={`grid grid-cols-1 ${
                          edCfg.showBoardOrUniversity && edCfg.showPassingYear
                            ? 'sm:grid-cols-2'
                            : ''
                        } gap-4`}
                      >
                        {edCfg.showBoardOrUniversity && (
                          <FieldShell
                            id={`${prefix}-boardOrUniversity`}
                            label={edCfg.boardLabel}
                          >
                            <LavenderInput
                              id={`${prefix}-boardOrUniversity`}
                              type="text"
                              value={student.boardOrUniversity}
                              onValueChange={(v) =>
                                onUpdateStudent(idx, 'boardOrUniversity', v)
                              }
                              placeholder={edCfg.boardPlaceholder}
                            />
                          </FieldShell>
                        )}

                        {edCfg.showPassingYear && (
                          <FieldShell
                            id={`${prefix}-expectedPassingYear`}
                            label={edCfg.passingYearLabel}
                          >
                            <LavenderInput
                              id={`${prefix}-expectedPassingYear`}
                              type="text"
                              inputMode="numeric"
                              maxLength={4}
                              value={student.expectedPassingYear}
                              onValueChange={(v) =>
                                onUpdateStudent(
                                  idx,
                                  'expectedPassingYear',
                                  v.replace(/\D/g, '').slice(0, 4),
                                )
                              }
                              placeholder={edCfg.passingYearPlaceholder}
                            />
                          </FieldShell>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Optional Student Contact (Strictly 10-digit cap) */}
                  <div className="space-y-3 pt-2 border-t border-[#EDE9FE]">
                    <h4 className="text-sm font-extrabold text-[#6D28D9]">
                      Student ka apna contact (Optional)
                    </h4>
                    <p className="text-[13px] text-[#2D1B69]/75">
                      Agar student ka alag mobile ya email nahi hai toh blank
                      chhod dein.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <FieldShell
                        id={`${prefix}-studentMobile`}
                        label="Student mobile number (Optional)"
                        error={errors[`${prefix}_studentMobile`]}
                      >
                        <LavenderInput
                          id={`${prefix}-studentMobile`}
                          type="tel"
                          inputMode="numeric"
                          maxLength={10}
                          value={student.studentMobile}
                          onValueChange={(v) =>
                            onUpdateStudent(
                              idx,
                              'studentMobile',
                              sanitizeTenDigitMobileInput(v),
                            )
                          }
                          placeholder="10-digit mobile number"
                          icon={<Phone className="w-5 h-5" aria-hidden="true" />}
                          hasError={Boolean(errors[`${prefix}_studentMobile`])}
                        />
                      </FieldShell>

                      <FieldShell
                        id={`${prefix}-studentEmail`}
                        label="Student Email ID (Optional)"
                        error={errors[`${prefix}_studentEmail`]}
                      >
                        <LavenderInput
                          id={`${prefix}-studentEmail`}
                          type="email"
                          value={student.studentEmail}
                          onValueChange={(v) =>
                            onUpdateStudent(idx, 'studentEmail', v)
                          }
                          placeholder="student@example.com"
                          icon={<Mail className="w-5 h-5" aria-hidden="true" />}
                          hasError={Boolean(errors[`${prefix}_studentEmail`])}
                        />
                      </FieldShell>
                    </div>
                  </div>

                  {/* Student Interests & Opportunities */}
                  <div className="space-y-5 pt-3 border-t border-[#DDD6FE]">
                    <div className="flex items-center gap-2 text-[#6D28D9]">
                      <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <h4 className="text-sm sm:text-[15px] font-extrabold">
                        Student {idx + 1} ke Interests &amp; Career Goals
                      </h4>
                    </div>

                    <FieldShell
                      label="Student ko kis type ki information chahiye?"
                      required
                      helperText="Ek ya usse zyada options select kar sakte hain."
                      error={errors[`${prefix}_infoTypes`]}
                    >
                      <CheckboxOptionGrid
                        options={STUDENT_INFO_TYPES_OPTIONS}
                        selectedValues={student.infoTypes}
                        onToggle={(opt) =>
                          onToggleStudentArray(idx, 'infoTypes', opt)
                        }
                        hasError={Boolean(errors[`${prefix}_infoTypes`])}
                      />
                    </FieldShell>

                    <FieldShell
                      label="Student kis tarah ki skills seekhna chahta hai?"
                      helperText="Optional — jitni chahein utni skills select karein."
                    >
                      <CheckboxOptionGrid
                        options={STUDENT_SKILLS_OPTIONS}
                        selectedValues={student.skillsToLearn}
                        onToggle={(opt) =>
                          onToggleStudentArray(idx, 'skillsToLearn', opt)
                        }
                      />
                    </FieldShell>

                    <div className="rounded-2xl bg-[#FAF7FF] border border-[#DDD6FE] p-4 space-y-4">
                      <FieldShell
                        label="Kya student fluently aur confidently English bol sakta hai?"
                        required
                        error={errors[`${prefix}_speaksEnglishFluently`]}
                      >
                        <RadioOptionGrid
                          name={`${prefix}_speaksEnglishFluently`}
                          options={ENGLISH_FLUENCY_OPTIONS}
                          value={student.speaksEnglishFluently}
                          onChange={(v) =>
                            onUpdateStudent(idx, 'speaksEnglishFluently', v)
                          }
                          hasError={Boolean(
                            errors[`${prefix}_speaksEnglishFluently`],
                          )}
                          columnsClass="grid-cols-1 sm:grid-cols-3"
                        />
                      </FieldShell>

                      {needsEnglishLearningQuestion(
                        student.speaksEnglishFluently,
                      ) && (
                        <FieldShell
                          label="Kya aap fluently aur confidently English bolna seekhna chahte hain?"
                          required
                          error={errors[`${prefix}_wantsToLearnEnglish`]}
                        >
                          <RadioOptionGrid
                            name={`${prefix}_wantsToLearnEnglish`}
                            options={WANTS_ENGLISH_LEARNING_OPTIONS}
                            value={student.wantsToLearnEnglish}
                            onChange={(v) =>
                              onUpdateStudent(idx, 'wantsToLearnEnglish', v)
                            }
                            hasError={Boolean(
                              errors[`${prefix}_wantsToLearnEnglish`],
                            )}
                            columnsClass="grid-cols-1 sm:grid-cols-2"
                          />
                        </FieldShell>
                      )}
                    </div>

                    <FieldShell
                      label="Student ka main goal kya hai?"
                      required
                      error={errors[`${prefix}_mainGoal`]}
                    >
                      <RadioOptionGrid
                        name={`${prefix}_mainGoal`}
                        options={STUDENT_MAIN_GOAL_OPTIONS}
                        value={student.mainGoal}
                        onChange={(v) => onUpdateStudent(idx, 'mainGoal', v)}
                        hasError={Boolean(errors[`${prefix}_mainGoal`])}
                      />
                    </FieldShell>

                    <FieldShell
                      label="Student ki current skill level"
                      required
                      error={errors[`${prefix}_currentSkillLevel`]}
                    >
                      <RadioOptionGrid
                        name={`${prefix}_currentSkillLevel`}
                        options={STUDENT_SKILL_LEVEL_OPTIONS}
                        value={student.currentSkillLevel}
                        onChange={(v) =>
                          onUpdateStudent(idx, 'currentSkillLevel', v)
                        }
                        hasError={Boolean(
                          errors[`${prefix}_currentSkillLevel`],
                        )}
                        columnsClass="grid-cols-1"
                      />
                    </FieldShell>

                    <FieldShell
                      label="Student weekly kitna time learning ke liye de sakta hai?"
                      required
                      error={errors[`${prefix}_weeklyLearningTime`]}
                    >
                      <RadioOptionGrid
                        name={`${prefix}_weeklyLearningTime`}
                        options={STUDENT_WEEKLY_TIME_OPTIONS}
                        value={student.weeklyLearningTime}
                        onChange={(v) =>
                          onUpdateStudent(idx, 'weeklyLearningTime', v)
                        }
                        hasError={Boolean(
                          errors[`${prefix}_weeklyLearningTime`],
                        )}
                        columnsClass="grid-cols-2"
                      />
                    </FieldShell>
                  </div>
                </div>
              )}
            </section>
          );
        })}
      </div>

      {/* Add Another Student / Proceed Trigger */}
      <div className="rounded-2xl bg-[#F5F3FF] border border-[#DDD6FE] p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[14.5px] sm:text-[15.5px] font-bold text-[#2D1B69]">
            Kya aap family ke kisi aur student ki details add karna chahte hain?
          </p>
          <button
            type="button"
            onClick={onAddStudent}
            className="inline-flex items-center gap-2 rounded-full border border-[#6D28D9] bg-white px-4 py-2 text-sm font-bold text-[#6D28D9] hover:bg-[#EFE6FF] transition-colors cursor-pointer"
          >
            <PlusCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>+ Add Another Student</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onAddStudent}
            className="flex items-center justify-center gap-2 rounded-full border border-[#6D28D9]/40 bg-white px-4 py-2.5 text-sm font-bold text-[#2D1B69] hover:border-[#6D28D9] hover:bg-[#EFE6FF] transition-all cursor-pointer"
          >
            <PlusCircle className="w-4 h-4 text-[#6D28D9]" aria-hidden="true" />
            <span>Haan — Student {students.length + 1} add karein</span>
          </button>
          <button
            type="button"
            onClick={onProceedToNextStep}
            className="flex items-center justify-center gap-2 rounded-full border border-[#DDD6FE] bg-[#FAF7FF] px-4 py-2.5 text-sm font-bold text-[#2D1B69] hover:border-[#6D28D9] hover:bg-[#EFE6FF] transition-all cursor-pointer"
          >
            <span>Nahi — Next step par aage badhein</span>
          </button>
        </div>
      </div>
    </div>
  );
};

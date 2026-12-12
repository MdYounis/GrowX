# GrowX — Complete Field Mapping (Frontend Forms → Supabase → Make.com → Google Sheets CRM)

This document maps every field of the **existing** Popup Signup Form and **existing** Detailed Family & Student Profile Form to Supabase PostgreSQL, Make.com payloads, and the 15-tab Google Sheets CRM.

---

## 1. Existing Popup Signup Form (`src/components/PopupForm.tsx`)

| Existing Form Field (UI Label) | Request JSON Key | Supabase Table & Column | Make.com Scenario 1 Key | Google Sheets Tab & Column |
|---|---|---|---|---|
| Full Name | `full_name` | `leads.full_name` | `data.full_name` | `Leads` → `Full Name` |
| Email Address | `email` | `leads.email` | `data.email` | `Leads` → `Email` |
| Country Code | `country_code` | `leads.country_code` | `data.country_code` | `Leads` → `Country Code` |
| WhatsApp Number | `whatsapp_number` | `leads.whatsapp_number`, `leads.whatsapp_e164` | `data.whatsapp_number`, `data.whatsapp_e164` | `Leads` → `WhatsApp Number`, `WhatsApp E164` |
| Number of Students in Family | `students_in_family` | `leads.students_in_family` | `data.students_in_family` | `Leads` → `Students in Family` |
| Who You Are (Parent / Student) | `user_type` | `leads.user_type` | `data.user_type` | `Leads` → `Who You Are` |
| Optional Marketing Consent | `marketing_consent`, `marketing_consent_timestamp` | `leads.marketing_consent`, `consents` (`marketing_updates`) | `data.marketing_consent` | `Leads` → `Marketing Consent`, `Communication Consents` |
| Auto-captured UTMs & Source | `utm_params.*`, `landing_page_source` | `leads.utm_*`, `leads.landing_page_source` | `data.utm_*` | `Leads` → `UTM Source..Content`, `Landing Page Source` |
| Server-generated Lead ID | *(server-side)* | `leads.lead_code` (`GRX-LEAD-XXXXX`) | `data.lead_code` | `Leads` → `Lead ID` |

---

## 2. Existing Detailed Family & Student Profile Form (`src/components/StudentProfileForm.tsx`)

### Step 1: Family & Location
| Form Field | Payload Path | Supabase Table & Column | Google Sheets CRM Tab & Column |
|---|---|---|---|
| Payment / Registration Ref | `paymentId` | `families.payment_reference` | `Families` → `Payment Reference` |
| Verified Member Token / ID | `profile_token` / `member_id` | `families.member_id`, `families.lead_id` | `Families` → `Member ID`, `Lead ID` |
| Filled By | `families.filledBy` | `families.filled_by` | `Families` → `Filled By` |
| Registered Name | `families.registeredName` | `families.registered_name`, `parents_guardians.full_name` | `Families` → `Registered Name` |
| Registered WhatsApp | `families.registeredWhatsapp` | `families.registered_whatsapp`, `parents_guardians.mobile` | `Families` → `Registered WhatsApp` |
| Registered Email | `families.registeredEmail` | `families.registered_email`, `parents_guardians.email` | `Families` → `Registered Email` |
| Total Students Declared | `families.totalStudentsDeclared` | `families.total_students_declared` | `Families` → `Total Students Declared` |
| State / UT | `families.stateUt` | `families.state_ut` | `Families` → `State / UT` |
| District | `families.district` | `families.district` | `Families` → `District` |
| City / Town / Village | `families.cityTownVillage` | `families.city_town_village` | `Families` → `City / Town / Village` |
| PIN Code (6-digit) | `families.pinCode` | `families.pin_code` | `Families` → `PIN Code` |

### Step 2: Preferred & Alternate Contacts
| Form Field | Payload Path | Supabase Table & Column | Google Sheets CRM Tab & Column |
|---|---|---|---|
| Primary Contact Person | `families.primaryContactPerson` | `families.primary_contact_person` | `Families` → `Primary Contact Person` |
| Suitable Contact Time | `families.suitableContactTime` | `families.suitable_contact_time` | `Families` → `Suitable Contact Time` |
| Alternate Contact 1 & 2 (Name, Relation, Mobile, WhatsApp?) | `alternateContacts[i].*` | `alternate_contacts.*` (**`messaging_allowed = false`**) | `Alternate Contacts` (**`Messaging Allowed = FALSE`**) |
| Father / Mother / Guardian (future/optional structured rows) | `parentsGuardians[i].*` | `parents_guardians.*` (`role`: `father`, `mother`, `guardian`, `primary_account_holder`) | `Parents & Guardians` |

### Step 3: Repeatable Student Cards (1+ Students per Family)
| Form Field | Payload Path | Supabase Table & Column | Google Sheets CRM Tab & Column |
|---|---|---|---|
| Distinct Student ID | *(server-generated)* | `students.student_code` (`GRX-STU-XXXXX`) | `Students` → `Student ID` |
| Student Full Name | `studentProfiles[i].fullName` | `students.full_name` | `Students` → `Full Name` |
| Relation | `studentProfiles[i].relation` | `students.relation_to_account_holder` | `Students` → `Relation` |
| Date of Birth | `studentProfiles[i].dob` | `students.dob` | `Students` → `DOB` |
| Age Group | `studentProfiles[i].ageGroup` | `students.age_group` | `Students` → `Age Group` |
| Gender | `studentProfiles[i].gender` | `students.gender` | `Students` → `Gender` |
| Current Education | `studentProfiles[i].currentEducation` | `students.current_education` | `Students` → `Current Education` |
| Class 11/12 Stream | `studentProfiles[i].class11Or12Stream` | `students.class_11_or_12_stream` | `Students` → `Class 11/12 Stream` |
| College Course Name | `studentProfiles[i].collegeCourseName` | `students.college_course_name` | `Students` → `College Course` |
| Current Year / Semester | `studentProfiles[i].currentYearOrSemester` | `students.current_year_or_semester` | `Students` → `Current Year/Semester` |
| Institution Name | `studentProfiles[i].institutionName` | `students.institution_name` | `Students` → `Institution Name` |
| Board / University | `studentProfiles[i].boardOrUniversity` | `students.board_or_university` | `Students` → `Board / University` |
| Expected Passing Year | `studentProfiles[i].expectedPassingYear` | `students.expected_passing_year` | `Students` → `Expected Passing Year` |
| Optional Student Mobile / Email | `studentProfiles[i].studentMobile`, `studentEmail` | `students.student_mobile`, `students.student_email` | `Students` → `Student Mobile`, `Student Email` |
| Opportunity Info Types | `interests[i].infoTypes` | `student_interests.info_types` | `Students` → `Info Types` |
| Skills to Learn | `interests[i].skillsToLearn` | `student_interests.skills_to_learn` | `Students` → `Skills to Learn` |
| Main Goal | `interests[i].mainGoal` | `student_interests.main_goal` | `Students` → `Main Goal` |
| Current Skill Level | `interests[i].currentSkillLevel` | `student_interests.current_skill_level` | `Students` → `Skill Level` |
| Weekly Learning Time | `interests[i].weeklyLearningTime` | `student_interests.weekly_learning_time` | `Students` → `Weekly Learning Time` |

### Step 4 & Step 5: Restricted Special Support, Communication Preferences & Consent
| Form Field | Payload Path | Supabase Table & Column | Synced to Make.com / Google Sheets / Ads? |
|---|---|---|---|
| Disability Details (`hasDisability`, `affectedMembers`, `disabilityTypes`, `certificateStatus`, `wantsDisabilitySchemesInfo`, `specialAssistanceNote`) | `disabilityDetails.*` | `disability_details.*` (RLS restricted) | **NEVER** — strictly excluded from general CRM, Make.com & Ads |
| Preferred Language | `communicationPreferences.preferredLanguage` | `families.preferred_language` | Yes (`Families` tab) |
| Communication Mediums | `communicationPreferences.communicationMediums` | `families.communication_mediums`, `consents` (`whatsapp_service`) | Yes (`Families` & `Communication Consents`) |
| Update Types & Frequency | `communicationPreferences.updateTypes`, `updateFrequency` | `families.update_types`, `families.update_frequency` | Yes (`Families` tab) |
| Promotional Consent | `communicationPreferences.promotionalConsent` | `families.promotional_consent`, `consents` (`whatsapp_promotional`) | Yes (`Families` & `Communication Consents`) |
| Final Consent Checkbox | `consentRecords.confirmSingleConsent` | `consents` (`terms_and_privacy`) | Yes (`Communication Consents`) |

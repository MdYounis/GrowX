/**
 * Streamlined option sets, all 36 Indian States & UTs, and 5-step metadata
 * for the GrowX Family & Student Profile Form (Simple Roman Hinglish).
 */

export const INDIAN_STATES_AND_UTS: readonly string[] = [
  // 28 States
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  // 8 Union Territories
  'Andaman and Nicobar Islands',
  'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi (NCT)',
  'Jammu and Kashmir',
  'Ladakh',
  'Lakshadweep',
  'Puducherry',
] as const;

export const FORM_FILLER_OPTIONS = [
  'Student khud',
  'Father',
  'Mother',
  'Guardian',
  'Brother / Sister',
  'Other family member',
] as const;

export const TOTAL_STUDENTS_OPTIONS = [
  '1 Student',
  '2 Students',
  '3 Students',
  '4 Students',
  '5 Students',
  '6 ya usse zyada',
] as const;

export const YES_NO_OPTIONS = ['Haan', 'Nahi'] as const;

export const PRIMARY_CONTACT_PERSON_OPTIONS = [
  'Student',
  'Father',
  'Mother',
  'Guardian',
  'Brother / Sister',
  'Other',
] as const;

export const SUITABLE_CONTACT_TIME_OPTIONS = [
  'Morning',
  'Afternoon',
  'Evening',
  'Kabhi bhi',
] as const;

export const ALTERNATE_RELATION_OPTIONS = [
  'Father',
  'Mother',
  'Brother',
  'Sister',
  'Guardian',
  'Other',
] as const;

export const STUDENT_RELATION_OPTIONS = [
  'Main khud',
  'Son / Daughter',
  'Brother / Sister',
  'Other',
] as const;

export const STUDENT_AGE_GROUP_OPTIONS = [
  'Below 5 years',
  '5–10 years',
  '11–14 years',
  '15–18 years',
  '19–21 years',
  '22–25 years',
  'Above 25 years',
] as const;

export const STUDENT_GENDER_OPTIONS = [
  'Male',
  'Female',
  'Other',
  'Prefer not to say',
] as const;

export const STUDENT_EDUCATION_STATUS_OPTIONS = [
  'Nursery / LKG / UKG',
  'Class 1–5',
  'Class 6–8',
  'Class 9',
  'Class 10',
  'Class 11',
  'Class 12',
  'ITI',
  'Diploma',
  'Graduation (UG)',
  'Post Graduation (PG)',
  'PhD / Research',
  'Competitive Exam Preparation',
  'Course complete kar chuka hai',
  'Abhi padhai nahi kar raha',
] as const;

export const CLASS_11_12_STREAM_OPTIONS = [
  'Science',
  'Commerce',
  'Arts / Humanities',
  'Vocational',
  'Other',
] as const;

export const STUDENT_INFO_TYPES_OPTIONS = [
  'Scholarships',
  'Government Schemes',
  'Financial Assistance / Grants',
  'School / College Admissions',
  'Competitive Exams',
  'Free Courses',
  'Paid Courses',
  'Internships',
  'Part-time Jobs',
  'Full-time Jobs',
  'Government Jobs',
  'Competitions / Olympiads',
  'Fellowships',
  'Study Material / eBooks',
  'Free Learning Resources',
  'Laptop / Tablet / Educational Giveaways',
  'Career Guidance',
] as const;

export const STUDENT_SKILLS_OPTIONS = [
  'English Speaking',
  'Communication Skills',
  'Personality Development',
  'Computer Skills',
  'Digital Marketing',
  'Graphic Designing',
  'Web Designing',
  'Coding / Programming',
  'Artificial Intelligence (AI)',
  'Video Editing',
  'Freelancing',
  'Entrepreneurship / Business',
  'Financial Literacy',
  'Interview Preparation',
  'Other',
] as const;

export const STUDENT_MAIN_GOAL_OPTIONS = [
  'Achhi education hasil karna',
  'Scholarship hasil karna',
  'Job paana',
  'Internship karna',
  'New skills seekhna',
  'Freelancing se earn karna',
  'Apna business start karna',
  'Competitive exam clear karna',
  'Overall personality improve karna',
] as const;

export const STUDENT_SKILL_LEVEL_OPTIONS = [
  'Beginner – Abhi seekhna start karna hai',
  'Intermediate – Thoda knowledge hai',
  'Advanced – Achha experience hai',
] as const;

export const STUDENT_WEEKLY_TIME_OPTIONS = [
  '1–2 hours',
  '3–5 hours',
  '6–10 hours',
  '10+ hours',
] as const;

export const ENGLISH_FLUENCY_OPTIONS = [
  'Haan, fluently bol sakta hai',
  'Thoda bahut bol leta hai',
  'Nahi, abhi nahi bol pata',
] as const;

export const WANTS_ENGLISH_LEARNING_OPTIONS = [
  'Haan, seekhna chahta hai',
  'Nahi, abhi zarurat nahi',
] as const;

export const DISABILITY_PRESENCE_OPTIONS = [
  'Haan',
  'Nahi',
  'Batana nahi chahte',
] as const;

export const DISABILITY_STATIC_MEMBERS = [
  'Father',
  'Mother',
  'Guardian',
  'Other family member',
] as const;

export const DISABILITY_TYPE_OPTIONS = [
  'Chalne ya haath-pair se related difficulty',
  'Dekhne mein difficulty (Visual)',
  'Sunne mein difficulty (Hearing)',
  'Bolne ya communication mein difficulty',
  'Padhne, likhne ya seekhne mein difficulty',
  'Autism / Developmental support requirement',
  'Intellectual disability',
  'Multiple disabilities',
  'Other',
  'Pata nahi / Confirm nahi hai',
] as const;

export const DISABILITY_CERTIFICATE_OPTIONS = [
  'Haan',
  'Nahi',
  'Apply kiya hua hai',
  'Iske baare mein pata nahi',
  'Batana nahi chahte',
] as const;

export const LANGUAGE_PREFERENCE_OPTIONS = [
  'Simple Hindi',
  'Hinglish',
  'Urdu',
  'English',
] as const;

export const COMMUNICATION_MEDIUM_OPTIONS = [
  'WhatsApp',
  'Email',
  'SMS',
] as const;

export const UPDATE_TYPES_OPTIONS = [
  'Scholarship & Government Schemes',
  'Admissions & Exams',
  'Jobs & Internships',
  'Free Courses & Learning',
  'eBooks & Study Material',
  'Giveaways & Rewards',
  'Career & Business Opportunities',
  'All relevant opportunities',
] as const;

export const UPDATE_FREQUENCY_OPTIONS = [
  'Sirf important updates',
  'Weekly updates',
  'All relevant opportunities aur deadlines',
] as const;

export interface FormStepMeta {
  step: number;
  shortTitle: string;
  sectionTitle: string;
  subtitle: string;
}

export const PROFILE_FORM_STEPS: readonly FormStepMeta[] = [
  {
    step: 1,
    shortTitle: 'Family',
    sectionTitle: 'Step 1 – Family & Location Details',
    subtitle: 'Aapka registered account, students ki sankhya aur location',
  },
  {
    step: 2,
    shortTitle: 'Contact',
    sectionTitle: 'Step 2 – Preferred & Alternate Contact',
    subtitle: 'Kisse contact karna best rahega aur optional backup number',
  },
  {
    step: 3,
    shortTitle: 'Students',
    sectionTitle: 'Step 3 – Student Details & Interests',
    subtitle: 'Har student ki padhai, skills aur career goals',
  },
  {
    step: 4,
    shortTitle: 'Updates',
    sectionTitle: 'Step 4 – Support & Update Preferences',
    subtitle: 'Optional special support, language aur update settings',
  },
  {
    step: 5,
    shortTitle: 'Submit',
    sectionTitle: 'Step 5 – Final Confirmation',
    subtitle: 'Details verify karein aur ek click mein submit karein',
  },
] as const;

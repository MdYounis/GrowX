import type { LegalPageKey } from '../config/siteConfig';

export interface NavItem {
  label: string;
  href: string;
}

export interface TrustStripItem {
  id: 'links' | 'eligibility' | 'profile' | 'deadlines';
  label: string;
}

export interface BottomTrustItem {
  id: 'verified' | 'upskill' | 'rewards' | 'career';
  label: string;
}

export interface BenefitCardItem {
  id:
    | 'scholarships'
    | 'internships'
    | 'courses'
    | 'ebooks'
    | 'side-hustle'
    | 'giveaways';
  title: string;
  description: string;
  badge?: string;
}

export interface StudentReviewItem {
  id: string;
  slotIndex: 0 | 1 | 2;
  quote: string;
  name: string;
  courseLocation: string;
  alt: string;
}

export interface StepItem {
  number: string;
  id: 'profile' | 'matched' | 'grow';
  title: string;
  description: string;
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

export interface LegalLinkItem {
  key: LegalPageKey;
  label: string;
  envVar: string;
}

export const NAV_LINKS: NavItem[] = [
  { label: 'Benefits', href: '#benefits' },
  { label: 'Programmes', href: '#programmes' },
  { label: 'How It Works', href: '#how-it-works' },
  { label: 'Reviews', href: '#reviews' },
  { label: 'FAQs', href: '#faqs' },
];

export const TOP_TRUST_STRIP: TrustStripItem[] = [
  { id: 'links', label: 'Verified Source Links' },
  { id: 'eligibility', label: 'Eligibility Details' },
  { id: 'profile', label: 'Profile-Based Updates' },
  { id: 'deadlines', label: 'Deadline Reminders' },
];

export const BENEFIT_CARDS: BenefitCardItem[] = [
  {
    id: 'scholarships',
    title: 'Scholarship & Grant Alerts',
    description:
      'Latest scholarships, grants and financial support with official source links.',
  },
  {
    id: 'internships',
    title: 'Internship & Career Updates',
    description:
      'Internships, fellowships and entry-level opportunities from trusted sources.',
  },
  {
    id: 'courses',
    title: 'Skill Courses (Free & Paid)',
    description:
      'Industry-relevant courses to build practical skills and get job-ready.',
    badge: 'NEW',
  },
  {
    id: 'ebooks',
    title: 'Ebooks & Study Material',
    description:
      'Handpicked eBooks, notes and preparation resources for your studies and career.',
  },
  {
    id: 'side-hustle',
    title: 'Side Hustle & Growth Resources',
    description:
      'Practical guides, tools and ideas to start and grow personally & professionally.',
  },
  {
    id: 'giveaways',
    title: 'Free Giveaways & Rewards',
    description:
      'Participate in free giveaways for courses, study kits, laptops and more.',
  },
];

export const FREE_PROGRAMMES: string[] = [
  'Free short courses & learning sessions',
  'Study material, notes & guides',
  'Preparation resources & toolkits',
  'Free webinars & learning events',
];

export const PAID_PROGRAMMES: string[] = [
  'Advanced skill & career courses (e.g. Digital, Business, Tech, etc.)',
  'Specialised learning programmes',
  'Career- and job-ready skill tracks',
  'These are separately priced (not included in the ₹99 membership).',
];

// Editable student review entries matching the approved reference screenshot
export const STUDENT_REVIEWS: StudentReviewItem[] = [
  {
    id: 'aakash',
    slotIndex: 0,
    quote:
      'GrowX se mujhe multiple scholarships ke genuine updates mile jisse meri higher studies planning kaafi easy ho gayi.',
    name: 'Aakash Sharma',
    courseLocation: 'B.Com, Jammu',
    alt: 'Portrait of Aakash Sharma, B.Com student from Jammu',
  },
  {
    id: 'sana',
    slotIndex: 1,
    quote:
      'Skill courses se meri digital marketing skills improve hui aur mujhe ek internship ka opportunity bhi mila.',
    name: 'Sana Khan',
    courseLocation: 'BBA, Delhi',
    alt: 'Portrait of Sana Khan, BBA student from Delhi',
  },
  {
    id: 'faizan',
    slotIndex: 2,
    quote:
      'Giveaways campaign se mujhe free study kit mili, aur regular updates se main important deadlines kabhi miss nahi karta.',
    name: 'Faizan Mir',
    courseLocation: 'B.Tech, Srinagar',
    alt: 'Portrait of Faizan Mir, B.Tech student from Srinagar',
  },
];

export const MEMBERSHIP_BENEFITS: string[] = [
  'Personalised opportunity alerts (scholarships, internships, etc.)',
  'Access to included free resources (courses, study material, etc.)',
  'Member eBooks/resources as specified in the plan',
  'Member-only offers and eligible giveaways',
  'Deadline reminders so you never miss an opportunity',
];

export const MEMBERSHIP_BILLING_DISCLOSURE =
  'Billed monthly. Auto-renewal starts only after you authorise the payment mandate. Cancel future renewals as per the cancellation policy.';

export const HOW_IT_WORKS_STEPS: StepItem[] = [
  {
    number: '1',
    id: 'profile',
    title: 'Create Your Profile',
    description: 'Tell us your education level, location and interests.',
  },
  {
    number: '2',
    id: 'matched',
    title: 'Get Matched',
    description: 'Receive personalised opportunities, courses and resources.',
  },
  {
    number: '3',
    id: 'grow',
    title: 'Learn, Apply & Grow',
    description:
      'Get timely alerts, access learning programmes and build your career or side hustle.',
  },
];

export const FAQ_ITEMS: FaqItem[] = [
  {
    id: 'membership-includes',
    question: '1. What does the GrowX membership include?',
    answer:
      'Your ₹99/month GrowX membership includes personalised scholarship, internship and career alerts with official source links, access to included free courses and study material, specified member eBooks/resources, member-only offers and eligible giveaways, plus deadline reminders.',
  },
  {
    id: 'free-vs-paid',
    question: '2. What is the difference between "Free" and "Paid" programmes?',
    answer:
      'Free Programmes include free short courses, learning sessions, study notes, guides, preparation toolkits and webinars accessible with your membership. Paid Programmes are optional advanced skill courses, specialised learning tracks and career-focused programmes that are priced separately and are not included in the ₹99/month membership.',
  },
  {
    id: 'personalised-alerts',
    question: '3. How do personalised alerts work?',
    answer:
      'After joining, you share your education level, location, interests and goals. GrowX matches relevant opportunities, courses and resources to your profile and delivers timely updates individually through your opted-in WhatsApp, Email and SMS channels.',
  },
  {
    id: 'giveaways',
    question: '4. How do the giveaways work and who can participate?',
    answer:
      'Active GrowX members can participate in eligible free giveaways for courses, study kits, laptops and other student rewards according to the eligibility rules announced for each giveaway campaign.',
  },
  {
    id: 'recurring-cancel',
    question: '5. Is ₹99 a recurring payment? Can I cancel my membership?',
    answer:
      'Yes. GrowX membership is billed monthly at ₹99/month. Auto-renewal starts only after you authorise the payment mandate. You can cancel future renewals as per the cancellation policy, and your access continues through your current paid billing period.',
  },
];

export const BOTTOM_TRUST_STRIP: BottomTrustItem[] = [
  { id: 'verified', label: 'Verified & Trusted Updates' },
  { id: 'upskill', label: 'Learn, Upskill & Get Job-Ready' },
  { id: 'rewards', label: 'Real Rewards & Giveaways' },
  { id: 'career', label: 'Grow Your Career & Future' },
];

export const LEGAL_LINKS: LegalLinkItem[] = [
  {
    key: 'privacy',
    label: 'Privacy Policy',
    envVar: 'VITE_PRIVACY_POLICY_URL',
  },
  {
    key: 'terms',
    label: 'Terms & Conditions',
    envVar: 'VITE_TERMS_URL',
  },
  {
    key: 'refund',
    label: 'Refund Policy',
    envVar: 'VITE_REFUND_POLICY_URL',
  },
  {
    key: 'cancellation',
    label: 'Cancellation Policy',
    envVar: 'VITE_CANCELLATION_POLICY_URL',
  },
];

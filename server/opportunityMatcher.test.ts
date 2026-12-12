import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildNotificationDedupeKey,
  matchOpportunitiesForBatch,
  type OpportunityRecord,
  type StudentMatchProfile,
} from './opportunityMatcher';

const baseStudent: StudentMatchProfile = {
  student_id: 'GRX-STU-00001',
  family_id: 'GRX-FAM-00001',
  member_id: 'GRX-MEM-00001',
  student_name: 'Aarav Sharma',
  dob: '2009-05-15',
  age_years: 17,
  current_education: 'Class 12',
  class_11_or_12_stream: 'Science (PCM)',
  college_course_name: '',
  state_ut: 'Jammu and Kashmir',
  district: 'Doda',
  interests: ['Scholarships', 'Internships', 'Free Courses'],
  preferred_language: 'Hindi',
  membership_status: 'active',
  primary_whatsapp_e164: '+919876543210',
  whatsapp_service_consent: true,
  whatsapp_opted_out: false,
  eligible_for_disability_schemes: false,
  alternate_contact_numbers: ['+919999888877'],
};

const normalScholarship: OpportunityRecord = {
  opportunity_id: 'GRX-OPP-00001',
  title: 'National Merit Science Scholarship',
  description: 'Annual scholarship for Class 12 Science students.',
  category: 'Scholarships',
  source_url: 'https://scholarships.gov.in',
  application_url: 'https://scholarships.gov.in/apply',
  eligibility_criteria: 'Class 12 Science in India',
  min_age: 15,
  max_age: 20,
  education_levels: ['Class 12'],
  classes_courses: ['Class 12'],
  streams: ['Science'],
  states: ['Jammu and Kashmir'],
  districts: ['Doda'],
  deadline: '2027-03-31T18:00:00Z',
  priority: 'normal',
  published: true,
};

const urgentOpp: OpportunityRecord = {
  ...normalScholarship,
  opportunity_id: 'GRX-OPP-00002',
  title: 'Urgent STEM Grant Closing Tonight',
  priority: 'urgent',
};

const unpublishedUrgentOpp: OpportunityRecord = {
  ...urgentOpp,
  opportunity_id: 'GRX-OPP-00003',
  published: false,
};

const disabilityRestrictedOpp: OpportunityRecord = {
  ...normalScholarship,
  opportunity_id: 'GRX-OPP-00004',
  title: 'Restricted Welfare Disability Grant',
  requires_disability_eligibility: true,
};

test('weekly_digest matches eligible active student on primary WhatsApp only and excludes urgent/unpublished/disability-restricted opportunities', () => {
  const result = matchOpportunitiesForBatch({
    mode: 'weekly_digest',
    batchKey: 'week-2026-W50',
    students: [baseStudent],
    opportunities: [
      normalScholarship,
      urgentOpp,
      unpublishedUrgentOpp,
      disabilityRestrictedOpp,
    ],
    nowDate: new Date('2026-12-11T00:00:00Z'),
  });

  assert.equal(result.matched.length, 1);
  assert.equal(result.matched[0].opportunity_id, 'GRX-OPP-00001');
  assert.equal(result.matched[0].recipient_whatsapp_e164, '+919876543210');
  assert.notEqual(result.matched[0].recipient_whatsapp_e164, '+919999888877');
  assert.equal(result.matched[0].channel, 'whatsapp');
  assert.equal(result.matched[0].template_name, 'growx_weekly_opportunity_digest');
});

test('urgent_alert matches ONLY published urgent opportunities', () => {
  const result = matchOpportunitiesForBatch({
    mode: 'urgent_alert',
    batchKey: 'urgent-2026-12-11',
    students: [baseStudent],
    opportunities: [normalScholarship, urgentOpp, unpublishedUrgentOpp],
    nowDate: new Date('2026-12-11T00:00:00Z'),
  });

  assert.equal(result.matched.length, 1);
  assert.equal(result.matched[0].opportunity_id, 'GRX-OPP-00002');
  assert.equal(result.matched[0].template_name, 'growx_urgent_opportunity_alert');
});

test('prevents duplicate sends for same (student, opportunity, batchKey)', () => {
  const dedupeKey = buildNotificationDedupeKey(
    baseStudent.student_id,
    normalScholarship.opportunity_id,
    'week-2026-W50',
  );
  const result = matchOpportunitiesForBatch({
    mode: 'weekly_digest',
    batchKey: 'week-2026-W50',
    students: [baseStudent],
    opportunities: [normalScholarship],
    alreadySentDedupeKeys: new Set([dedupeKey]),
    nowDate: new Date('2026-12-11T00:00:00Z'),
  });

  assert.equal(result.matched.length, 0);
  assert.equal(result.skipped_duplicates, 1);
});

test('blocks inactive, paused, cancelled, opted-out, or non-consenting members', () => {
  const students: StudentMatchProfile[] = [
    { ...baseStudent, student_id: 'GRX-STU-2', membership_status: 'paused' },
    { ...baseStudent, student_id: 'GRX-STU-3', membership_status: 'cancelled' },
    { ...baseStudent, student_id: 'GRX-STU-4', membership_status: 'authenticated' },
    { ...baseStudent, student_id: 'GRX-STU-5', whatsapp_service_consent: false },
    { ...baseStudent, student_id: 'GRX-STU-6', whatsapp_opted_out: true },
  ];

  const result = matchOpportunitiesForBatch({
    mode: 'weekly_digest',
    batchKey: 'week-2026-W50',
    students,
    opportunities: [normalScholarship],
    nowDate: new Date('2026-12-11T00:00:00Z'),
  });

  assert.equal(result.matched.length, 0);
  assert.equal(result.skipped_inactive_or_no_consent, 5);
});

test('evaluates multiple students in the same family independently by education/stream/age', () => {
  const youngerSibling: StudentMatchProfile = {
    ...baseStudent,
    student_id: 'GRX-STU-00002',
    student_name: 'Ananya Sharma',
    age_years: 12,
    current_education: 'Class 7',
    class_11_or_12_stream: '',
  };

  const result = matchOpportunitiesForBatch({
    mode: 'weekly_digest',
    batchKey: 'week-2026-W50',
    students: [baseStudent, youngerSibling],
    opportunities: [normalScholarship],
    nowDate: new Date('2026-12-11T00:00:00Z'),
  });

  assert.equal(result.matched.length, 1);
  assert.equal(result.matched[0].student_id, 'GRX-STU-00001');
});

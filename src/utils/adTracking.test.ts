import test from 'node:test';
import assert from 'node:assert/strict';
import { pushPermittedAdEvent, sanitizeAdEventPayload } from './adTracking';

test('sanitizeAdEventPayload permits only safe funnel fields and strips all PII, disability, children data, and payment secrets', () => {
  const sanitized = sanitizeAdEventPayload('growx_membership_verified', {
    currency: 'INR',
    value: 99,
    plan_code: 'GROWX_MONTHLY_99',
    verified: true,
    // Forbidden fields that MUST be stripped:
    full_name: 'Aarav Sharma',
    email: 'aarav@example.com',
    whatsapp_number: '9876543210',
    disability_details: 'Visual Impairment',
    has_disability: 'Haan',
    student_dob: '2010-05-01',
    razorpay_key_secret: 'rzp_live_secret',
    razorpay_signature: 'abcdef',
  });

  assert.deepEqual(sanitized, {
    event: 'growx_membership_verified',
    currency: 'INR',
    value: 99,
    plan_code: 'GROWX_MONTHLY_99',
    verified: true,
  });
});

test('pushPermittedAdEvent pushes sanitized event to provided dataLayer array', () => {
  const layer: Array<Record<string, unknown>> = [];
  pushPermittedAdEvent(
    'growx_join_now_click',
    { page_path: '/', cta_source: 'join_growx_button', email: 'blocked@example.com' },
    layer,
  );

  assert.equal(layer.length, 1);
  assert.deepEqual(layer[0], {
    event: 'growx_join_now_click',
    page_path: '/',
    cta_source: 'join_growx_button',
  });
});

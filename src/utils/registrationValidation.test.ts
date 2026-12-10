import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSubmissionFingerprint,
  extractUtmParams,
  sanitizePhoneNumberInput,
  sanitizeSpreadsheetText,
  validateRegistrationInput,
} from './registrationValidation';

test('validateRegistrationInput accepts a valid Indian student registration', () => {
  const result = validateRegistrationInput({
    full_name: 'Aarav Sharma',
    email: 'Aarav.Sharma@Example.com',
    country_code: '+91',
    whatsapp_number: '98765 43210',
    students_in_family: '2',
    user_type: 'student',
    marketing_consent: true,
  });

  assert.equal(result.valid, true);
  assert.equal(result.data?.email, 'aarav.sharma@example.com');
  assert.equal(result.data?.whatsapp_number, '9876543210');
  assert.equal(result.data?.whatsapp_e164, '+919876543210');
  assert.equal(result.data?.user_type, 'student');
  assert.equal(result.data?.marketing_consent, true);
  assert.ok(result.data?.marketing_consent_timestamp);
});

test('validateRegistrationInput rejects missing required fields and unselected user_type', () => {
  const result = validateRegistrationInput({
    full_name: '',
    email: '',
    country_code: '+91',
    whatsapp_number: '',
    students_in_family: '',
    user_type: '',
  });

  assert.equal(result.valid, false);
  assert.ok(result.errors.full_name);
  assert.ok(result.errors.email);
  assert.ok(result.errors.whatsapp_number);
  assert.ok(result.errors.students_in_family);
  assert.ok(result.errors.user_type);
});

test('validateRegistrationInput validates email format and Indian vs international WhatsApp numbers', () => {
  const badEmailAndPhone = validateRegistrationInput({
    full_name: 'Sana Khan',
    email: 'not-an-email',
    country_code: '+91',
    whatsapp_number: '12345',
    students_in_family: '1',
    user_type: 'parent',
  });
  assert.equal(badEmailAndPhone.valid, false);
  assert.ok(badEmailAndPhone.errors.email);
  assert.ok(badEmailAndPhone.errors.whatsapp_number);

  const validUae = validateRegistrationInput({
    full_name: 'Sana Khan',
    email: 'sana@example.com',
    country_code: '+971',
    whatsapp_number: '501234567',
    students_in_family: '5 or more',
    user_type: 'parent',
    marketing_consent: false,
  });
  assert.equal(validUae.valid, true);
  assert.equal(validUae.data?.whatsapp_e164, '+971501234567');
  assert.equal(validUae.data?.marketing_consent, false);
  assert.equal(validUae.data?.marketing_consent_timestamp, null);
});

test('validateRegistrationInput strictly rejects phone numbers exceeding 10 digits and numeric names', () => {
  const elevenDigit = validateRegistrationInput({
    full_name: 'Aarav Sharma',
    email: 'aarav@example.com',
    country_code: '+91',
    whatsapp_number: '98765432101',
    students_in_family: '1',
    user_type: 'student',
  });
  assert.equal(elevenDigit.valid, false);
  assert.ok(elevenDigit.errors.whatsapp_number);

  const twelveDigitWithPrefix = validateRegistrationInput({
    full_name: 'Aarav Sharma',
    email: 'aarav@example.com',
    country_code: '+91',
    whatsapp_number: '919876543210',
    students_in_family: '1',
    user_type: 'student',
  });
  assert.equal(twelveDigitWithPrefix.valid, false);
  assert.ok(twelveDigitWithPrefix.errors.whatsapp_number);

  const numericName = validateRegistrationInput({
    full_name: '123456',
    email: 'aarav@example.com',
    country_code: '+91',
    whatsapp_number: '9876543210',
    students_in_family: '1',
    user_type: 'student',
  });
  assert.equal(numericName.valid, false);
  assert.ok(numericName.errors.full_name);

  assert.equal(sanitizePhoneNumberInput('98765-43210-999', '+91'), '9876543210');
  assert.equal(sanitizePhoneNumberInput('50123456789', '+971'), '501234567');
});

test('sanitizeSpreadsheetText neutralizes leading formula characters', () => {
  assert.equal(sanitizeSpreadsheetText('=IMPORTXML("http://evil")'), "'=IMPORTXML(\"http://evil\")");
  assert.equal(sanitizeSpreadsheetText('+cmd|calc'), "'+cmd|calc");
  assert.equal(sanitizeSpreadsheetText('Faizan Mir'), 'Faizan Mir');
});

test('extractUtmParams extracts available UTM query parameters cleanly', () => {
  const utm = extractUtmParams('?utm_source=instagram&utm_medium=cpc&utm_campaign=growx_launch');
  assert.equal(utm.utm_source, 'instagram');
  assert.equal(utm.utm_medium, 'cpc');
  assert.equal(utm.utm_campaign, 'growx_launch');
  assert.equal(utm.utm_term, '');
  assert.equal(utm.utm_content, '');
});

test('buildSubmissionFingerprint normalizes email casing and whitespace', () => {
  assert.equal(
    buildSubmissionFingerprint(' Test@GrowX.in ', '+919876543210'),
    'test@growx.in|+919876543210',
  );
});

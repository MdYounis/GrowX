export type UserType = 'student' | 'parent';

export const STUDENTS_IN_FAMILY_OPTIONS = [
  '1',
  '2',
  '3',
  '4',
  '5 or more',
] as const;

export type StudentsInFamilyOption = (typeof STUDENTS_IN_FAMILY_OPTIONS)[number];

export interface CountryCodeOption {
  code: string;
  label: string;
  country: string;
  minDigits: number;
  maxDigits: number;
}

export const COUNTRY_CODE_OPTIONS: readonly CountryCodeOption[] = [
  { code: '+91', label: '+91 (IN)', country: 'India', minDigits: 10, maxDigits: 10 },
  { code: '+971', label: '+971 (AE)', country: 'UAE', minDigits: 9, maxDigits: 9 },
  { code: '+44', label: '+44 (UK)', country: 'United Kingdom', minDigits: 10, maxDigits: 10 },
  { code: '+1', label: '+1 (US/CA)', country: 'US / Canada', minDigits: 10, maxDigits: 10 },
  { code: '+65', label: '+65 (SG)', country: 'Singapore', minDigits: 8, maxDigits: 8 },
  { code: '+61', label: '+61 (AU)', country: 'Australia', minDigits: 9, maxDigits: 9 },
];

export interface RegistrationFormDraft {
  full_name: string;
  email: string;
  country_code: string;
  whatsapp_number: string;
  students_in_family: string;
  user_type: UserType | '';
  marketing_consent: boolean;
}

export const INITIAL_REGISTRATION_DRAFT: RegistrationFormDraft = {
  full_name: '',
  email: '',
  country_code: '+91',
  whatsapp_number: '',
  students_in_family: '',
  user_type: '',
  marketing_consent: false,
};

export interface UtmParameters {
  utm_source: string;
  utm_medium: string;
  utm_campaign: string;
  utm_term: string;
  utm_content: string;
}

export interface RegistrationSubmissionInput {
  full_name: string;
  email: string;
  country_code: string;
  whatsapp_number: string;
  students_in_family: string;
  user_type: string;
  marketing_consent?: boolean;
  marketing_consent_timestamp?: string | null;
  submission_timestamp?: string;
  landing_page_source?: string;
  utm_params?: Partial<UtmParameters>;
  idempotency_key?: string;
}

export interface RegistrationValidationErrors {
  full_name?: string;
  email?: string;
  whatsapp_number?: string;
  country_code?: string;
  students_in_family?: string;
  user_type?: string;
}

export interface ValidatedRegistrationData {
  full_name: string;
  email: string;
  country_code: string;
  whatsapp_number: string;
  whatsapp_e164: string;
  students_in_family: StudentsInFamilyOption;
  user_type: UserType;
  marketing_consent: boolean;
  marketing_consent_timestamp: string | null;
  submission_timestamp: string;
  landing_page_source: string;
  utm_params: UtmParameters;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const COUNTRY_CODE_PATTERN = /^\+\d{1,4}$/;

export function normalizePhoneDigits(raw: string): string {
  return raw.replace(/\D/g, '');
}

/**
 * Returns the maximum allowed phone digits for a country code, strictly capped at 10.
 */
export function getMaxPhoneDigitsForCountry(countryCode: string): number {
  const option = COUNTRY_CODE_OPTIONS.find((opt) => opt.code === countryCode.trim());
  return Math.min(10, option?.maxDigits ?? 10);
}

/**
 * Keeps digits only and strictly caps length at the country's maximum (never exceeding 10 digits).
 */
export function sanitizePhoneNumberInput(raw: string, countryCode = '+91'): string {
  const maxDigits = getMaxPhoneDigitsForCountry(countryCode);
  return normalizePhoneDigits(raw).slice(0, maxDigits);
}

/**
 * Neutralizes spreadsheet formula injection (leading =, +, -, @, tab, CR)
 * before sending free-text fields to Make.com / Google Sheets.
 */
export function sanitizeSpreadsheetText(raw: string, maxLength = 160): string {
  const collapsed = raw.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLength);
  if (/^[=+\-@]/.test(collapsed)) {
    return `'${collapsed}`;
  }
  return collapsed;
}

export function extractUtmParams(search: string): UtmParameters {
  const params = new URLSearchParams(search);
  const clean = (key: string) =>
    (params.get(key) || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 120);

  return {
    utm_source: clean('utm_source'),
    utm_medium: clean('utm_medium'),
    utm_campaign: clean('utm_campaign'),
    utm_term: clean('utm_term'),
    utm_content: clean('utm_content'),
  };
}

export function buildSubmissionFingerprint(email: string, whatsappE164: string): string {
  return `${email.trim().toLowerCase()}|${whatsappE164.replace(/\s+/g, '')}`;
}

export function validateRegistrationInput(
  input: Partial<RegistrationSubmissionInput>,
): {
  valid: boolean;
  errors: RegistrationValidationErrors;
  data?: ValidatedRegistrationData;
} {
  const errors: RegistrationValidationErrors = {};

  const rawName = typeof input.full_name === 'string' ? input.full_name.trim() : '';
  const letterCount = (rawName.match(/[A-Za-z\u0900-\u097F]/g) || []).length;
  if (!rawName) {
    errors.full_name = 'Please enter your full name.';
  } else if (rawName.length < 2 || letterCount < 2) {
    errors.full_name = 'Please enter a valid full name (at least 2 letters).';
  } else if (/\d/.test(rawName)) {
    errors.full_name = 'Full name should not contain numbers.';
  } else if (rawName.length > 100) {
    errors.full_name = 'Name must be under 100 characters.';
  }

  const rawEmail = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
  if (!rawEmail) {
    errors.email = 'Please enter your email address.';
  } else if (rawEmail.length > 160 || !EMAIL_PATTERN.test(rawEmail)) {
    errors.email = 'Please enter a valid email address.';
  }

  const rawCountryCode =
    typeof input.country_code === 'string' && input.country_code.trim()
      ? input.country_code.trim()
      : '+91';

  if (!COUNTRY_CODE_PATTERN.test(rawCountryCode)) {
    errors.country_code = 'Please select a valid country code.';
  }

  const rawWhatsapp =
    typeof input.whatsapp_number === 'string' ? input.whatsapp_number.trim() : '';
  const digits = normalizePhoneDigits(rawWhatsapp);
  const countryOption = COUNTRY_CODE_OPTIONS.find((opt) => opt.code === rawCountryCode);
  const maxAllowedDigits = getMaxPhoneDigitsForCountry(rawCountryCode);

  if (!digits) {
    errors.whatsapp_number = 'Please enter your WhatsApp number.';
  } else if (digits.length > maxAllowedDigits) {
    errors.whatsapp_number = `WhatsApp number cannot exceed ${maxAllowedDigits} digits.`;
  } else if (rawCountryCode === '+91') {
    if (!/^[6-9]\d{9}$/.test(digits)) {
      errors.whatsapp_number =
        'Please enter a valid 10-digit Indian WhatsApp number (starting with 6–9).';
    }
  } else {
    const minDigits = countryOption?.minDigits ?? 7;
    if (digits.length < minDigits || digits.length > maxAllowedDigits) {
      errors.whatsapp_number = `Please enter a valid WhatsApp number (${minDigits}${
        minDigits === maxAllowedDigits ? '' : `–${maxAllowedDigits}`
      } digits).`;
    }
  }

  const rawStudents =
    typeof input.students_in_family === 'string'
      ? input.students_in_family.trim()
      : '';
  const validStudentsOption = STUDENTS_IN_FAMILY_OPTIONS.find(
    (opt) => opt === rawStudents,
  );
  if (!validStudentsOption) {
    errors.students_in_family = 'Please select the number of students in your family.';
  }

  const rawUserType =
    typeof input.user_type === 'string' ? input.user_type.trim().toLowerCase() : '';
  if (rawUserType !== 'student' && rawUserType !== 'parent') {
    errors.user_type = 'Please select whether you are a Student or a Parent.';
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  const finalDigits = digits;

  const nowIso = new Date().toISOString();
  const marketingConsent = input.marketing_consent === true;
  const consentTimestamp = marketingConsent
    ? typeof input.marketing_consent_timestamp === 'string' &&
      !Number.isNaN(Date.parse(input.marketing_consent_timestamp))
      ? input.marketing_consent_timestamp
      : nowIso
    : null;

  const submissionTimestamp =
    typeof input.submission_timestamp === 'string' &&
    !Number.isNaN(Date.parse(input.submission_timestamp))
      ? input.submission_timestamp
      : nowIso;

  const landingPageSource =
    typeof input.landing_page_source === 'string' && input.landing_page_source.trim()
      ? input.landing_page_source.trim().slice(0, 240)
      : 'growx_landing_page';

  const utm = input.utm_params || {};

  return {
    valid: true,
    errors: {},
    data: {
      full_name: rawName,
      email: rawEmail,
      country_code: rawCountryCode,
      whatsapp_number: finalDigits,
      whatsapp_e164: `${rawCountryCode}${finalDigits}`,
      students_in_family: validStudentsOption!,
      user_type: rawUserType as UserType,
      marketing_consent: marketingConsent,
      marketing_consent_timestamp: consentTimestamp,
      submission_timestamp: submissionTimestamp,
      landing_page_source: landingPageSource,
      utm_params: {
        utm_source: sanitizeSpreadsheetText(String(utm.utm_source || ''), 120),
        utm_medium: sanitizeSpreadsheetText(String(utm.utm_medium || ''), 120),
        utm_campaign: sanitizeSpreadsheetText(String(utm.utm_campaign || ''), 120),
        utm_term: sanitizeSpreadsheetText(String(utm.utm_term || ''), 120),
        utm_content: sanitizeSpreadsheetText(String(utm.utm_content || ''), 120),
      },
    },
  };
}

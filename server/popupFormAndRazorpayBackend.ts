import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildSubmissionFingerprint,
  sanitizeSpreadsheetText,
  validateRegistrationInput,
  type RegistrationSubmissionInput,
  type RegistrationValidationErrors,
  type ValidatedRegistrationData,
} from '../src/utils/popupFormValidation';
import type { WelcomeMemberDetails } from './welcomeNotificationService';

import {
  dispatchMakeScenarioEvent,
  getMakeScenarioConfigFromEnv,
  type MakeScenarioConfig,
} from './makeAutomationService';
import {
  findActiveSubscriptionInSupabase,
  findCompletedFamilyProfileInSupabase,
  insertLeadToSupabase,
  insertPopupFormToSupabase,
  isSupabaseConfigured,
  recordWebhookEventInSupabase,
  updateLeadStatusInSupabase,
  upsertSubscriptionToSupabase,
  type SupabaseConfig,
} from './supabaseStore';

export type PaymentStatus =
  | 'pending_payment'
  | 'authenticated'
  | 'active'
  | 'paused'
  | 'halted'
  | 'cancelled'
  | 'payment_failed';

export interface RegistrationRecord {
  registration_id: string;
  lead_code: string;
  member_id: string | null;
  subscription_code: string | null;
  payment_code: string | null;
  payment_status: PaymentStatus;
  membership_active: boolean;
  created_at: string;
  updated_at: string;
  last_event_timestamp_ms: number;
  data: ValidatedRegistrationData;
  supabase_status: 'saved' | 'not_configured' | 'failed';
  make_webhook_status: 'sent' | 'not_configured' | 'failed';
  popup_sheet_status: 'sent' | 'not_configured' | 'failed';
  razorpay_key_id: string | null;
  razorpay_customer_id: string | null;
  razorpay_subscription_id: string | null;
  razorpay_order_id: string | null;
  razorpay_payment_id: string | null;
  razorpay_plan_amount_paise?: number | null;
  checkout_url: string | null;
  thank_you_token: string | null;
  profile_token: string | null;
  welcome_notification_sent: boolean;
}

export interface RazorpayCheckoutPayload {
  key_id: string;
  subscription_id: string | null;
  order_id: string | null;
  amount: number;
  currency: 'INR';
}

export interface ThankYouVerificationResult {
  verified: boolean;
  statusCode: number;
  reason?:
    | 'missing_token'
    | 'invalid_token'
    | 'expired_token'
    | 'pending_payment'
    | 'authenticated_not_paid'
    | 'payment_failed'
    | 'paused'
    | 'cancelled'
    | 'not_found';
  registration_id?: string;
  member_id?: string | null;
  member_name?: string;
  profile_form_url?: string;
}

export interface RegistrationProcessResult {
  ok: boolean;
  statusCode: number;
  duplicate?: boolean;
  already_member?: boolean;
  profile_completed?: boolean;
  errors?: RegistrationValidationErrors;
  message?: string;
  record?: {
    registration_id: string;
    lead_code: string;
    member_id?: string | null;
    payment_status: PaymentStatus;
    membership_active: boolean;
    already_member?: boolean;
    profile_completed?: boolean;
    thank_you_token?: string | null;
    redirect_url?: string | null;
    checkout_url: string | null;
    razorpay_configured: boolean;
    razorpay_checkout: RazorpayCheckoutPayload | null;
    supabase_status: 'saved' | 'not_configured' | 'failed';
    make_webhook_status: 'sent' | 'not_configured' | 'failed';
    popup_sheet_status: 'sent' | 'not_configured' | 'failed';
    recurring_disclosure: string;
  };
}

export interface ReverifyPaidMemberResult {
  ok: boolean;
  statusCode: number;
  already_member: boolean;
  membership_active: boolean;
  profile_completed: boolean;
  registration_id?: string;
  member_id?: string | null;
  full_name?: string;
  payment_status?: PaymentStatus;
  thank_you_token?: string | null;
  redirect_url?: string | null;
  welcome_member?: WelcomeMemberDetails;
  message: string;
}

export function normalizePhone10(raw?: string): string {
  if (!raw || typeof raw !== 'string') return '';
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length >= 10) {
    return digits.slice(-10);
  }
  return digits;
}

const RECURRING_DISCLOSURE =
  'GrowX Membership is billed monthly at ₹99/month. Recurring auto-renewal starts only after you authorise the payment mandate on Razorpay. Your membership is activated only after verified payment confirmation.';

const DUPLICATE_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const THANK_YOU_TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const EPHEMERAL_FALLBACK_SIGNING_KEY = crypto.randomBytes(32).toString('hex');

const PRIVATE_HOST_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^0\.0\.0\.0$/,
  /^\[?::1\]?$/,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /\.local$/i,
  /\.internal$/i,
];

/**
 * Validates outbound webhook URLs against SSRF: requires https: and blocks
 * loopback, RFC1918 private networks, and cloud metadata endpoints.
 */
export function isAllowedOutboundWebhookUrl(rawUrl: string | undefined): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    const hostname = parsed.hostname.toLowerCase();
    if (!hostname || PRIVATE_HOST_PATTERNS.some((re) => re.test(hostname))) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function verifyRazorpayWebhookSignature(
  rawBody: string | Buffer,
  signatureHeader: string | undefined,
  webhookSecret: string | undefined,
): boolean {
  if (!signatureHeader || !webhookSecret) return false;
  const trimmedSig = signatureHeader.trim();
  const trimmedSecret = webhookSecret.trim();
  if (!trimmedSecret || !/^[a-f0-9]{64}$/i.test(trimmedSig)) return false;

  const expected = crypto
    .createHmac('sha256', trimmedSecret)
    .update(rawBody)
    .digest('hex');

  const sigBuf = Buffer.from(trimmedSig.toLowerCase(), 'utf8');
  const expBuf = Buffer.from(expected.toLowerCase(), 'utf8');
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

/**
 * Verifies Razorpay's official subscription checkout callback signature:
 * HMAC_SHA256(razorpay_payment_id + "|" + razorpay_subscription_id, RAZORPAY_KEY_SECRET)
 */
export function verifyRazorpaySubscriptionCallbackSignature(
  paymentId: string | undefined,
  subscriptionId: string | undefined,
  signature: string | undefined,
  keySecret: string | undefined,
): boolean {
  if (!paymentId || !subscriptionId || !signature || !keySecret) return false;
  const cleanPaymentId = paymentId.trim();
  const cleanSubId = subscriptionId.trim();
  const cleanSig = signature.trim();
  const cleanSecret = keySecret.trim();
  if (
    !cleanPaymentId ||
    !cleanSubId ||
    !cleanSecret ||
    !/^[a-f0-9]{64}$/i.test(cleanSig)
  ) {
    return false;
  }

  const expected = crypto
    .createHmac('sha256', cleanSecret)
    .update(`${cleanPaymentId}|${cleanSubId}`)
    .digest('hex');

  const sigBuf = Buffer.from(cleanSig.toLowerCase(), 'utf8');
  const expBuf = Buffer.from(expected.toLowerCase(), 'utf8');
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

/**
 * Verifies Razorpay's official Standard Checkout order callback signature:
 * HMAC_SHA256(razorpay_order_id + "|" + razorpay_payment_id, RAZORPAY_KEY_SECRET)
 */
export function verifyRazorpayOrderCallbackSignature(
  orderId: string | undefined,
  paymentId: string | undefined,
  signature: string | undefined,
  keySecret: string | undefined,
): boolean {
  if (!orderId || !paymentId || !signature || !keySecret) return false;
  const cleanOrderId = orderId.trim();
  const cleanPaymentId = paymentId.trim();
  const cleanSig = signature.trim();
  const cleanSecret = keySecret.trim();
  if (
    !cleanOrderId ||
    !cleanPaymentId ||
    !cleanSecret ||
    !/^[a-f0-9]{64}$/i.test(cleanSig)
  ) {
    return false;
  }

  const expected = crypto
    .createHmac('sha256', cleanSecret)
    .update(`${cleanOrderId}|${cleanPaymentId}`)
    .digest('hex');

  const sigBuf = Buffer.from(cleanSig.toLowerCase(), 'utf8');
  const expBuf = Buffer.from(expected.toLowerCase(), 'utf8');
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

export interface SignedThankYouClaims {
  active?: boolean;
  member_id?: string | null;
  full_name?: string;
  email?: string;
  whatsapp_number?: string;
  payment_id?: string | null;
  profile_token?: string | null;
}

export function createSignedThankYouToken(
  registrationId: string,
  signingSecret?: string,
  nowMs = Date.now(),
  claims?: SignedThankYouClaims,
): string {
  const secret = signingSecret?.trim() || EPHEMERAL_FALLBACK_SIGNING_KEY;
  const expiresAt = nowMs + THANK_YOU_TOKEN_TTL_MS;
  const payloadObj: Record<string, unknown> = {
    reg: registrationId,
    exp: expiresAt,
  };
  if (claims) {
    if (claims.active) payloadObj.act = 1;
    if (claims.member_id) payloadObj.mem = claims.member_id;
    if (claims.full_name) payloadObj.nm = claims.full_name.slice(0, 100);
    if (claims.email) payloadObj.em = claims.email.slice(0, 160);
    if (claims.whatsapp_number) payloadObj.wa = claims.whatsapp_number.slice(0, 20);
    if (claims.payment_id) payloadObj.pay = claims.payment_id.slice(0, 80);
    if (claims.profile_token) payloadObj.pt = claims.profile_token;
  }
  const payload = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySignedThankYouToken(
  token: string | undefined,
  signingSecret?: string,
  nowMs = Date.now(),
): {
  valid: boolean;
  registrationId?: string;
  claims?: SignedThankYouClaims;
  reason?: 'missing_token' | 'invalid_token' | 'expired_token';
} {
  if (!token || typeof token !== 'string' || !token.trim()) {
    return { valid: false, reason: 'missing_token' };
  }
  const parts = token.trim().split('.');
  if (parts.length !== 2) {
    return { valid: false, reason: 'invalid_token' };
  }
  const [payloadB64, providedSig] = parts;
  if (!payloadB64 || !providedSig) {
    return { valid: false, reason: 'invalid_token' };
  }

  const secret = signingSecret?.trim() || EPHEMERAL_FALLBACK_SIGNING_KEY;
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(providedSig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { valid: false, reason: 'invalid_token' };
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8'),
    ) as {
      reg?: unknown;
      exp?: unknown;
      act?: unknown;
      mem?: unknown;
      nm?: unknown;
      em?: unknown;
      wa?: unknown;
      pay?: unknown;
      pt?: unknown;
    };

    if (typeof parsed.reg !== 'string' || typeof parsed.exp !== 'number') {
      return { valid: false, reason: 'invalid_token' };
    }
    if (nowMs > parsed.exp) {
      return { valid: false, reason: 'expired_token' };
    }
    const claims: SignedThankYouClaims | undefined =
      parsed.act === 1
        ? {
            active: true,
            member_id: typeof parsed.mem === 'string' ? parsed.mem : null,
            full_name: typeof parsed.nm === 'string' ? parsed.nm : undefined,
            email: typeof parsed.em === 'string' ? parsed.em : undefined,
            whatsapp_number: typeof parsed.wa === 'string' ? parsed.wa : undefined,
            payment_id: typeof parsed.pay === 'string' ? parsed.pay : null,
            profile_token: typeof parsed.pt === 'string' ? parsed.pt : null,
          }
        : undefined;
    return { valid: true, registrationId: parsed.reg, claims };
  } catch {
    return { valid: false, reason: 'invalid_token' };
  }
}

export function createSignedProfileToken(
  params: { leadId: string; memberId: string },
  signingSecret?: string,
  nowMs = Date.now(),
): string {
  const secret = signingSecret?.trim() || EPHEMERAL_FALLBACK_SIGNING_KEY;
  const expiresAt = nowMs + THANK_YOU_TOKEN_TTL_MS;
  const payload = Buffer.from(
    JSON.stringify({
      scope: 'profile_completion',
      lead: params.leadId,
      mem: params.memberId,
      exp: expiresAt,
    }),
    'utf8',
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySignedProfileToken(
  token: string | undefined,
  signingSecret?: string,
  nowMs = Date.now(),
): {
  valid: boolean;
  leadId?: string;
  memberId?: string;
  reason?: 'missing_token' | 'invalid_token' | 'expired_token';
} {
  if (!token || typeof token !== 'string' || !token.trim()) {
    return { valid: false, reason: 'missing_token' };
  }
  const parts = token.trim().split('.');
  if (parts.length !== 2) {
    return { valid: false, reason: 'invalid_token' };
  }
  const [payloadB64, providedSig] = parts;
  if (!payloadB64 || !providedSig) {
    return { valid: false, reason: 'invalid_token' };
  }

  const secret = signingSecret?.trim() || EPHEMERAL_FALLBACK_SIGNING_KEY;
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(providedSig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { valid: false, reason: 'invalid_token' };
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8'),
    ) as { scope?: unknown; lead?: unknown; mem?: unknown; exp?: unknown };
    if (
      parsed.scope !== 'profile_completion' ||
      typeof parsed.lead !== 'string' ||
      typeof parsed.mem !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return { valid: false, reason: 'invalid_token' };
    }
    if (nowMs > parsed.exp) {
      return { valid: false, reason: 'expired_token' };
    }
    return { valid: true, leadId: parsed.lead, memberId: parsed.mem };
  } catch {
    return { valid: false, reason: 'invalid_token' };
  }
}

export interface RegistrationStoreDeps {
  makeWebhookUrl?: string;
  makeWebhookSecret?: string;
  makeConfig?: MakeScenarioConfig;
  supabaseConfig?: SupabaseConfig;
  popupGoogleSheetsUrl?: string;
  popupLeadsFilePath?: string;
  razorpayKeyId?: string;
  razorpayKeySecret?: string;
  razorpayPlanId?: string;
  razorpayCheckoutUrl?: string;
  thankYouTokenSecret?: string;
  checkExistingPaidOnRazorpay?: boolean;
  fetchFn?: typeof fetch;
}

export interface RegistrationServiceOptions {
  stateFilePath?: string;
}

interface PersistedRegistrationState {
  memberSeq: number;
  subSeq: number;
  paySeq: number;
  records: RegistrationRecord[];
  welcomeDispatchedKeys: string[];
  processedWebhookEventIds: string[];
}

export class RegistrationService {
  private readonly recordsById = new Map<string, RegistrationRecord>();
  private readonly idempotencyMap = new Map<string, string>();
  private readonly fingerprintMap = new Map<
    string,
    { registrationId: string; timestampMs: number }
  >();
  private readonly subscriptionToRegId = new Map<string, string>();
  private readonly orderToRegId = new Map<string, string>();
  private readonly welcomeDispatchedKeys = new Set<string>();
  private readonly processedWebhookEventIds = new Set<string>();
  private readonly stateFilePath?: string;
  private memberSeq = 0;
  private subSeq = 0;
  private paySeq = 0;

  constructor(options: RegistrationServiceOptions = {}) {
    this.stateFilePath = options.stateFilePath;
    if (this.stateFilePath) {
      this.hydrateFromDisk();
    }
  }

  private hydrateFromDisk(): void {
    if (!this.stateFilePath || !fs.existsSync(this.stateFilePath)) return;
    try {
      const raw = fs.readFileSync(this.stateFilePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedRegistrationState>;
      if (typeof parsed.memberSeq === 'number') this.memberSeq = parsed.memberSeq;
      if (typeof parsed.subSeq === 'number') this.subSeq = parsed.subSeq;
      if (typeof parsed.paySeq === 'number') this.paySeq = parsed.paySeq;
      if (Array.isArray(parsed.records)) {
        for (const rec of parsed.records) {
          if (!rec?.registration_id) continue;
          this.recordsById.set(rec.registration_id, rec);
          if (rec.razorpay_subscription_id) {
            this.subscriptionToRegId.set(rec.razorpay_subscription_id, rec.registration_id);
          }
          if (rec.razorpay_order_id) {
            this.orderToRegId.set(rec.razorpay_order_id, rec.registration_id);
          }
        }
      }
      if (Array.isArray(parsed.welcomeDispatchedKeys)) {
        for (const k of parsed.welcomeDispatchedKeys) {
          if (typeof k === 'string' && k) this.welcomeDispatchedKeys.add(k);
        }
      }
      if (Array.isArray(parsed.processedWebhookEventIds)) {
        for (const id of parsed.processedWebhookEventIds) {
          if (typeof id === 'string' && id) this.processedWebhookEventIds.add(id);
        }
      }
    } catch {
      // Ignore corrupt/unreadable state file on startup and start fresh
    }
  }

  private persistToDisk(): void {
    if (!this.stateFilePath) return;
    try {
      fs.mkdirSync(path.dirname(this.stateFilePath), { recursive: true });
      const snapshot: PersistedRegistrationState = {
        memberSeq: this.memberSeq,
        subSeq: this.subSeq,
        paySeq: this.paySeq,
        records: Array.from(this.recordsById.values()).slice(-2000),
        welcomeDispatchedKeys: Array.from(this.welcomeDispatchedKeys).slice(-2000),
        processedWebhookEventIds: Array.from(this.processedWebhookEventIds).slice(-5000),
      };
      const tmpPath = `${this.stateFilePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(snapshot, null, 2), 'utf8');
      fs.renameSync(tmpPath, this.stateFilePath);
    } catch {
      // Never crash a live request due to local disk write issues
    }
  }

  private buildThankYouClaims(record: RegistrationRecord): SignedThankYouClaims {
    return {
      active: record.membership_active && record.payment_status === 'active',
      member_id: record.member_id,
      full_name: record.data.full_name,
      email: record.data.email,
      whatsapp_number: record.data.whatsapp_number,
      payment_id: record.razorpay_payment_id || record.registration_id,
      profile_token: record.profile_token,
    };
  }

  private createFallbackRecordFromExternal(params: {
    registrationId: string;
    fullName?: string;
    email?: string;
    whatsappRaw?: string;
    studentsInFamily?: string;
    userType?: string;
    subscriptionId?: string | null;
    orderId?: string | null;
    paymentId?: string | null;
    customerId?: string | null;
  }): RegistrationRecord {
    const nowIso = new Date().toISOString();
    const rawWa = (params.whatsappRaw || '').trim();
    const digitsOnly = rawWa.replace(/\D/g, '');
    const wa10 =
      digitsOnly.length === 12 && digitsOnly.startsWith('91')
        ? digitsOnly.slice(2)
        : digitsOnly.slice(-10);
    const waE164 = rawWa.startsWith('+')
      ? rawWa
      : wa10.length === 10
        ? `+91${wa10}`
        : rawWa;
    const normalizedUserType =
      params.userType?.toLowerCase() === 'parent' ? 'parent' : 'student';

    const record: RegistrationRecord = {
      registration_id: params.registrationId,
      lead_code: params.registrationId,
      member_id: null,
      subscription_code: params.subscriptionId ? this.nextSubscriptionCode() : null,
      payment_code: null,
      payment_status: 'pending_payment',
      membership_active: false,
      created_at: nowIso,
      updated_at: nowIso,
      last_event_timestamp_ms: 0,
      data: {
        full_name: (params.fullName || 'GrowX Member').trim(),
        email: (params.email || '').trim().toLowerCase(),
        country_code: '+91',
        whatsapp_number: wa10,
        whatsapp_e164: waE164,
        students_in_family: (params.studentsInFamily || '1').trim() as ValidatedRegistrationData['students_in_family'],
        user_type: normalizedUserType,
        marketing_consent: true,
        marketing_consent_timestamp: nowIso,
        submission_timestamp: nowIso,
        landing_page_source: '/',
        utm_params: {
          utm_source: '',
          utm_medium: '',
          utm_campaign: '',
          utm_term: '',
          utm_content: '',
        },
      },
      supabase_status: 'not_configured',
      make_webhook_status: 'not_configured',
      popup_sheet_status: 'not_configured',
      razorpay_key_id: null,
      razorpay_customer_id: params.customerId || null,
      razorpay_subscription_id: params.subscriptionId || null,
      razorpay_order_id: params.orderId || null,
      razorpay_payment_id: params.paymentId || null,
      checkout_url: null,
      thank_you_token: null,
      profile_token: null,
      welcome_notification_sent: false,
    };

    this.recordsById.set(record.registration_id, record);
    if (record.razorpay_subscription_id) {
      this.subscriptionToRegId.set(record.razorpay_subscription_id, record.registration_id);
    }
    if (record.razorpay_order_id) {
      this.orderToRegId.set(record.razorpay_order_id, record.registration_id);
    }
    return record;
  }

  private activateRecord(
    record: RegistrationRecord,
    params: {
      paymentId?: string | null;
      subscriptionId?: string | null;
      orderId?: string | null;
      customerId?: string | null;
      thankYouTokenSecret?: string;
      eventTimestampMs?: number;
    },
  ): WelcomeMemberDetails {
    record.payment_status = 'active';
    record.membership_active = true;
    if (params.paymentId) {
      record.razorpay_payment_id = params.paymentId;
    }
    if (params.subscriptionId) {
      record.razorpay_subscription_id = params.subscriptionId;
      this.subscriptionToRegId.set(params.subscriptionId, record.registration_id);
    }
    if (params.orderId) {
      record.razorpay_order_id = params.orderId;
      this.orderToRegId.set(params.orderId, record.registration_id);
    }
    if (params.customerId) {
      record.razorpay_customer_id = params.customerId;
    }
    if (!record.member_id) {
      record.member_id = this.nextMemberCode();
    }
    if (!record.payment_code) {
      record.payment_code = this.nextPaymentCode();
    }
    if (!record.profile_token) {
      record.profile_token = createSignedProfileToken(
        { leadId: record.lead_code, memberId: record.member_id },
        params.thankYouTokenSecret,
      );
    }
    if (!record.thank_you_token) {
      record.thank_you_token = createSignedThankYouToken(
        record.registration_id,
        params.thankYouTokenSecret,
        Date.now(),
        this.buildThankYouClaims(record),
      );
    }
    record.last_event_timestamp_ms = Math.max(
      record.last_event_timestamp_ms,
      params.eventTimestampMs ?? Date.now(),
    );
    record.updated_at = new Date().toISOString();
    this.persistToDisk();

    return {
      registration_id: record.registration_id,
      member_id: record.member_id,
      full_name: record.data.full_name,
      email: record.data.email,
      whatsapp_number: record.data.whatsapp_number,
      whatsapp_e164: record.data.whatsapp_e164,
      payment_id: record.razorpay_payment_id || record.registration_id,
      profile_token: record.profile_token,
      whatsapp_consent_granted: true,
    };
  }

  private nextMemberCode(): string {
    this.memberSeq += 1;
    return `GRX-MEM-${String(this.memberSeq).padStart(5, '0')}`;
  }

  private nextSubscriptionCode(): string {
    this.subSeq += 1;
    return `GRX-SUB-${String(this.subSeq).padStart(5, '0')}`;
  }

  private nextPaymentCode(): string {
    this.paySeq += 1;
    return `GRX-PAY-${String(this.paySeq).padStart(5, '0')}`;
  }

  getRecord(registrationId: string): RegistrationRecord | undefined {
    return this.recordsById.get(registrationId);
  }

  hasProcessedWebhookEvent(eventId: string): boolean {
    return this.processedWebhookEventIds.has(eventId);
  }

  /**
   * Atomically claims a one-time welcome notification dispatch for a verified paid member
   * so simultaneous checkout callbacks and Razorpay webhooks never send duplicate messages.
   */
  claimWelcomeDispatch(member: WelcomeMemberDetails): boolean {
    const key = (
      member.registration_id?.trim() ||
      member.payment_id?.trim() ||
      member.email?.trim().toLowerCase() ||
      ''
    );
    if (!key) return false;
    if (this.welcomeDispatchedKeys.has(key)) return false;

    const record = this.recordsById.get(member.registration_id);
    if (record?.welcome_notification_sent) {
      this.welcomeDispatchedKeys.add(key);
      return false;
    }

    this.welcomeDispatchedKeys.add(key);
    if (record) {
      record.welcome_notification_sent = true;
    }
    this.persistToDisk();
    return true;
  }

  async processRegistration(
    rawInput: Partial<RegistrationSubmissionInput>,
    deps: RegistrationStoreDeps = {},
  ): Promise<RegistrationProcessResult> {
    const validation = validateRegistrationInput(rawInput);
    if (!validation.valid || !validation.data) {
      return {
        ok: false,
        statusCode: 400,
        errors: validation.errors,
        message: 'Please review the highlighted fields and try again.',
      };
    }

    const validated = validation.data;

    // 0. Guard against double-charging an already-active GrowX member (checks local durable store + Razorpay)
    const existingActiveLocal = this.findLocalActiveRecordByIdentity(
      validated.email,
      validated.whatsapp_number,
    );
    let existingActiveRecord = existingActiveLocal;

    if (!existingActiveRecord && deps.checkExistingPaidOnRazorpay) {
      const reconciled = await this.reconcilePaidMemberFromRazorpay(
        {
          email: validated.email,
          whatsappRaw: validated.whatsapp_number,
          fullName: validated.full_name,
        },
        {
          razorpayKeyId: deps.razorpayKeyId,
          razorpayKeySecret: deps.razorpayKeySecret,
          thankYouTokenSecret: deps.thankYouTokenSecret,
          fetchFn: deps.fetchFn,
        },
      );
      if (reconciled?.record) {
        existingActiveRecord = reconciled.record;
      }
    }

    if (
      existingActiveRecord &&
      existingActiveRecord.membership_active &&
      existingActiveRecord.payment_status === 'active'
    ) {
      if (!existingActiveRecord.thank_you_token) {
        existingActiveRecord.thank_you_token = createSignedThankYouToken(
          existingActiveRecord.registration_id,
          deps.thankYouTokenSecret,
          Date.now(),
          this.buildThankYouClaims(existingActiveRecord),
        );
        this.persistToDisk();
      }

      let profileCompleted = false;
      if (
        deps.checkExistingPaidOnRazorpay &&
        isSupabaseConfigured(deps.supabaseConfig)
      ) {
        const profileCheck = await findCompletedFamilyProfileInSupabase(
          {
            email: existingActiveRecord.data.email || validated.email,
            whatsapp10:
              existingActiveRecord.data.whatsapp_number ||
              validated.whatsapp_number,
          },
          { config: deps.supabaseConfig, fetchFn: deps.fetchFn },
        );
        profileCompleted = profileCheck.completed;
      }

      const redirectUrl = `/thank-you?token=${encodeURIComponent(existingActiveRecord.thank_you_token)}`;
      return {
        ok: true,
        statusCode: 200,
        duplicate: true,
        already_member: true,
        profile_completed: profileCompleted,
        message: profileCompleted
          ? 'You are already a GrowX Member! Aapki payment aur Detailed Family Profile dono already complete hain — dobara pay karne ki zaroorat nahi hai.'
          : 'You are already a GrowX Member! Aapki payment already verified hai — dobara pay karne ki zaroorat nahi hai.',
        record: {
          registration_id: existingActiveRecord.registration_id,
          lead_code: existingActiveRecord.lead_code,
          member_id: existingActiveRecord.member_id,
          payment_status: 'active',
          membership_active: true,
          already_member: true,
          profile_completed: profileCompleted,
          thank_you_token: existingActiveRecord.thank_you_token,
          redirect_url: redirectUrl,
          checkout_url: null,
          razorpay_configured: false,
          razorpay_checkout: null,
          supabase_status: existingActiveRecord.supabase_status,
          make_webhook_status: existingActiveRecord.make_webhook_status,
          popup_sheet_status: existingActiveRecord.popup_sheet_status,
          recurring_disclosure: RECURRING_DISCLOSURE,
        },
      };
    }

    const idempotencyKey =
      typeof rawInput.idempotency_key === 'string'
        ? rawInput.idempotency_key.trim().slice(0, 80)
        : '';

    // 1. Prevent duplicate submissions by explicit idempotency key
    if (idempotencyKey && this.idempotencyMap.has(idempotencyKey)) {
      const existingId = this.idempotencyMap.get(idempotencyKey)!;
      const existing = this.recordsById.get(existingId);
      if (existing) {
        return this.formatSuccess(existing, true);
      }
    }

    // 2. Prevent accidental double-submits for the same email + WhatsApp within the window
    const fingerprint = buildSubmissionFingerprint(
      validated.email,
      validated.whatsapp_e164,
    );
    const recent = this.fingerprintMap.get(fingerprint);
    if (recent && Date.now() - recent.timestampMs < DUPLICATE_WINDOW_MS) {
      const existing = this.recordsById.get(recent.registrationId);
      if (existing) {
        return this.formatSuccess(existing, true);
      }
    }

    const registrationId = `GX-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const nowIso = new Date().toISOString();

    const record: RegistrationRecord = {
      registration_id: registrationId,
      lead_code: registrationId,
      member_id: null,
      subscription_code: null,
      payment_code: null,
      payment_status: 'pending_payment',
      membership_active: false,
      created_at: nowIso,
      updated_at: nowIso,
      last_event_timestamp_ms: 0,
      data: validated,
      supabase_status: 'not_configured',
      make_webhook_status: 'not_configured',
      popup_sheet_status: 'not_configured',
      razorpay_key_id: null,
      razorpay_customer_id: null,
      razorpay_subscription_id: null,
      razorpay_order_id: null,
      razorpay_payment_id: null,
      checkout_url: null,
      thank_you_token: null,
      profile_token: null,
      welcome_notification_sent: false,
    };

    // Save pending registration BEFORE external calls so duplicate clicks are immediately guarded
    this.recordsById.set(registrationId, record);
    if (idempotencyKey) {
      this.idempotencyMap.set(idempotencyKey, registrationId);
    }
    this.fingerprintMap.set(fingerprint, {
      registrationId,
      timestampMs: Date.now(),
    });

    const fetchImpl = deps.fetchFn ?? fetch;

    // 3. Persist lead to Supabase PostgreSQL when configured (source of truth)
    let supabaseLeadUuid: string | null = null;
    if (isSupabaseConfigured(deps.supabaseConfig)) {
      const sbLead = await insertLeadToSupabase(
        {
          idempotency_key: idempotencyKey || null,
          submission_fingerprint: fingerprint,
          full_name: validated.full_name,
          email: validated.email,
          country_code: validated.country_code,
          whatsapp_number: validated.whatsapp_number,
          whatsapp_e164: validated.whatsapp_e164,
          students_in_family: validated.students_in_family,
          user_type: validated.user_type,
          lead_status: 'pending_payment',
          marketing_consent: validated.marketing_consent,
          marketing_consent_at: validated.marketing_consent_timestamp || null,
          landing_page_source: validated.landing_page_source,
          utm_source: validated.utm_params.utm_source,
          utm_medium: validated.utm_params.utm_medium,
          utm_campaign: validated.utm_params.utm_campaign,
          utm_term: validated.utm_params.utm_term,
          utm_content: validated.utm_params.utm_content,
        },
        { config: deps.supabaseConfig, fetchFn: fetchImpl },
      );
      if (sbLead.ok && sbLead.data?.[0]) {
        supabaseLeadUuid = sbLead.data[0].id;
        record.lead_code = sbLead.data[0].lead_code || registrationId;
        record.supabase_status = 'saved';
        // Also keep existing live "popup form" table synced (best-effort, non-blocking)
        void insertPopupFormToSupabase(
          {
            Name: validated.full_name,
            'Whatsaap No': validated.whatsapp_e164,
            email: validated.email,
            'No Students in family': String(validated.students_in_family),
            'student / parent': validated.user_type,
          },
          { config: deps.supabaseConfig, fetchFn: fetchImpl },
        );
      } else if (sbLead.status === 404) {
        // Live project uses the existing "popup form" table — save directly there
        const popupRes = await insertPopupFormToSupabase(
          {
            Name: validated.full_name,
            'Whatsaap No': validated.whatsapp_e164,
            email: validated.email,
            'No Students in family': String(validated.students_in_family),
            'student / parent': validated.user_type,
          },
          { config: deps.supabaseConfig, fetchFn: fetchImpl },
        );
        record.supabase_status = popupRes.ok ? 'saved' : 'failed';
      } else {
        record.supabase_status = 'failed';
      }
    }

    const sheetPayload = {
      registration_id: record.registration_id,
      lead_code: record.lead_code,
      sheet_name: 'Popup Leads',
      payment_status: record.payment_status,
      membership_active: false,
      full_name: sanitizeSpreadsheetText(validated.full_name, 100),
      email: sanitizeSpreadsheetText(validated.email, 160),
      country_code: validated.country_code,
      whatsapp_number: validated.whatsapp_number,
      whatsapp_e164: validated.whatsapp_e164,
      students_in_family: validated.students_in_family,
      user_type: validated.user_type,
      marketing_consent: validated.marketing_consent,
      marketing_consent_timestamp: validated.marketing_consent_timestamp || '',
      submission_timestamp: validated.submission_timestamp,
      landing_page_source: sanitizeSpreadsheetText(
        validated.landing_page_source,
        240,
      ),
      utm_source: validated.utm_params.utm_source,
      utm_medium: validated.utm_params.utm_medium,
      utm_campaign: validated.utm_params.utm_campaign,
      utm_term: validated.utm_params.utm_term,
      utm_content: validated.utm_params.utm_content,
    };

    // 3a. Forward structured registration to Make.com Scenario 1 (Lead Sync -> Google Sheets CRM)
    const makeConfig: MakeScenarioConfig = deps.makeConfig ?? {
      ...getMakeScenarioConfigFromEnv(),
      ...(deps.makeWebhookUrl ? { defaultWebhookUrl: deps.makeWebhookUrl } : {}),
      ...(deps.makeWebhookSecret ? { webhookSecret: deps.makeWebhookSecret } : {}),
    };
    const hasCustomLegacyMakeUrl = Boolean(deps.makeWebhookUrl?.trim());
    if (hasCustomLegacyMakeUrl || makeConfig.leadWebhookUrl || makeConfig.defaultWebhookUrl) {
      const makeOutcome = await dispatchMakeScenarioEvent({
        scenario: 'scenario_1_lead_sync',
        eventType: 'lead.created',
        idempotencyKey: `lead-created:${record.lead_code}`,
        payload: {
          ...sheetPayload,
          sheet_name: 'Leads',
        },
        config: makeConfig,
        supabaseConfig: deps.supabaseConfig,
        fetchFn: fetchImpl,
      });
      record.make_webhook_status = makeOutcome.status;
    }

    // 3b. Forward Signup Popup lead directly to its own separate Google Sheet Web App (Popup Leads)
    const popupSheetUrl = deps.popupGoogleSheetsUrl?.trim();
    if (popupSheetUrl && isAllowedOutboundWebhookUrl(popupSheetUrl)) {
      try {
        const sheetRes = await fetchImpl(popupSheetUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(sheetPayload),
          redirect: 'follow',
          signal: AbortSignal.timeout(8000),
        });
        record.popup_sheet_status = sheetRes.ok ? 'sent' : 'failed';
      } catch {
        record.popup_sheet_status = 'failed';
      }
    }

    // 3c. Optional local JSON persistence backup when configured by server
    if (deps.popupLeadsFilePath) {
      try {
        const dir = path.dirname(deps.popupLeadsFilePath);
        if (!fs.existsSync(dir)) {
          fs.mkdirSync(dir, { recursive: true });
        }
        let existing: unknown[] = [];
        if (fs.existsSync(deps.popupLeadsFilePath)) {
          const parsed = JSON.parse(fs.readFileSync(deps.popupLeadsFilePath, 'utf8'));
          if (Array.isArray(parsed)) existing = parsed;
        }
        existing.push({
          ...sheetPayload,
          popup_sheet_status: record.popup_sheet_status,
          saved_at: nowIso,
        });
        fs.writeFileSync(
          deps.popupLeadsFilePath,
          JSON.stringify(existing, null, 2),
          'utf8',
        );
      } catch {
        // Never fail a user registration due to local backup write issues
      }
    }

    // 4. Create Razorpay subscription (when Plan ID is configured) or ₹99 Order (when Key ID + Secret are configured)
    const keyId = deps.razorpayKeyId?.trim();
    const keySecret = deps.razorpayKeySecret?.trim();
    const planId = deps.razorpayPlanId?.trim();

    if (keyId && keySecret && planId) {
      try {
        const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
        const rzRes = await fetchImpl('https://api.razorpay.com/v1/subscriptions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Basic ${authHeader}`,
          },
          body: JSON.stringify({
            plan_id: planId,
            total_count: 120,
            quantity: 1,
            customer_notify: 1,
            notes: {
              registration_id: record.registration_id,
              full_name: validated.full_name,
              email: validated.email,
              whatsapp_e164: validated.whatsapp_e164,
              students_in_family: validated.students_in_family,
              user_type: validated.user_type,
            },
          }),
          signal: AbortSignal.timeout(8000),
        });

        if (rzRes.ok) {
          const rzJson = (await rzRes.json()) as {
            id?: string;
            short_url?: string;
            plan?: { item?: { amount?: number } };
          };
          const planAmountPaise =
            typeof rzJson.plan?.item?.amount === 'number' && rzJson.plan.item.amount > 0
              ? rzJson.plan.item.amount
              : 9900;
          if (rzJson.id) {
            record.razorpay_key_id = keyId;
            record.razorpay_subscription_id = rzJson.id;
            record.razorpay_plan_amount_paise = planAmountPaise;
            record.subscription_code = this.nextSubscriptionCode();
            this.subscriptionToRegId.set(rzJson.id, record.registration_id);

            if (supabaseLeadUuid && isSupabaseConfigured(deps.supabaseConfig)) {
              const subUpsert = await upsertSubscriptionToSupabase(
                {
                  lead_id: supabaseLeadUuid,
                  razorpay_subscription_id: rzJson.id,
                  razorpay_plan_id: planId,
                  short_url: rzJson.short_url || null,
                  amount_paise: planAmountPaise,
                  currency: 'INR',
                  status: 'created',
                },
                { config: deps.supabaseConfig, fetchFn: fetchImpl },
              );
              if (subUpsert.ok && subUpsert.data?.[0]?.subscription_code) {
                record.subscription_code = subUpsert.data[0].subscription_code;
              }
            }
          }
          if (rzJson.short_url && isAllowedOutboundWebhookUrl(rzJson.short_url)) {
            record.checkout_url = rzJson.short_url;
          }
        }
      } catch {
        // Leave checkout fields null so client shows clean pending-payment fallback
      }
    } else if (keyId && keySecret) {
      try {
        const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
        const rzOrderRes = await fetchImpl('https://api.razorpay.com/v1/orders', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Basic ${authHeader}`,
          },
          body: JSON.stringify({
            amount: 9900, // Server-enforced ₹99.00 in paise (never client-controlled)
            currency: 'INR',
            receipt: record.registration_id,
            notes: {
              registration_id: record.registration_id,
              full_name: validated.full_name,
              email: validated.email,
              whatsapp_e164: validated.whatsapp_e164,
              students_in_family: validated.students_in_family,
              user_type: validated.user_type,
            },
          }),
          signal: AbortSignal.timeout(8000),
        });

        if (rzOrderRes.ok) {
          const orderJson = (await rzOrderRes.json()) as { id?: string };
          if (orderJson.id) {
            record.razorpay_key_id = keyId;
            record.razorpay_order_id = orderJson.id;
            this.orderToRegId.set(orderJson.id, record.registration_id);
          }
        }
      } catch {
        // Leave checkout fields null so client shows clean pending-payment fallback
      }
    } else if (
      deps.razorpayCheckoutUrl &&
      isAllowedOutboundWebhookUrl(deps.razorpayCheckoutUrl)
    ) {
      record.checkout_url = deps.razorpayCheckoutUrl.trim();
    }

    record.updated_at = new Date().toISOString();
    this.persistToDisk();
    return this.formatSuccess(record, false);
  }

  /**
   * Handles verified Razorpay webhooks ONLY.
   * - Duplicate event protection via eventId (`x-razorpay-event-id` or deterministic fallback).
   * - Out-of-order protection via `created_at` (older `payment.failed` cannot overwrite newer `active`).
   * - CRITICAL: `subscription.authenticated` ONLY records mandate authentication (`authenticated`, NOT `active`).
   *   Membership activates ONLY on verified payment confirmation (`subscription.activated`, `subscription.charged`, `payment.captured`).
   */
  handleVerifiedRazorpayEvent(
    payload: {
      event?: string;
      created_at?: number;
      payload?: {
        subscription?: {
          entity?: {
            id?: string;
            customer_id?: string;
            plan_id?: string;
            status?: string;
            short_url?: string;
            paid_count?: number;
            total_count?: number;
            current_start?: number;
            current_end?: number;
            charge_at?: number;
            ended_at?: number;
            notes?: {
              registration_id?: string;
              full_name?: string;
              email?: string;
              whatsapp_e164?: string;
            };
          };
        };
        payment?: {
          entity?: {
            id?: string;
            customer_id?: string;
            email?: string;
            contact?: string;
            amount?: number;
            currency?: string;
            method?: string;
            status?: string;
            error_description?: string;
            notes?: {
              registration_id?: string;
              full_name?: string;
              email?: string;
              whatsapp_e164?: string;
            };
          };
        };
      };
    },
    thankYouTokenSecret?: string,
    eventId?: string,
    supabaseDeps?: { config?: SupabaseConfig; fetchFn?: typeof fetch },
  ): {
    handled: boolean;
    duplicate?: boolean;
    ignored_out_of_order?: boolean;
    event_type?: string;
    registration_id?: string;
    member_id?: string | null;
    payment_status?: PaymentStatus;
    thank_you_token?: string | null;
    profile_token?: string | null;
    welcome_member?: WelcomeMemberDetails;
  } {
    const event = payload.event || '';
    const subEntity = payload.payload?.subscription?.entity;
    const payEntity = payload.payload?.payment?.entity;

    const effectiveEventId =
      eventId?.trim() ||
      (event
        ? `${event}:${subEntity?.id || ''}:${payEntity?.id || ''}:${payload.created_at || ''}`
        : '');

    if (effectiveEventId && this.processedWebhookEventIds.has(effectiveEventId)) {
      return {
        handled: false,
        duplicate: true,
        event_type: event,
      };
    }

    const notes = subEntity?.notes || payEntity?.notes;
    const regId =
      subEntity?.notes?.registration_id ||
      payEntity?.notes?.registration_id ||
      (subEntity?.id ? this.subscriptionToRegId.get(subEntity.id) : undefined);

    const eventTimestampMs =
      typeof payload.created_at === 'number' && payload.created_at > 0
        ? payload.created_at * 1000
        : Date.now();

    // Mandate authentication (`subscription.authenticated`) MUST NOT activate membership!
    const isMandateAuthenticatedOnly = event === 'subscription.authenticated';
    const isPaymentAuthorizedOnly = event === 'payment.authorized';
    const isActivationEvent =
      event === 'subscription.activated' ||
      event === 'subscription.charged' ||
      event === 'subscription.resumed' ||
      event === 'payment.captured';
    const isPendingEvent = event === 'subscription.pending';
    const isPausedEvent = event === 'subscription.paused';
    const isHaltedEvent = event === 'subscription.halted';
    const isCancelledEvent = event === 'subscription.cancelled';
    const isFailedEvent = event === 'payment.failed';

    let record = regId ? this.recordsById.get(regId) : undefined;

    const toIsoFromUnix = (ts?: number): string | null =>
      typeof ts === 'number' && ts > 0 ? new Date(ts * 1000).toISOString() : null;

    const resolveSubscriptionStatus = ():
      | 'created'
      | 'authenticated'
      | 'active'
      | 'pending'
      | 'halted'
      | 'paused'
      | 'cancelled'
      | 'completed'
      | 'expired' => {
      if (isActivationEvent) return 'active';
      if (isMandateAuthenticatedOnly) return 'authenticated';
      if (isPausedEvent) return 'paused';
      if (isCancelledEvent) return 'cancelled';
      if (isHaltedEvent) return 'halted';
      if (isPendingEvent) return 'pending';
      const rawStatus = subEntity?.status?.toLowerCase();
      if (
        rawStatus === 'created' ||
        rawStatus === 'authenticated' ||
        rawStatus === 'active' ||
        rawStatus === 'pending' ||
        rawStatus === 'halted' ||
        rawStatus === 'paused' ||
        rawStatus === 'cancelled' ||
        rawStatus === 'completed' ||
        rawStatus === 'expired'
      ) {
        return rawStatus;
      }
      return 'created';
    };

    const syncWebhookEventAndStateToSupabase = (
      processingStatus: 'received' | 'processed' | 'ignored_out_of_order',
      targetRecord?: RegistrationRecord,
    ) => {
      const sbCfg = supabaseDeps?.config;
      if (!isSupabaseConfigured(sbCfg)) return;

      const resolvedSubId = subEntity?.id || targetRecord?.razorpay_subscription_id || null;
      const resolvedPayId = payEntity?.id || targetRecord?.razorpay_payment_id || null;
      const resolvedCustId =
        subEntity?.customer_id ||
        payEntity?.customer_id ||
        targetRecord?.razorpay_customer_id ||
        null;
      const resolvedEmail =
        targetRecord?.data?.email || notes?.email || payEntity?.email || null;
      const nowIso = new Date().toISOString();

      void recordWebhookEventInSupabase(
        {
          razorpay_event_id: effectiveEventId || `evt-${Date.now()}`,
          event_type: event || 'unknown',
          event_created_at: new Date(eventTimestampMs).toISOString(),
          razorpay_subscription_id: resolvedSubId,
          razorpay_payment_id: resolvedPayId,
          signature_verified: true,
          processing_status: processingStatus,
          payload_sanitized: {
            event: event || 'unknown',
            registration_id: targetRecord?.registration_id || regId || null,
            member_id: targetRecord?.member_id || null,
            subscription_id: resolvedSubId,
            payment_id: resolvedPayId,
            customer_id: resolvedCustId,
            plan_id: subEntity?.plan_id || null,
            amount_paise: payEntity?.amount || targetRecord?.razorpay_plan_amount_paise || null,
            method: payEntity?.method || null,
            status: resolveSubscriptionStatus(),
          },
          error_message: isFailedEvent ? payEntity?.error_description || null : null,
          processed_at: nowIso,
        },
        supabaseDeps,
      );

      if (processingStatus === 'processed' && resolvedSubId) {
        const planId =
          subEntity?.plan_id?.trim() ||
          process.env.RAZORPAY_PLAN_ID?.trim() ||
          'plan_growx';
        const amountPaise =
          typeof payEntity?.amount === 'number' && payEntity.amount > 0
            ? payEntity.amount
            : targetRecord?.razorpay_plan_amount_paise || 9900;

        void upsertSubscriptionToSupabase(
          {
            razorpay_subscription_id: resolvedSubId,
            razorpay_customer_id: resolvedCustId,
            razorpay_plan_id: planId,
            short_url: subEntity?.short_url || targetRecord?.checkout_url || null,
            amount_paise: amountPaise,
            currency: payEntity?.currency || 'INR',
            status: resolveSubscriptionStatus(),
            paid_count:
              typeof subEntity?.paid_count === 'number'
                ? subEntity.paid_count
                : isActivationEvent
                  ? 1
                  : 0,
            total_count:
              typeof subEntity?.total_count === 'number' ? subEntity.total_count : 120,
            current_start: toIsoFromUnix(subEntity?.current_start),
            current_end: toIsoFromUnix(subEntity?.current_end),
            charge_at: toIsoFromUnix(subEntity?.charge_at),
            ended_at: toIsoFromUnix(subEntity?.ended_at),
            last_event_at: new Date(eventTimestampMs).toISOString(),
            updated_at: nowIso,
          },
          supabaseDeps,
        );
      }

      if (processingStatus === 'processed') {
        const nextLeadStatus = isActivationEvent
          ? 'converted'
          : isCancelledEvent
            ? 'cancelled'
            : isFailedEvent
              ? 'payment_failed'
              : null;
        if (nextLeadStatus) {
          void updateLeadStatusInSupabase(
            {
              leadCode: targetRecord?.lead_code || null,
              email: resolvedEmail,
              leadStatus: nextLeadStatus,
            },
            supabaseDeps,
          );
        }
      }
    };

    if (!record) {
      if (effectiveEventId) {
        this.processedWebhookEventIds.add(effectiveEventId);
      }
      if (
        isActivationEvent &&
        (notes || payEntity?.email || payEntity?.contact || subEntity?.id)
      ) {
        const fallbackRegId =
          regId || subEntity?.id || payEntity?.id || 'GROWX-MEMBER';
        record = this.createFallbackRecordFromExternal({
          registrationId: fallbackRegId,
          fullName: notes?.full_name || 'GrowX Member',
          email: notes?.email || payEntity?.email || '',
          whatsappRaw: notes?.whatsapp_e164 || payEntity?.contact || '',
          subscriptionId: subEntity?.id || null,
          paymentId: payEntity?.id || null,
          customerId: subEntity?.customer_id || payEntity?.customer_id || null,
        });
        const welcomeMember = this.activateRecord(record, {
          paymentId: payEntity?.id || null,
          subscriptionId: subEntity?.id || null,
          customerId: subEntity?.customer_id || payEntity?.customer_id || null,
          thankYouTokenSecret,
          eventTimestampMs,
        });
        syncWebhookEventAndStateToSupabase('processed', record);
        return {
          handled: true,
          event_type: event,
          registration_id: record.registration_id,
          member_id: record.member_id,
          payment_status: 'active',
          thank_you_token: record.thank_you_token,
          profile_token: record.profile_token,
          welcome_member: welcomeMember,
        };
      }
      // Still track webhook + subscription status in Supabase even when local memory has no matching registration (e.g. post-restart pause/cancel/fail)
      const isLifecycleEvent =
        isMandateAuthenticatedOnly ||
        isPaymentAuthorizedOnly ||
        isPendingEvent ||
        isPausedEvent ||
        isCancelledEvent ||
        isHaltedEvent ||
        isFailedEvent;
      syncWebhookEventAndStateToSupabase(
        isLifecycleEvent ? 'processed' : 'received',
      );
      this.persistToDisk();
      return { handled: false, event_type: event };
    }

    // Out-of-order protection: ignore older failure/pending events if a newer verified active event already ran
    if (
      record.last_event_timestamp_ms > 0 &&
      eventTimestampMs < record.last_event_timestamp_ms &&
      (isFailedEvent || isPendingEvent || isMandateAuthenticatedOnly || isPaymentAuthorizedOnly)
    ) {
      if (effectiveEventId) {
        this.processedWebhookEventIds.add(effectiveEventId);
      }
      syncWebhookEventAndStateToSupabase('ignored_out_of_order', record);
      return {
        handled: false,
        ignored_out_of_order: true,
        event_type: event,
        registration_id: record.registration_id,
        member_id: record.member_id,
        payment_status: record.payment_status,
      };
    }

    if (effectiveEventId) {
      this.processedWebhookEventIds.add(effectiveEventId);
    }

    if (subEntity?.customer_id || payEntity?.customer_id) {
      record.razorpay_customer_id =
        subEntity?.customer_id || payEntity?.customer_id || record.razorpay_customer_id;
    }
    if (subEntity?.id && !record.razorpay_subscription_id) {
      record.razorpay_subscription_id = subEntity.id;
      this.subscriptionToRegId.set(subEntity.id, record.registration_id);
    }
    if (payEntity?.id) {
      record.razorpay_payment_id = payEntity.id;
      if (!record.payment_code) {
        record.payment_code = this.nextPaymentCode();
      }
    }

    if (isMandateAuthenticatedOnly) {
      // Mandate authenticated != payment captured. Keep membership inactive until verified payment arrives.
      if (!record.membership_active) {
        record.payment_status = 'authenticated';
        record.membership_active = false;
      }
      record.last_event_timestamp_ms = Math.max(record.last_event_timestamp_ms, eventTimestampMs);
      record.updated_at = new Date().toISOString();
      this.persistToDisk();
      syncWebhookEventAndStateToSupabase('processed', record);
      return {
        handled: true,
        event_type: event,
        registration_id: record.registration_id,
        member_id: record.member_id,
        payment_status: record.payment_status,
        thank_you_token: record.thank_you_token,
      };
    }

    if (isPaymentAuthorizedOnly || isPendingEvent) {
      if (!record.membership_active) {
        record.payment_status = 'pending_payment';
      }
      record.last_event_timestamp_ms = Math.max(record.last_event_timestamp_ms, eventTimestampMs);
      record.updated_at = new Date().toISOString();
      this.persistToDisk();
      syncWebhookEventAndStateToSupabase('processed', record);
      return {
        handled: true,
        event_type: event,
        registration_id: record.registration_id,
        member_id: record.member_id,
        payment_status: record.payment_status,
        thank_you_token: record.thank_you_token,
      };
    }

    if (isActivationEvent) {
      const welcomeMember = this.activateRecord(record, {
        paymentId: payEntity?.id || record.razorpay_payment_id,
        subscriptionId: subEntity?.id || record.razorpay_subscription_id,
        customerId: subEntity?.customer_id || payEntity?.customer_id || record.razorpay_customer_id,
        thankYouTokenSecret,
        eventTimestampMs,
      });
      syncWebhookEventAndStateToSupabase('processed', record);
      return {
        handled: true,
        event_type: event,
        registration_id: record.registration_id,
        member_id: record.member_id,
        payment_status: record.payment_status,
        thank_you_token: record.thank_you_token,
        profile_token: record.profile_token,
        welcome_member: welcomeMember,
      };
    }

    if (isPausedEvent) {
      record.payment_status = 'paused';
      record.membership_active = false;
      record.last_event_timestamp_ms = Math.max(record.last_event_timestamp_ms, eventTimestampMs);
      record.updated_at = new Date().toISOString();
      this.persistToDisk();
      syncWebhookEventAndStateToSupabase('processed', record);
      return {
        handled: true,
        event_type: event,
        registration_id: record.registration_id,
        member_id: record.member_id,
        payment_status: record.payment_status,
        thank_you_token: null,
      };
    }

    if (isCancelledEvent) {
      record.payment_status = 'cancelled';
      record.membership_active = false;
      record.thank_you_token = null;
      record.last_event_timestamp_ms = Math.max(record.last_event_timestamp_ms, eventTimestampMs);
      record.updated_at = new Date().toISOString();
      this.persistToDisk();
      syncWebhookEventAndStateToSupabase('processed', record);
      return {
        handled: true,
        event_type: event,
        registration_id: record.registration_id,
        member_id: record.member_id,
        payment_status: record.payment_status,
        thank_you_token: null,
      };
    }

    if (isHaltedEvent) {
      record.payment_status = 'halted';
      record.membership_active = false;
      record.thank_you_token = null;
      record.last_event_timestamp_ms = Math.max(record.last_event_timestamp_ms, eventTimestampMs);
      record.updated_at = new Date().toISOString();
      this.persistToDisk();
      syncWebhookEventAndStateToSupabase('processed', record);
      return {
        handled: true,
        event_type: event,
        registration_id: record.registration_id,
        member_id: record.member_id,
        payment_status: record.payment_status,
        thank_you_token: null,
      };
    }

    if (isFailedEvent) {
      record.payment_status = 'payment_failed';
      record.membership_active = false;
      record.thank_you_token = null;
      record.last_event_timestamp_ms = Math.max(record.last_event_timestamp_ms, eventTimestampMs);
      record.updated_at = new Date().toISOString();
      this.persistToDisk();
      syncWebhookEventAndStateToSupabase('processed', record);
      return {
        handled: true,
        event_type: event,
        registration_id: record.registration_id,
        member_id: record.member_id,
        payment_status: record.payment_status,
        thank_you_token: null,
      };
    }

    syncWebhookEventAndStateToSupabase('received', record);
    return {
      handled: false,
      event_type: event,
      registration_id: record.registration_id,
      member_id: record.member_id,
    };
  }

  /**
   * Verifies a Razorpay checkout callback payload (Subscription OR Order) using RAZORPAY_KEY_SECRET
   * and issues a signed /thank-you redirect token ONLY when payment is cryptographically verified.
   */
  verifyRazorpayPaymentCallback(
    input: {
      registration_id?: string;
      razorpay_payment_id?: string;
      razorpay_subscription_id?: string;
      razorpay_order_id?: string;
      razorpay_signature?: string;
    },
    deps: { razorpayKeySecret?: string; thankYouTokenSecret?: string },
  ): {
    ok: boolean;
    statusCode: number;
    message?: string;
    redirect_url?: string;
    thank_you_token?: string;
    welcome_member?: WelcomeMemberDetails;
  } {
    const keySecret =
      typeof deps.razorpayKeySecret === 'string'
        ? deps.razorpayKeySecret.trim()
        : '';
    if (!keySecret) {
      return {
        ok: false,
        statusCode: 503,
        message: 'Razorpay payment verification secret is not configured.',
      };
    }

    const clientSubId =
      typeof input.razorpay_subscription_id === 'string'
        ? input.razorpay_subscription_id.trim()
        : '';
    const clientOrderId =
      typeof input.razorpay_order_id === 'string'
        ? input.razorpay_order_id.trim()
        : '';
    const paymentId =
      typeof input.razorpay_payment_id === 'string'
        ? input.razorpay_payment_id.trim()
        : '';
    const signature =
      typeof input.razorpay_signature === 'string'
        ? input.razorpay_signature.trim()
        : '';
    const providedRegId =
      typeof input.registration_id === 'string'
        ? input.registration_id.trim()
        : '';

    const mappedRegId =
      (clientSubId ? this.subscriptionToRegId.get(clientSubId) : undefined) ||
      (clientOrderId ? this.orderToRegId.get(clientOrderId) : undefined);

    if (mappedRegId && providedRegId && mappedRegId !== providedRegId) {
      return {
        ok: false,
        statusCode: 403,
        message: 'Payment reference does not match the registration record.',
      };
    }

    const regId = mappedRegId || providedRegId;
    const record = regId ? this.recordsById.get(regId) : undefined;

    const serverSubId = record?.razorpay_subscription_id?.trim() || '';
    const serverOrderId = record?.razorpay_order_id?.trim() || '';

    if (serverSubId && clientSubId && serverSubId !== clientSubId) {
      return {
        ok: false,
        statusCode: 403,
        message: 'Payment subscription does not match the registration record.',
      };
    }

    if (!serverSubId && serverOrderId && clientOrderId && serverOrderId !== clientOrderId) {
      return {
        ok: false,
        statusCode: 403,
        message: 'Payment order does not match the registration record.',
      };
    }

    // Prefer the authoritative server-stored subscription_id / order_id when available
    const effectiveSubId = serverSubId || clientSubId;
    const effectiveOrderId = !effectiveSubId ? serverOrderId || clientOrderId : clientOrderId;

    const isSubscriptionFlow = Boolean(effectiveSubId);
    const isOrderFlow = !isSubscriptionFlow && Boolean(effectiveOrderId);

    const isValidSubSig = isSubscriptionFlow
      ? verifyRazorpaySubscriptionCallbackSignature(
          paymentId,
          effectiveSubId,
          signature,
          keySecret,
        )
      : false;
    const isValidOrderSig = Boolean(effectiveOrderId)
      ? verifyRazorpayOrderCallbackSignature(
          effectiveOrderId,
          paymentId,
          signature,
          keySecret,
        )
      : false;
    const isValidSig = isValidSubSig || isValidOrderSig;

    if (!isValidSig) {
      console.warn('[Razorpay Verify] Signature verification failed', {
        flow: isSubscriptionFlow ? 'subscription' : isOrderFlow ? 'order' : 'unknown',
        hasPaymentId: Boolean(paymentId),
        hasSubscriptionId: Boolean(effectiveSubId),
        hasOrderId: Boolean(effectiveOrderId),
        hasSignature: Boolean(signature),
        signatureLength: signature.length,
        hasServerRecord: Boolean(record),
      });
      return {
        ok: false,
        statusCode: 401,
        message: 'Payment signature verification failed.',
      };
    }

    if (!regId || !record) {
      return {
        ok: false,
        statusCode: 404,
        message: 'Registration record not found for this payment.',
      };
    }

    const welcomeMember = this.activateRecord(record, {
      paymentId,
      subscriptionId: isSubscriptionFlow ? effectiveSubId : undefined,
      orderId: isOrderFlow ? effectiveOrderId : undefined,
      thankYouTokenSecret: deps.thankYouTokenSecret,
    });

    if (isSupabaseConfigured()) {
      const nowIso = new Date().toISOString();
      if (isSubscriptionFlow && effectiveSubId) {
        void upsertSubscriptionToSupabase({
          razorpay_subscription_id: effectiveSubId,
          razorpay_customer_id: record.razorpay_customer_id || null,
          razorpay_plan_id: process.env.RAZORPAY_PLAN_ID?.trim() || 'plan_growx',
          short_url: record.checkout_url || null,
          amount_paise: record.razorpay_plan_amount_paise || 9900,
          currency: 'INR',
          status: 'active',
          paid_count: 1,
          last_event_at: nowIso,
          updated_at: nowIso,
        });
      }
      void updateLeadStatusInSupabase({
        leadCode: record.lead_code,
        email: record.data.email,
        leadStatus: 'converted',
      });
    }

    return {
      ok: true,
      statusCode: 200,
      thank_you_token: record.thank_you_token!,
      redirect_url: `/thank-you?token=${encodeURIComponent(record.thank_you_token!)}`,
      welcome_member: welcomeMember,
    };
  }

  /**
   * Authoritative async verification for Razorpay Checkout callbacks:
   * 1. Runs cryptographic HMAC signature verification first (fast path).
   * 2. If signature is valid but the local RAM/disk record was lost (e.g., server restart or multi-worker Hostinger),
   *    OR if a real UPI/subscription checkout flow returns without matching client signature,
   *    verifies payment/subscription status directly against Razorpay's authoritative server API
   *    (`GET /v1/subscriptions/{id}` and/or `GET /v1/payments/{id}`) using server-only Key ID + Secret.
   */
  async verifyRazorpayPaymentCallbackAsync(
    input: {
      registration_id?: string;
      razorpay_payment_id?: string;
      razorpay_subscription_id?: string;
      razorpay_order_id?: string;
      razorpay_signature?: string;
      full_name?: string;
      email?: string;
      whatsapp_number?: string;
    },
    deps: {
      razorpayKeyId?: string;
      razorpayKeySecret?: string;
      thankYouTokenSecret?: string;
      supabaseConfig?: SupabaseConfig;
      fetchFn?: typeof fetch;
    },
  ): Promise<{
    ok: boolean;
    statusCode: number;
    message?: string;
    redirect_url?: string;
    thank_you_token?: string;
    welcome_member?: WelcomeMemberDetails;
  }> {
    const syncOutcome = this.verifyRazorpayPaymentCallback(input, {
      razorpayKeySecret: deps.razorpayKeySecret,
      thankYouTokenSecret: deps.thankYouTokenSecret,
    });

    if (syncOutcome.ok) {
      return syncOutcome;
    }

    // Do not bypass explicit reference mismatch (403) or missing secret (503)
    if (syncOutcome.statusCode === 403 || syncOutcome.statusCode === 503) {
      return syncOutcome;
    }

    const keyId = deps.razorpayKeyId?.trim() || '';
    const keySecret = deps.razorpayKeySecret?.trim() || '';
    if (!keyId || !keySecret) {
      return syncOutcome;
    }

    const fetchImpl = deps.fetchFn ?? fetch;
    const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
    const providedRegId = input.registration_id?.trim() || '';
    const existingRecord = providedRegId ? this.recordsById.get(providedRegId) : undefined;
    const subId = (
      existingRecord?.razorpay_subscription_id ||
      input.razorpay_subscription_id ||
      ''
    ).trim();
    const paymentId = input.razorpay_payment_id?.trim() || '';

    // Never call Razorpay API with unvalidated path characters
    const isSafeSubId = /^sub_[A-Za-z0-9]+$/.test(subId);
    const isSafePayId = /^pay_[A-Za-z0-9]+$/.test(paymentId);

    if (!isSafeSubId && !isSafePayId) {
      return syncOutcome;
    }

    let rzPaidConfirmed = false;
    let rzNotes: Record<string, string | undefined> = {};
    let confirmedPayId = isSafePayId ? paymentId : '';
    let confirmedSubId = isSafeSubId ? subId : '';
    let confirmedCustomerId = '';
    let confirmedEmail = '';
    let confirmedContact = '';

    // 1. Check authoritative Razorpay Subscription status
    if (isSafeSubId) {
      try {
        const subRes = await fetchImpl(
          `https://api.razorpay.com/v1/subscriptions/${encodeURIComponent(subId)}`,
          {
            method: 'GET',
            headers: { Authorization: `Basic ${authHeader}` },
            signal: AbortSignal.timeout(8000),
          },
        );
        if (subRes.ok) {
          const subJson = (await subRes.json()) as {
            id?: string;
            status?: string;
            paid_count?: number;
            customer_id?: string;
            notes?: Record<string, string | undefined>;
          };
          if (subJson.notes && typeof subJson.notes === 'object') {
            rzNotes = { ...rzNotes, ...subJson.notes };
          }
          if (subJson.customer_id) confirmedCustomerId = subJson.customer_id;
          const noteRegId = subJson.notes?.registration_id?.trim();
          if (providedRegId && noteRegId && providedRegId !== noteRegId) {
            return {
              ok: false,
              statusCode: 403,
              message: 'Subscription does not belong to this registration.',
            };
          }
          if (
            subJson.status === 'active' ||
            (typeof subJson.paid_count === 'number' && subJson.paid_count >= 1)
          ) {
            rzPaidConfirmed = true;
          } else if (subJson.status === 'authenticated') {
            // UPI Autopay first charge can appear as a paid invoice 1–5s before subscription flips to 'active'
            try {
              const invRes = await fetchImpl(
                `https://api.razorpay.com/v1/invoices?subscription_id=${encodeURIComponent(subId)}`,
                {
                  method: 'GET',
                  headers: { Authorization: `Basic ${authHeader}` },
                  signal: AbortSignal.timeout(8000),
                },
              );
              if (invRes.ok) {
                const invJson = (await invRes.json()) as {
                  items?: Array<{ status?: string; payment_id?: string | null }>;
                };
                const paidInv = invJson.items?.find(
                  (inv) => inv.status === 'paid' && Boolean(inv.payment_id),
                );
                if (paidInv?.payment_id) {
                  rzPaidConfirmed = true;
                  if (!confirmedPayId) {
                    confirmedPayId = paidInv.payment_id.trim();
                  }
                }
              }
            } catch {
              // Fall through to payment check
            }
          }
        }
      } catch {
        // Fall through to payment check
      }
    }

    // 2. Check authoritative Razorpay Payment status
    if (isSafePayId) {
      try {
        const payRes = await fetchImpl(
          `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`,
          {
            method: 'GET',
            headers: { Authorization: `Basic ${authHeader}` },
            signal: AbortSignal.timeout(8000),
          },
        );
        if (payRes.ok) {
          const payJson = (await payRes.json()) as {
            id?: string;
            status?: string;
            captured?: boolean;
            email?: string;
            contact?: string;
            customer_id?: string;
            notes?: Record<string, string | undefined>;
          };
          if (payJson.notes && typeof payJson.notes === 'object') {
            rzNotes = { ...rzNotes, ...payJson.notes };
          }
          if (payJson.email) confirmedEmail = payJson.email;
          if (payJson.contact) confirmedContact = payJson.contact;
          if (payJson.customer_id) confirmedCustomerId = payJson.customer_id;
          const noteRegId = payJson.notes?.registration_id?.trim();
          if (providedRegId && noteRegId && providedRegId !== noteRegId) {
            return {
              ok: false,
              statusCode: 403,
              message: 'Payment does not belong to this registration.',
            };
          }
          if (payJson.status === 'captured' || payJson.captured === true) {
            rzPaidConfirmed = true;
            confirmedPayId = payJson.id || paymentId;
          }
        }
      } catch {
        // Ignore network failure and return syncOutcome if still unconfirmed
      }
    }

    if (!rzPaidConfirmed) {
      return syncOutcome;
    }

    const effectiveRegId =
      providedRegId ||
      rzNotes.registration_id?.trim() ||
      (confirmedSubId ? this.subscriptionToRegId.get(confirmedSubId) : undefined) ||
      confirmedSubId ||
      confirmedPayId;

    if (!effectiveRegId) {
      return syncOutcome;
    }

    let record = this.recordsById.get(effectiveRegId);
    if (!record) {
      record = this.createFallbackRecordFromExternal({
        registrationId: effectiveRegId,
        fullName: rzNotes.full_name || input.full_name || 'GrowX Member',
        email: rzNotes.email || confirmedEmail || input.email || '',
        whatsappRaw: rzNotes.whatsapp_e164 || confirmedContact || input.whatsapp_number || '',
        studentsInFamily: rzNotes.students_in_family || '1',
        userType: rzNotes.user_type || 'student',
        subscriptionId: confirmedSubId || null,
        paymentId: confirmedPayId || null,
        customerId: confirmedCustomerId || null,
      });
    }

    const welcomeMember = this.activateRecord(record, {
      paymentId: confirmedPayId || record.razorpay_payment_id,
      subscriptionId: confirmedSubId || record.razorpay_subscription_id,
      customerId: confirmedCustomerId || record.razorpay_customer_id,
      thankYouTokenSecret: deps.thankYouTokenSecret,
    });

    if (isSupabaseConfigured(deps.supabaseConfig)) {
      const nowIso = new Date().toISOString();
      const activeSubId = confirmedSubId || record.razorpay_subscription_id;
      if (activeSubId) {
        void upsertSubscriptionToSupabase(
          {
            razorpay_subscription_id: activeSubId,
            razorpay_customer_id: confirmedCustomerId || record.razorpay_customer_id || null,
            razorpay_plan_id: process.env.RAZORPAY_PLAN_ID?.trim() || 'plan_growx',
            short_url: record.checkout_url || null,
            amount_paise: record.razorpay_plan_amount_paise || 9900,
            currency: 'INR',
            status: 'active',
            paid_count: 1,
            last_event_at: nowIso,
            updated_at: nowIso,
          },
          { config: deps.supabaseConfig, fetchFn: deps.fetchFn },
        );
      }
      void updateLeadStatusInSupabase(
        {
          leadCode: record.lead_code,
          email: record.data.email,
          leadStatus: 'converted',
        },
        { config: deps.supabaseConfig, fetchFn: deps.fetchFn },
      );
    }

    return {
      ok: true,
      statusCode: 200,
      thank_you_token: record.thank_you_token!,
      redirect_url: `/thank-you?token=${encodeURIComponent(record.thank_you_token!)}`,
      welcome_member: welcomeMember,
    };
  }

  private findLocalActiveRecordByIdentity(
    email?: string,
    whatsappRaw?: string,
  ): RegistrationRecord | undefined {
    const cleanEmail = email?.trim().toLowerCase() || '';
    const cleanPhone10 = normalizePhone10(whatsappRaw);
    if (!cleanEmail || cleanPhone10.length !== 10) return undefined;

    for (const rec of this.recordsById.values()) {
      if (!rec.membership_active || rec.payment_status !== 'active') continue;
      const recEmail = (rec.data.email || '').trim().toLowerCase();
      const recPhone10 = normalizePhone10(
        rec.data.whatsapp_number || rec.data.whatsapp_e164,
      );
      if (recEmail === cleanEmail && recPhone10 === cleanPhone10) {
        return rec;
      }
    }
    return undefined;
  }

  /**
   * Reconciles a paid GrowX member directly against Razorpay's live APIs:
   * 1. Specific subscription (`GET /v1/subscriptions/{id}`) + its paid invoices (`GET /v1/invoices?subscription_id={id}`)
   * 2. Recent active subscriptions (`GET /v1/subscriptions?count=50`) matched by Email + 10-digit WhatsApp
   * 3. Recent captured payments (`GET /v1/payments?count=50`) matched by Email + 10-digit WhatsApp
   */
  private async reconcilePaidMemberFromRazorpay(
    params: {
      registrationId?: string;
      subscriptionId?: string;
      email?: string;
      whatsappRaw?: string;
      fullName?: string;
    },
    deps: {
      razorpayKeyId?: string;
      razorpayKeySecret?: string;
      thankYouTokenSecret?: string;
      fetchFn?: typeof fetch;
    },
  ): Promise<{
    record: RegistrationRecord;
    welcome_member?: WelcomeMemberDetails;
  } | null> {
    const keyId = deps.razorpayKeyId?.trim() || '';
    const keySecret = deps.razorpayKeySecret?.trim() || '';
    if (!keyId || !keySecret) return null;

    const fetchImpl = deps.fetchFn ?? fetch;
    const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
    const cleanRegId = params.registrationId?.trim() || '';
    const cleanSubId = params.subscriptionId?.trim() || '';
    const cleanEmail = params.email?.trim().toLowerCase() || '';
    const cleanPhone10 = normalizePhone10(params.whatsappRaw);

    const fetchPaidInvoicePaymentId = async (subId: string): Promise<string> => {
      try {
        const invRes = await fetchImpl(
          `https://api.razorpay.com/v1/invoices?subscription_id=${encodeURIComponent(subId)}`,
          {
            method: 'GET',
            headers: { Authorization: `Basic ${authHeader}` },
            signal: AbortSignal.timeout(8000),
          },
        );
        if (!invRes.ok) return '';
        const invJson = (await invRes.json()) as {
          items?: Array<{ status?: string; payment_id?: string | null }>;
        };
        const paidInv = invJson.items?.find(
          (inv) => inv.status === 'paid' && Boolean(inv.payment_id),
        );
        return paidInv?.payment_id?.trim() || '';
      } catch {
        return '';
      }
    };

    const identityMatches = (
      candidateEmail?: string,
      candidatePhone?: string,
    ): boolean => {
      if (!cleanEmail || cleanPhone10.length !== 10) return false;
      const cEmail = (candidateEmail || '').trim().toLowerCase();
      const cPhone10 = normalizePhone10(candidatePhone);
      // If a field exists on the Razorpay entity, it MUST match (prevents spoofing with only phone or only email)
      if (cEmail && cEmail !== cleanEmail) return false;
      if (cPhone10 && cPhone10 !== cleanPhone10) return false;
      return Boolean(
        (cEmail && cEmail === cleanEmail) ||
          (cPhone10 && cPhone10 === cleanPhone10),
      );
    };

    // A. Check specific subscription ID directly (plus its invoices)
    if (cleanSubId && /^sub_[A-Za-z0-9]+$/.test(cleanSubId)) {
      try {
        const subRes = await fetchImpl(
          `https://api.razorpay.com/v1/subscriptions/${encodeURIComponent(cleanSubId)}`,
          {
            method: 'GET',
            headers: { Authorization: `Basic ${authHeader}` },
            signal: AbortSignal.timeout(8000),
          },
        );
        if (subRes.ok) {
          const subJson = (await subRes.json()) as {
            id?: string;
            status?: string;
            paid_count?: number;
            customer_id?: string;
            notes?: Record<string, string | undefined>;
          };
          const paidInvoicePayId = await fetchPaidInvoicePaymentId(cleanSubId);
          const isPaid =
            subJson.status === 'active' ||
            (typeof subJson.paid_count === 'number' && subJson.paid_count >= 1) ||
            Boolean(paidInvoicePayId);

          if (isPaid) {
            const notes = subJson.notes || {};
            const effectiveRegId =
              cleanRegId ||
              notes.registration_id?.trim() ||
              this.subscriptionToRegId.get(cleanSubId) ||
              cleanSubId;
            let record = this.recordsById.get(effectiveRegId);
            if (!record) {
              record = this.createFallbackRecordFromExternal({
                registrationId: effectiveRegId,
                fullName: notes.full_name || params.fullName || 'GrowX Member',
                email: notes.email || cleanEmail,
                whatsappRaw: notes.whatsapp_e164 || cleanPhone10,
                studentsInFamily: notes.students_in_family || '1',
                userType: notes.user_type || 'student',
                subscriptionId: cleanSubId,
                paymentId: paidInvoicePayId || null,
                customerId: subJson.customer_id || null,
              });
            }
            const welcomeMember = this.activateRecord(record, {
              paymentId: paidInvoicePayId || record.razorpay_payment_id,
              subscriptionId: cleanSubId,
              customerId: subJson.customer_id || record.razorpay_customer_id,
              thankYouTokenSecret: deps.thankYouTokenSecret,
            });
            return { record, welcome_member: welcomeMember };
          }
        }
      } catch {
        // Continue to identity search below
      }
    }

    // B. Search Razorpay active/paid subscriptions by verified Email + 10-digit WhatsApp
    if (cleanEmail && cleanPhone10.length === 10) {
      try {
        const subsRes = await fetchImpl(
          'https://api.razorpay.com/v1/subscriptions?count=50',
          {
            method: 'GET',
            headers: { Authorization: `Basic ${authHeader}` },
            signal: AbortSignal.timeout(8000),
          },
        );
        if (subsRes.ok) {
          const subsJson = (await subsRes.json()) as {
            items?: Array<{
              id?: string;
              status?: string;
              paid_count?: number;
              customer_id?: string;
              notes?: Record<string, string | undefined>;
            }>;
          };
          const matchedSub = subsJson.items?.find((item) => {
            const isPaid =
              item.status === 'active' ||
              (typeof item.paid_count === 'number' && item.paid_count >= 1);
            if (!isPaid || !item.id) return false;
            return identityMatches(item.notes?.email, item.notes?.whatsapp_e164);
          });

          if (matchedSub?.id) {
            const notes = matchedSub.notes || {};
            const paidInvoicePayId = await fetchPaidInvoicePaymentId(matchedSub.id);
            const effectiveRegId =
              notes.registration_id?.trim() ||
              this.subscriptionToRegId.get(matchedSub.id) ||
              matchedSub.id;
            let record = this.recordsById.get(effectiveRegId);
            if (!record) {
              record = this.createFallbackRecordFromExternal({
                registrationId: effectiveRegId,
                fullName: notes.full_name || params.fullName || 'GrowX Member',
                email: notes.email || cleanEmail,
                whatsappRaw: notes.whatsapp_e164 || cleanPhone10,
                studentsInFamily: notes.students_in_family || '1',
                userType: notes.user_type || 'student',
                subscriptionId: matchedSub.id,
                paymentId: paidInvoicePayId || null,
                customerId: matchedSub.customer_id || null,
              });
            }
            const welcomeMember = this.activateRecord(record, {
              paymentId: paidInvoicePayId || record.razorpay_payment_id,
              subscriptionId: matchedSub.id,
              customerId: matchedSub.customer_id || record.razorpay_customer_id,
              thankYouTokenSecret: deps.thankYouTokenSecret,
            });
            return { record, welcome_member: welcomeMember };
          }
        }
      } catch {
        // Fall through to captured payments search
      }

      // C. Search Razorpay captured payments by verified Email + 10-digit WhatsApp
      try {
        const paysRes = await fetchImpl(
          'https://api.razorpay.com/v1/payments?count=50',
          {
            method: 'GET',
            headers: { Authorization: `Basic ${authHeader}` },
            signal: AbortSignal.timeout(8000),
          },
        );
        if (paysRes.ok) {
          const paysJson = (await paysRes.json()) as {
            items?: Array<{
              id?: string;
              status?: string;
              captured?: boolean;
              email?: string;
              contact?: string;
              customer_id?: string;
              order_id?: string;
              notes?: Record<string, string | undefined>;
            }>;
          };
          const matchedPay = paysJson.items?.find((item) => {
            const isCaptured =
              item.status === 'captured' || item.captured === true;
            if (!isCaptured || !item.id) return false;
            const itemEmail = item.notes?.email || item.email;
            const itemContact = item.notes?.whatsapp_e164 || item.contact;
            return identityMatches(itemEmail, itemContact);
          });

          if (matchedPay?.id) {
            const notes = matchedPay.notes || {};
            const effectiveRegId =
              notes.registration_id?.trim() ||
              (matchedPay.order_id
                ? this.orderToRegId.get(matchedPay.order_id)
                : undefined) ||
              matchedPay.id;
            let record = this.recordsById.get(effectiveRegId);
            if (!record) {
              record = this.createFallbackRecordFromExternal({
                registrationId: effectiveRegId,
                fullName: notes.full_name || params.fullName || 'GrowX Member',
                email: notes.email || matchedPay.email || cleanEmail,
                whatsappRaw:
                  notes.whatsapp_e164 || matchedPay.contact || cleanPhone10,
                studentsInFamily: notes.students_in_family || '1',
                userType: notes.user_type || 'student',
                orderId: matchedPay.order_id || null,
                paymentId: matchedPay.id,
                customerId: matchedPay.customer_id || null,
              });
            }
            const welcomeMember = this.activateRecord(record, {
              paymentId: matchedPay.id,
              orderId: matchedPay.order_id || record.razorpay_order_id,
              customerId: matchedPay.customer_id || record.razorpay_customer_id,
              thankYouTokenSecret: deps.thankYouTokenSecret,
            });
            return { record, welcome_member: welcomeMember };
          }
        }
      } catch {
        // Ignore transient network errors
      }
    }

    return null;
  }

  /**
   * Authoritative "Already Paid? Verify & Continue" check across:
   * 1. Durable server state (RAM + disk),
   * 2. Live Razorpay Subscriptions, Invoices & Captured Payments API,
   * 3. Supabase `families` table (to check if Detailed Family Profile is already completed).
   * Unpaid users are strictly rejected and cannot bypass payment.
   */
  async verifyExistingPaidMember(
    input: {
      email?: string;
      whatsapp_number?: string;
      country_code?: string;
      registration_id?: string;
      subscription_id?: string;
      full_name?: string;
    },
    deps: {
      razorpayKeyId?: string;
      razorpayKeySecret?: string;
      thankYouTokenSecret?: string;
      supabaseConfig?: SupabaseConfig;
      fetchFn?: typeof fetch;
    } = {},
  ): Promise<ReverifyPaidMemberResult> {
    const cleanRegId = input.registration_id?.trim() || '';
    const cleanSubId = input.subscription_id?.trim() || '';
    const pendingRecord =
      (cleanRegId ? this.recordsById.get(cleanRegId) : undefined) ||
      (cleanSubId && this.subscriptionToRegId.get(cleanSubId)
        ? this.recordsById.get(this.subscriptionToRegId.get(cleanSubId)!)
        : undefined);

    const cleanEmail = (
      input.email?.trim() ||
      pendingRecord?.data.email ||
      ''
    ).toLowerCase();
    const cleanPhone10 = normalizePhone10(
      input.whatsapp_number ||
        pendingRecord?.data.whatsapp_number ||
        pendingRecord?.data.whatsapp_e164 ||
        '',
    );
    const emailLooksValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail);

    if (!cleanRegId && !cleanSubId && (!emailLooksValid || cleanPhone10.length !== 10)) {
      return {
        ok: false,
        statusCode: 400,
        already_member: false,
        membership_active: false,
        profile_completed: false,
        thank_you_token: null,
        redirect_url: null,
        message:
          'Verify karne ke liye apna registered Email aur 10-digit WhatsApp number enter karein.',
      };
    }

    let activeRecord: RegistrationRecord | undefined;
    let welcomeMember: WelcomeMemberDetails | undefined;

    // 1. Check local active record by registration/subscription ID or verified Email + WhatsApp
    if (
      pendingRecord &&
      pendingRecord.membership_active &&
      pendingRecord.payment_status === 'active'
    ) {
      activeRecord = pendingRecord;
    }
    if (!activeRecord && emailLooksValid && cleanPhone10.length === 10) {
      activeRecord = this.findLocalActiveRecordByIdentity(cleanEmail, cleanPhone10);
    }

    // 2. Reconcile directly against Razorpay live Subscriptions, Invoices & Captured Payments
    if (!activeRecord) {
      const reconciled = await this.reconcilePaidMemberFromRazorpay(
        {
          registrationId: cleanRegId || undefined,
          subscriptionId:
            cleanSubId || pendingRecord?.razorpay_subscription_id || undefined,
          email: emailLooksValid ? cleanEmail : undefined,
          whatsappRaw: cleanPhone10.length === 10 ? cleanPhone10 : undefined,
          fullName: input.full_name || pendingRecord?.data.full_name,
        },
        deps,
      );
      if (reconciled) {
        activeRecord = reconciled.record;
        welcomeMember = reconciled.welcome_member;
      }
    }

    if (
      !activeRecord ||
      !activeRecord.membership_active ||
      activeRecord.payment_status !== 'active'
    ) {
      return {
        ok: false,
        statusCode: 404,
        already_member: false,
        membership_active: false,
        profile_completed: false,
        registration_id: pendingRecord?.registration_id,
        payment_status: pendingRecord?.payment_status ?? 'pending_payment',
        thank_you_token: null,
        redirect_url: null,
        message:
          'Aapki verified payment abhi confirm nahi hui hai. Agar payment deduct ho chuki hai toh 1 minute baad dobara try karein, warna aage badhne ke liye payment complete karein.',
      };
    }

    if (!activeRecord.thank_you_token) {
      activeRecord.thank_you_token = createSignedThankYouToken(
        activeRecord.registration_id,
        deps.thankYouTokenSecret,
        Date.now(),
        this.buildThankYouClaims(activeRecord),
      );
      this.persistToDisk();
    }

    let profileCompleted = false;
    if (isSupabaseConfigured(deps.supabaseConfig)) {
      const profileCheck = await findCompletedFamilyProfileInSupabase(
        {
          email: activeRecord.data.email || cleanEmail,
          whatsapp10: activeRecord.data.whatsapp_number || cleanPhone10,
        },
        { config: deps.supabaseConfig, fetchFn: deps.fetchFn },
      );
      profileCompleted = profileCheck.completed;
    }

    const redirectUrl = `/thank-you?token=${encodeURIComponent(activeRecord.thank_you_token)}`;
    return {
      ok: true,
      statusCode: 200,
      already_member: true,
      membership_active: true,
      profile_completed: profileCompleted,
      registration_id: activeRecord.registration_id,
      member_id: activeRecord.member_id,
      full_name: activeRecord.data.full_name,
      payment_status: 'active',
      thank_you_token: activeRecord.thank_you_token,
      redirect_url: redirectUrl,
      welcome_member: welcomeMember,
      message: profileCompleted
        ? 'You are already a GrowX Member! Aapki payment aur Detailed Family Profile dono complete hain — dobara pay karne ki zaroorat nahi hai.'
        : 'Payment verified! You are already a GrowX Member — ab aap bina dobara pay kiye aage continue kar sakte hain.',
    };
  }

  /**
   * Authoritative registration payment status check used for live status polling
   * and recovery after UPI / mobile checkout redirects.
   */
  async checkAndSyncRegistrationStatus(
    params: {
      registrationId?: string;
      subscriptionId?: string;
      fullName?: string;
      email?: string;
      whatsapp?: string;
      syncWithRazorpay?: boolean;
    },
    deps: {
      razorpayKeyId?: string;
      razorpayKeySecret?: string;
      thankYouTokenSecret?: string;
      supabaseConfig?: SupabaseConfig;
      fetchFn?: typeof fetch;
    } = {},
  ): Promise<{
    found: boolean;
    registration_id?: string;
    payment_status: PaymentStatus;
    membership_active: boolean;
    member_id?: string | null;
    thank_you_token?: string | null;
    redirect_url?: string | null;
    welcome_member?: WelcomeMemberDetails;
  }> {
    const cleanRegId = params.registrationId?.trim() || '';
    const cleanSubId = params.subscriptionId?.trim() || '';
    const mappedRegId = cleanSubId ? this.subscriptionToRegId.get(cleanSubId) : undefined;
    const effectiveRegId = cleanRegId || mappedRegId || '';
    const record = effectiveRegId ? this.recordsById.get(effectiveRegId) : undefined;

    const hintEmail = params.email?.trim() || record?.data.email;
    const hintWhatsapp =
      params.whatsapp?.trim() ||
      record?.data.whatsapp_number ||
      record?.data.whatsapp_e164;

    const activeRecord =
      record && record.membership_active && record.payment_status === 'active'
        ? record
        : this.findLocalActiveRecordByIdentity(hintEmail, hintWhatsapp);

    if (activeRecord && activeRecord.membership_active && activeRecord.payment_status === 'active') {
      if (!activeRecord.thank_you_token) {
        activeRecord.thank_you_token = createSignedThankYouToken(
          activeRecord.registration_id,
          deps.thankYouTokenSecret,
          Date.now(),
          this.buildThankYouClaims(activeRecord),
        );
        this.persistToDisk();
      }
      return {
        found: true,
        registration_id: activeRecord.registration_id,
        payment_status: 'active',
        membership_active: true,
        member_id: activeRecord.member_id,
        thank_you_token: activeRecord.thank_you_token,
        redirect_url: `/thank-you?token=${encodeURIComponent(activeRecord.thank_you_token)}`,
      };
    }

    const subIdToQuery = record?.razorpay_subscription_id || cleanSubId;

    // Fast multi-worker reconciliation: check if a verified Razorpay webhook already activated this subscription in Supabase
    if (
      subIdToQuery &&
      /^sub_[A-Za-z0-9]+$/.test(subIdToQuery) &&
      isSupabaseConfigured(deps.supabaseConfig)
    ) {
      const sbSub = await findActiveSubscriptionInSupabase(
        { subscriptionId: subIdToQuery },
        { config: deps.supabaseConfig, fetchFn: deps.fetchFn },
      );
      if (sbSub.active) {
        let targetRecord = record;
        if (!targetRecord) {
          targetRecord = this.createFallbackRecordFromExternal({
            registrationId: effectiveRegId || subIdToQuery,
            fullName: params.fullName?.trim() || 'GrowX Member',
            email: hintEmail || '',
            whatsappRaw: hintWhatsapp || '',
            studentsInFamily: '1',
            userType: 'student',
            subscriptionId: subIdToQuery,
            customerId: sbSub.razorpay_customer_id || null,
          });
        }
        const welcomeMember = this.activateRecord(targetRecord, {
          subscriptionId: subIdToQuery,
          customerId: sbSub.razorpay_customer_id || targetRecord.razorpay_customer_id,
          thankYouTokenSecret: deps.thankYouTokenSecret,
        });
        if (targetRecord.thank_you_token) {
          return {
            found: true,
            registration_id: targetRecord.registration_id,
            payment_status: 'active',
            membership_active: true,
            member_id: targetRecord.member_id,
            thank_you_token: targetRecord.thank_you_token,
            redirect_url: `/thank-you?token=${encodeURIComponent(targetRecord.thank_you_token)}`,
            welcome_member: welcomeMember,
          };
        }
      }
    }

    if (
      params.syncWithRazorpay &&
      deps.razorpayKeyId?.trim() &&
      deps.razorpayKeySecret?.trim() &&
      (Boolean(subIdToQuery && /^sub_[A-Za-z0-9]+$/.test(subIdToQuery)) ||
        Boolean(hintEmail && normalizePhone10(hintWhatsapp).length === 10))
    ) {
      const reconciled = await this.reconcilePaidMemberFromRazorpay(
        {
          registrationId: effectiveRegId || undefined,
          subscriptionId: subIdToQuery || undefined,
          email: hintEmail,
          whatsappRaw: hintWhatsapp,
          fullName: record?.data.full_name || params.fullName?.trim(),
        },
        deps,
      );
      if (reconciled?.record.thank_you_token) {
        return {
          found: true,
          registration_id: reconciled.record.registration_id,
          payment_status: 'active',
          membership_active: true,
          member_id: reconciled.record.member_id,
          thank_you_token: reconciled.record.thank_you_token,
          redirect_url: `/thank-you?token=${encodeURIComponent(reconciled.record.thank_you_token)}`,
          welcome_member: reconciled.welcome_member,
        };
      }
    }

    if (!record) {
      return {
        found: false,
        payment_status: 'pending_payment',
        membership_active: false,
        thank_you_token: null,
        redirect_url: null,
      };
    }

    return {
      found: true,
      registration_id: record.registration_id,
      payment_status: record.payment_status,
      membership_active: record.membership_active,
      member_id: record.member_id,
      thank_you_token: null,
      redirect_url: null,
    };
  }

  /**
   * Authorizes access to the /thank-you confirmation page ONLY when both:
   * 1. The signed HMAC token is valid and unexpired, AND
   * 2. The backend record (or HMAC-signed verified claims on another worker/post-restart)
   *    is confirmed active (never pending, authenticated-only, failed, paused, or cancelled).
   */
  verifyThankYouAccess(
    token: string | undefined,
    deps: { thankYouTokenSecret?: string } = {},
    nowMs = Date.now(),
  ): ThankYouVerificationResult {
    const tokenCheck = verifySignedThankYouToken(
      token,
      deps.thankYouTokenSecret,
      nowMs,
    );
    if (!tokenCheck.valid || !tokenCheck.registrationId) {
      return {
        verified: false,
        statusCode: 403,
        reason: tokenCheck.reason || 'invalid_token',
      };
    }

    const record = this.recordsById.get(tokenCheck.registrationId);
    if (!record) {
      // Support multi-worker / post-restart verification via HMAC-signed verified claims
      if (tokenCheck.claims?.active) {
        const claims = tokenCheck.claims;
        const prefillParams = new URLSearchParams();
        if (claims.full_name) prefillParams.set('name', claims.full_name);
        if (claims.whatsapp_number) prefillParams.set('whatsapp', claims.whatsapp_number);
        if (claims.email) prefillParams.set('email', claims.email);
        const paymentRef = claims.payment_id || tokenCheck.registrationId;
        if (paymentRef) prefillParams.set('payment_id', paymentRef);
        if (claims.member_id) prefillParams.set('member_id', claims.member_id);
        if (claims.profile_token) prefillParams.set('profile_token', claims.profile_token);

        return {
          verified: true,
          statusCode: 200,
          registration_id: tokenCheck.registrationId,
          member_id: claims.member_id || null,
          member_name: claims.full_name,
          profile_form_url: `/family-profile?${prefillParams.toString()}`,
        };
      }
      return {
        verified: false,
        statusCode: 403,
        reason: 'not_found',
      };
    }

    if (!record.membership_active || record.payment_status !== 'active') {
      const reason =
        record.payment_status === 'payment_failed' || record.payment_status === 'halted'
          ? 'payment_failed'
          : record.payment_status === 'authenticated'
            ? 'authenticated_not_paid'
            : record.payment_status === 'paused'
              ? 'paused'
              : record.payment_status === 'cancelled'
                ? 'cancelled'
                : 'pending_payment';
      return {
        verified: false,
        statusCode: 403,
        reason,
      };
    }

    const prefillParams = new URLSearchParams();
    if (record.data.full_name) prefillParams.set('name', record.data.full_name);
    if (record.data.whatsapp_number) {
      prefillParams.set('whatsapp', record.data.whatsapp_number);
    }
    if (record.data.email) prefillParams.set('email', record.data.email);
    const paymentRef = record.razorpay_payment_id || record.registration_id;
    if (paymentRef) prefillParams.set('payment_id', paymentRef);
    if (record.member_id) prefillParams.set('member_id', record.member_id);
    if (record.profile_token) prefillParams.set('profile_token', record.profile_token);

    return {
      verified: true,
      statusCode: 200,
      registration_id: record.registration_id,
      member_id: record.member_id,
      member_name: record.data.full_name,
      profile_form_url: `/family-profile?${prefillParams.toString()}`,
    };
  }

  private formatSuccess(
    record: RegistrationRecord,
    duplicate: boolean,
  ): RegistrationProcessResult {
    const hasEmbeddedCheckout = Boolean(
      record.razorpay_key_id &&
        (record.razorpay_subscription_id || record.razorpay_order_id),
    );
    return {
      ok: true,
      statusCode: duplicate ? 200 : 201,
      duplicate,
      record: {
        registration_id: record.registration_id,
        lead_code: record.lead_code,
        payment_status: record.payment_status,
        membership_active: record.membership_active,
        checkout_url: record.checkout_url,
        razorpay_configured: Boolean(record.checkout_url || hasEmbeddedCheckout),
        razorpay_checkout: hasEmbeddedCheckout
          ? {
              key_id: record.razorpay_key_id!,
              subscription_id: record.razorpay_subscription_id,
              order_id: record.razorpay_order_id,
              amount: record.razorpay_plan_amount_paise ?? 9900,
              currency: 'INR',
            }
          : null,
        supabase_status: record.supabase_status,
        make_webhook_status: record.make_webhook_status,
        popup_sheet_status: record.popup_sheet_status,
        recurring_disclosure: RECURRING_DISCLOSURE,
      },
    };
  }
}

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

export type PaymentStatus = 'pending_payment' | 'active' | 'payment_failed';

export interface RegistrationRecord {
  registration_id: string;
  payment_status: PaymentStatus;
  membership_active: boolean;
  created_at: string;
  updated_at: string;
  data: ValidatedRegistrationData;
  make_webhook_status: 'sent' | 'not_configured' | 'failed';
  popup_sheet_status: 'sent' | 'not_configured' | 'failed';
  razorpay_key_id: string | null;
  razorpay_subscription_id: string | null;
  razorpay_order_id: string | null;
  razorpay_payment_id: string | null;
  checkout_url: string | null;
  thank_you_token: string | null;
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
  reason?: 'missing_token' | 'invalid_token' | 'expired_token' | 'pending_payment' | 'payment_failed' | 'not_found';
  registration_id?: string;
  member_name?: string;
  profile_form_url?: string;
}

export interface RegistrationProcessResult {
  ok: boolean;
  statusCode: number;
  duplicate?: boolean;
  errors?: RegistrationValidationErrors;
  message?: string;
  record?: {
    registration_id: string;
    payment_status: PaymentStatus;
    membership_active: boolean;
    checkout_url: string | null;
    razorpay_configured: boolean;
    razorpay_checkout: RazorpayCheckoutPayload | null;
    make_webhook_status: 'sent' | 'not_configured' | 'failed';
    popup_sheet_status: 'sent' | 'not_configured' | 'failed';
    recurring_disclosure: string;
  };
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

export function createSignedThankYouToken(
  registrationId: string,
  signingSecret?: string,
  nowMs = Date.now(),
): string {
  const secret = signingSecret?.trim() || EPHEMERAL_FALLBACK_SIGNING_KEY;
  const expiresAt = nowMs + THANK_YOU_TOKEN_TTL_MS;
  const payload = Buffer.from(
    JSON.stringify({ reg: registrationId, exp: expiresAt }),
    'utf8',
  ).toString('base64url');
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
): { valid: boolean; registrationId?: string; reason?: 'missing_token' | 'invalid_token' | 'expired_token' } {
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
    ) as { reg?: unknown; exp?: unknown };

    if (typeof parsed.reg !== 'string' || typeof parsed.exp !== 'number') {
      return { valid: false, reason: 'invalid_token' };
    }
    if (nowMs > parsed.exp) {
      return { valid: false, reason: 'expired_token' };
    }
    return { valid: true, registrationId: parsed.reg };
  } catch {
    return { valid: false, reason: 'invalid_token' };
  }
}

export interface RegistrationStoreDeps {
  makeWebhookUrl?: string;
  makeWebhookSecret?: string;
  popupGoogleSheetsUrl?: string;
  popupLeadsFilePath?: string;
  razorpayKeyId?: string;
  razorpayKeySecret?: string;
  razorpayPlanId?: string;
  razorpayCheckoutUrl?: string;
  thankYouTokenSecret?: string;
  fetchFn?: typeof fetch;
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

  getRecord(registrationId: string): RegistrationRecord | undefined {
    return this.recordsById.get(registrationId);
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
      payment_status: 'pending_payment',
      membership_active: false,
      created_at: nowIso,
      updated_at: nowIso,
      data: validated,
      make_webhook_status: 'not_configured',
      popup_sheet_status: 'not_configured',
      razorpay_key_id: null,
      razorpay_subscription_id: null,
      razorpay_order_id: null,
      razorpay_payment_id: null,
      checkout_url: null,
      thank_you_token: null,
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

    const sheetPayload = {
      registration_id: record.registration_id,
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

    // 3a. Forward structured registration to Make.com Webhook -> Google Sheets CRM (Students sheet)
    const makeUrl = deps.makeWebhookUrl?.trim();
    if (makeUrl && isAllowedOutboundWebhookUrl(makeUrl)) {
      try {
        const makePayload = {
          ...sheetPayload,
          sheet_name: 'Students',
        };

        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          'X-GrowX-Registration-Id': record.registration_id,
        };
        if (deps.makeWebhookSecret?.trim()) {
          headers['X-GrowX-Webhook-Secret'] = deps.makeWebhookSecret.trim();
        }

        const response = await fetchImpl(makeUrl, {
          method: 'POST',
          headers,
          body: JSON.stringify(makePayload),
          signal: AbortSignal.timeout(8000),
        });

        record.make_webhook_status = response.ok ? 'sent' : 'failed';
      } catch {
        record.make_webhook_status = 'failed';
      }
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
          };
          if (rzJson.id) {
            record.razorpay_key_id = keyId;
            record.razorpay_subscription_id = rzJson.id;
            this.subscriptionToRegId.set(rzJson.id, record.registration_id);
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
    return this.formatSuccess(record, false);
  }

  /**
   * Handles verified Razorpay webhooks ONLY.
   * Membership activation happens exclusively on verified payment confirmation events.
   */
  handleVerifiedRazorpayEvent(
    payload: {
      event?: string;
      payload?: {
        subscription?: {
          entity?: {
            id?: string;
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
            email?: string;
            contact?: string;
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
  ): {
    handled: boolean;
    registration_id?: string;
    payment_status?: PaymentStatus;
    thank_you_token?: string | null;
    welcome_member?: WelcomeMemberDetails;
  } {
    const event = payload.event || '';
    const subEntity = payload.payload?.subscription?.entity;
    const payEntity = payload.payload?.payment?.entity;

    const notes = subEntity?.notes || payEntity?.notes;
    const regId =
      subEntity?.notes?.registration_id ||
      payEntity?.notes?.registration_id ||
      (subEntity?.id ? this.subscriptionToRegId.get(subEntity.id) : undefined);

    const isActivationEvent =
      event === 'subscription.authenticated' ||
      event === 'subscription.activated' ||
      event === 'subscription.charged' ||
      event === 'payment.captured';

    const record = regId ? this.recordsById.get(regId) : undefined;

    if (!record) {
      // Even if the server restarted before the webhook arrived, we can still dispatch
      // the welcome email/WhatsApp using the verified Razorpay webhook notes.
      if (isActivationEvent && notes && (notes.email || notes.whatsapp_e164 || payEntity?.email)) {
        const fallbackRegId =
          regId || subEntity?.id || payEntity?.id || 'GROWX-MEMBER';
        return {
          handled: true,
          registration_id: fallbackRegId,
          payment_status: 'active',
          thank_you_token: null,
          welcome_member: {
            registration_id: fallbackRegId,
            full_name: notes.full_name || 'GrowX Member',
            email: notes.email || payEntity?.email || '',
            whatsapp_number: notes.whatsapp_e164 || payEntity?.contact || '',
            whatsapp_e164: notes.whatsapp_e164 || payEntity?.contact || '',
            payment_id: payEntity?.id || subEntity?.id || fallbackRegId,
          },
        };
      }
      return { handled: false };
    }

    if (isActivationEvent) {
      record.payment_status = 'active';
      record.membership_active = true;
      if (payEntity?.id) {
        record.razorpay_payment_id = payEntity.id;
      }
      if (!record.thank_you_token) {
        record.thank_you_token = createSignedThankYouToken(
          record.registration_id,
          thankYouTokenSecret,
        );
      }
      record.updated_at = new Date().toISOString();
      return {
        handled: true,
        registration_id: record.registration_id,
        payment_status: record.payment_status,
        thank_you_token: record.thank_you_token,
        welcome_member: {
          registration_id: record.registration_id,
          full_name: record.data.full_name,
          email: record.data.email,
          whatsapp_number: record.data.whatsapp_number,
          whatsapp_e164: record.data.whatsapp_e164,
          payment_id: record.razorpay_payment_id || record.registration_id,
        },
      };
    }

    if (event === 'payment.failed' || event === 'subscription.halted') {
      record.payment_status = 'payment_failed';
      record.membership_active = false;
      record.thank_you_token = null;
      record.updated_at = new Date().toISOString();
      return {
        handled: true,
        registration_id: record.registration_id,
        payment_status: record.payment_status,
        thank_you_token: null,
      };
    }

    return { handled: false, registration_id: record.registration_id };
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
    const effectiveOrderId = !effectiveSubId ? serverOrderId || clientOrderId : '';

    const isSubscriptionFlow = Boolean(effectiveSubId);
    const isOrderFlow = !isSubscriptionFlow && Boolean(effectiveOrderId);

    const isValidSig = isSubscriptionFlow
      ? verifyRazorpaySubscriptionCallbackSignature(
          paymentId,
          effectiveSubId,
          signature,
          keySecret,
        )
      : isOrderFlow
        ? verifyRazorpayOrderCallbackSignature(
            effectiveOrderId,
            paymentId,
            signature,
            keySecret,
          )
        : false;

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

    record.payment_status = 'active';
    record.membership_active = true;
    record.razorpay_payment_id = paymentId;
    if (isSubscriptionFlow) {
      record.razorpay_subscription_id = effectiveSubId;
    } else if (isOrderFlow) {
      record.razorpay_order_id = effectiveOrderId;
    }
    record.thank_you_token = createSignedThankYouToken(
      regId,
      deps.thankYouTokenSecret,
    );
    record.updated_at = new Date().toISOString();

    return {
      ok: true,
      statusCode: 200,
      thank_you_token: record.thank_you_token,
      redirect_url: `/thank-you?token=${encodeURIComponent(record.thank_you_token)}`,
      welcome_member: {
        registration_id: record.registration_id,
        full_name: record.data.full_name,
        email: record.data.email,
        whatsapp_number: record.data.whatsapp_number,
        whatsapp_e164: record.data.whatsapp_e164,
        payment_id: record.razorpay_payment_id || record.registration_id,
      },
    };
  }

  /**
   * Authorizes access to the /thank-you confirmation page ONLY when both:
   * 1. The signed HMAC token is valid and unexpired, AND
   * 2. The backend record is confirmed active (never pending, failed, or missing).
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
      return {
        verified: false,
        statusCode: 403,
        reason: 'not_found',
      };
    }

    if (!record.membership_active || record.payment_status !== 'active') {
      return {
        verified: false,
        statusCode: 403,
        reason:
          record.payment_status === 'payment_failed'
            ? 'payment_failed'
            : 'pending_payment',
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

    return {
      verified: true,
      statusCode: 200,
      registration_id: record.registration_id,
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
        payment_status: record.payment_status,
        membership_active: record.membership_active,
        checkout_url: record.checkout_url,
        razorpay_configured: Boolean(record.checkout_url || hasEmbeddedCheckout),
        razorpay_checkout: hasEmbeddedCheckout
          ? {
              key_id: record.razorpay_key_id!,
              subscription_id: record.razorpay_subscription_id,
              order_id: record.razorpay_order_id,
              amount: 9900,
              currency: 'INR',
            }
          : null,
        make_webhook_status: record.make_webhook_status,
        popup_sheet_status: record.popup_sheet_status,
        recurring_disclosure: RECURRING_DISCLOSURE,
      },
    };
  }
}

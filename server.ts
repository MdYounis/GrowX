import fs from 'node:fs';
import dotenv from 'dotenv';
import crypto from 'node:crypto';
import path from 'node:path';
import express, { type Request } from 'express';

// Load local .env (gitignored in production). Non-empty values in a local .env
// take precedence over stale shell/container vars; in cloud deployments (e.g. Hostinger)
// where no .env file is committed, host Environment Variables are used directly.
try {
  const envFilePath = path.join(process.cwd(), '.env');
  if (fs.existsSync(envFilePath)) {
    const parsedEnv = dotenv.parse(fs.readFileSync(envFilePath, 'utf8'));
    for (const [k, v] of Object.entries(parsedEnv)) {
      if (v && v.trim()) {
        process.env[k] = v.trim();
      }
    }
  }
} catch {
  // Ignore missing/unreadable local .env in cloud deployments
}
import {
  RegistrationService,
  verifyRazorpayWebhookSignature,
  verifySignedProfileToken,
} from './server/popupFormAndRazorpayBackend';
import {
  saveFamilyProfileSubmission,
  type FamilyProfileSubmissionInput,
} from './server/studentProfileFormBackend';
import {
  buildProfileCompletionWelcomeEmailContent,
  getWelcomeNotificationConfigFromEnv,
  renderWelcomeEmailInboxPreviewHtml,
  sendProfileCompletionWelcomeEmail,
  sendWelcomeNotifications,
} from './server/welcomeNotificationService';
import {
  dispatchMakeScenarioEvent,
  getMakeScenarioConfigFromEnv,
} from './server/makeAutomationService';
import {
  matchOpportunitiesForBatch,
  type MatchingMode,
  type OpportunityRecord,
  type StudentMatchProfile,
} from './server/opportunityMatcher';
import {
  getSupabaseConfigFromEnv,
  isSupabaseConfigured,
  isValidSupabaseProjectUrl,
} from './server/supabaseStore';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const ROOT_DIR = process.cwd();

interface RawBodyRequest extends Request {
  rawBody?: Buffer;
}

const registrationService = new RegistrationService({
  stateFilePath: path.join(ROOT_DIR, 'data', 'registrations-state.json'),
});

function triggerVerifiedWelcomeNotifications(
  welcomeMember: NonNullable<
    ReturnType<RegistrationService['handleVerifiedRazorpayEvent']>['welcome_member']
  >,
  eventType = 'payment.verified',
): void {
  if (!registrationService.claimWelcomeDispatch(welcomeMember)) return;
  const smsEnabled = process.env.ENABLE_SMS_NOTIFICATIONS === 'true';
  void dispatchMakeScenarioEvent({
    scenario: 'scenario_2_payment_confirmation',
    eventType,
    idempotencyKey: `payment-confirmed:${welcomeMember.payment_id || welcomeMember.registration_id}`,
    payload: {
      lead_code: welcomeMember.registration_id,
      member_code: welcomeMember.member_id || '',
      full_name: welcomeMember.full_name,
      email: welcomeMember.email,
      whatsapp_number: welcomeMember.whatsapp_number,
      whatsapp_e164: welcomeMember.whatsapp_e164 || '',
      razorpay_payment_id: welcomeMember.payment_id || '',
      membership_status: 'active',
      whatsapp_welcome_allowed: true,
      email_enabled: false,
      sms_enabled: smsEnabled,
    },
  });
  void sendWelcomeNotifications(
    welcomeMember,
    getWelcomeNotificationConfigFromEnv(),
  );
}

// Simple sliding-window IP rate limiter for registration and profile submissions
const rateBucket = new Map<string, { count: number; windowStart: number }>();
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 20;

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = rateBucket.get(ip);
  if (!entry || now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
    rateBucket.set(ip, { count: 1, windowStart: now });
    return false;
  }
  entry.count += 1;
  return entry.count > RATE_LIMIT_MAX;
}

function timingSafeSecretMatch(expected: string, provided: string): boolean {
  if (!expected || !provided) return false;
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function resolveSiteOrigin(req: Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // Fall back to request host when APP_URL is malformed
    }
  }
  const host = (req.get('host') || `localhost:${PORT}`).replace(/[^a-zA-Z0-9.:-]/g, '');
  const proto = req.protocol === 'https' ? 'https' : 'http';
  return `${proto}://${host}`;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Baseline browser security headers (intentionally omits X-Frame-Options for preview compatibility)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  app.use(
    express.json({
      limit: '64kb',
      verify: (req, _res, buf) => {
        (req as RawBodyRequest).rawBody = buf;
      },
    }),
  );
  app.use(express.urlencoded({ extended: false, limit: '32kb' }));

  app.get('/robots.txt', (req, res) => {
    const origin = resolveSiteOrigin(req);
    res.type('text/plain').send(
      [
        'User-agent: *',
        'Allow: /',
        'Disallow: /api/',
        'Disallow: /thank-you',
        '',
        `Sitemap: ${origin}/sitemap.xml`,
        '',
      ].join('\n'),
    );
  });

  app.get('/sitemap.xml', (req, res) => {
    const origin = resolveSiteOrigin(req);
    res.type('application/xml').send(
      [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        '  <url>',
        `    <loc>${origin}/</loc>`,
        '    <changefreq>weekly</changefreq>',
        '    <priority>1.0</priority>',
        '  </url>',
        '  <url>',
        `    <loc>${origin}/privacy-policy</loc>`,
        '    <changefreq>monthly</changefreq>',
        '    <priority>0.5</priority>',
        '  </url>',
        '  <url>',
        `    <loc>${origin}/terms-and-conditions</loc>`,
        '    <changefreq>monthly</changefreq>',
        '    <priority>0.5</priority>',
        '  </url>',
        '</urlset>',
        '',
      ].join('\n'),
    );
  });

  app.get('/api/health', (_req, res) => {
    const supabaseCfg = getSupabaseConfigFromEnv();
    const supabaseUrlValid = Boolean(supabaseCfg.url && isValidSupabaseProjectUrl(supabaseCfg.url));
    const supabaseSecretPresent = Boolean(
      supabaseCfg.serviceRoleKey && supabaseCfg.serviceRoleKey.length > 20,
    );
    const supabaseConfigured = isSupabaseConfigured(supabaseCfg);

    const hasRzKey = Boolean(process.env.RAZORPAY_KEY_ID?.trim());
    const hasRzSecret = Boolean(process.env.RAZORPAY_KEY_SECRET?.trim());
    const hasRzPlan = Boolean(process.env.RAZORPAY_PLAN_ID?.trim());
    const hasRzWebhook = Boolean(process.env.RAZORPAY_WEBHOOK_SECRET?.trim());
    const razorpayConfigured = hasRzKey && hasRzSecret;

    const emailEnabled = process.env.ENABLE_EMAIL_NOTIFICATIONS === 'true';
    const hasSmtp = Boolean(
      process.env.EMAIL_SMTP_HOST?.trim() &&
        process.env.EMAIL_SMTP_USER?.trim() &&
        process.env.EMAIL_SMTP_PASS?.trim(),
    );
    const emailConfigured = emailEnabled && hasSmtp;

    const whatsappConfigured = Boolean(
      process.env.WHATSAPP_API_TOKEN?.trim() &&
        process.env.WHATSAPP_PHONE_NUMBER_ID?.trim(),
    );

    const makeCfg = getMakeScenarioConfigFromEnv();
    const makeAutomationConfigured = Boolean(
      makeCfg.defaultWebhookUrl ||
        makeCfg.leadWebhookUrl ||
        makeCfg.paymentWebhookUrl ||
        makeCfg.profileWebhookUrl ||
        makeCfg.subscriptionWebhookUrl,
    );

    const smsEnabled = process.env.ENABLE_SMS_NOTIFICATIONS === 'true';
    const smsConfigured = Boolean(smsEnabled && process.env.SMS_API_KEY?.trim());

    const serviceChecks: Array<{ key: string; connected: boolean }> = [
      { key: 'razorpay', connected: razorpayConfigured },
      { key: 'email_automation', connected: emailConfigured },
      { key: 'supabase', connected: supabaseConfigured },
      { key: 'whatsapp_api', connected: whatsappConfigured },
      { key: 'make_automation', connected: makeAutomationConfigured },
      { key: 'sms_api', connected: smsConfigured },
    ];

    const connectedServices = serviceChecks.filter((s) => s.connected).map((s) => s.key);
    const missingServices = serviceChecks.filter((s) => !s.connected).map((s) => s.key);

    res.json({
      status: 'ok',
      service: 'growx-landing',
      supabase_configured: supabaseConfigured,
      supabase_url_valid: supabaseUrlValid,
      supabase_secret_key_present: supabaseSecretPresent,
      razorpay_configured: razorpayConfigured,
      razorpay_plan_configured: hasRzPlan,
      razorpay_webhook_configured: hasRzWebhook,
      email_enabled: emailEnabled,
      smtp_configured: hasSmtp,
      whatsapp_configured: whatsappConfigured,
      make_automation_configured: makeAutomationConfigured,
      sms_enabled: smsEnabled,
      connected_services: connectedServices,
      missing_services: missingServices,
    });
  });

  app.post('/api/family-profile', async (req, res) => {
    const clientIp = req.ip || 'unknown';
    if (isRateLimited(clientIp)) {
      res.status(429).json({
        success: false,
        message: 'Bahut zyada requests bheji gayi hain. Kripya 1 minute baad dobara try karein.',
      });
      return;
    }

    const body = req.body as Partial<FamilyProfileSubmissionInput> | undefined;
    if (
      !body ||
      typeof body !== 'object' ||
      !body.families ||
      !Array.isArray(body.studentProfiles) ||
      body.studentProfiles.length === 0 ||
      !body.consentRecords?.confirmSingleConsent
    ) {
      res.status(400).json({
        success: false,
        message: 'Form data incomplete ya invalid hai. Kripya sabhi zaroori fields check karein.',
      });
      return;
    }

    // Verify optional signed profile completion token so members cannot overwrite another family
    let verifiedMemberId: string | null = null;
    let verifiedLeadId: string | null = null;
    if (typeof body.profile_token === 'string' && body.profile_token.trim()) {
      const tokenSecret =
        process.env.THANK_YOU_TOKEN_SECRET || process.env.RAZORPAY_WEBHOOK_SECRET;
      const tokenCheck = verifySignedProfileToken(body.profile_token, tokenSecret);
      if (!tokenCheck.valid) {
        res.status(403).json({
          success: false,
          message: 'Profile completion link invalid ya expire ho gaya hai.',
        });
        return;
      }
      verifiedMemberId = tokenCheck.memberId ?? null;
      verifiedLeadId = tokenCheck.leadId ?? null;
    }

    try {
      const outcome = await saveFamilyProfileSubmission(
        body as FamilyProfileSubmissionInput,
        {
          verifiedMemberId,
          verifiedLeadId,
          welcomeNotificationConfig: getWelcomeNotificationConfigFromEnv(),
        },
      );
      res.status(200).json(outcome);
    } catch {
      res.status(502).json({
        success: false,
        message: 'Profile save karte waqt server issue aaya. Kripya thodi der baad try karein.',
      });
    }
  });

  app.post('/api/registrations', async (req, res) => {
    const clientIp = req.ip || 'unknown';
    if (isRateLimited(clientIp)) {
      res.status(429).json({
        ok: false,
        message: 'Too many requests. Please wait a minute and try again.',
      });
      return;
    }

    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      res.status(400).json({
        ok: false,
        message: 'Invalid registration request body.',
      });
      return;
    }

    const result = await registrationService.processRegistration(req.body, {
      makeWebhookUrl: process.env.MAKE_WEBHOOK_URL,
      makeWebhookSecret: process.env.MAKE_WEBHOOK_SECRET,
      makeConfig: getMakeScenarioConfigFromEnv(),
      supabaseConfig: getSupabaseConfigFromEnv(),
      popupGoogleSheetsUrl: process.env.POPUP_GOOGLE_SHEETS_WEBAPP_URL,
      popupLeadsFilePath: path.join(ROOT_DIR, 'data', 'popup-registrations.json'),
      razorpayKeyId: process.env.RAZORPAY_KEY_ID,
      razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET,
      razorpayPlanId: process.env.RAZORPAY_PLAN_ID,
      razorpayCheckoutUrl: process.env.RAZORPAY_CHECKOUT_URL,
      thankYouTokenSecret:
        process.env.THANK_YOU_TOKEN_SECRET || process.env.RAZORPAY_WEBHOOK_SECRET,
      checkExistingPaidOnRazorpay: true,
    });

    res.setHeader('Cache-Control', 'no-store');
    res.status(result.statusCode).json({
      ok: result.ok,
      duplicate: result.duplicate ?? false,
      already_member: result.already_member ?? false,
      profile_completed: result.profile_completed ?? false,
      message: result.message,
      errors: result.errors,
      record: result.record,
    });
  });

  app.post('/api/webhooks/razorpay', (req, res) => {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
    if (!webhookSecret) {
      res.status(503).json({
        ok: false,
        message: 'Razorpay webhook verification secret is not configured.',
      });
      return;
    }

    const signature = req.header('x-razorpay-signature');
    const eventId = req.header('x-razorpay-event-id');
    const rawBody = (req as RawBodyRequest).rawBody;
    if (
      !rawBody ||
      !verifyRazorpayWebhookSignature(rawBody, signature, webhookSecret)
    ) {
      res.status(401).json({
        ok: false,
        message: 'Invalid webhook signature.',
      });
      return;
    }

    const thankYouTokenSecret =
      process.env.THANK_YOU_TOKEN_SECRET || process.env.RAZORPAY_WEBHOOK_SECRET;
    const outcome = registrationService.handleVerifiedRazorpayEvent(
      req.body,
      thankYouTokenSecret,
      eventId,
    );

    // Trigger Make.com Scenario 2 (Payment Confirmation + WhatsApp/Email Welcome) on verified activation
    if (
      outcome.handled &&
      outcome.payment_status === 'active' &&
      outcome.welcome_member
    ) {
      triggerVerifiedWelcomeNotifications(
        outcome.welcome_member,
        outcome.event_type || 'payment.verified',
      );
    } else if (outcome.handled && outcome.payment_status && outcome.payment_status !== 'active') {
      // Trigger Make.com Scenario 4 (Subscription Status Sync: paused, halted, cancelled, failed, authenticated)
      void dispatchMakeScenarioEvent({
        scenario: 'scenario_4_subscription_status_sync',
        eventType: outcome.event_type || 'subscription.status_changed',
        idempotencyKey: `sub-status:${eventId || outcome.registration_id}:${outcome.payment_status}`,
        payload: {
          lead_code: outcome.registration_id || '',
          member_code: outcome.member_id || '',
          membership_status: outcome.payment_status,
          event_type: outcome.event_type || '',
        },
      });
    }

    res.status(200).json({
      ok: true,
      handled: outcome.handled,
      duplicate: outcome.duplicate ?? false,
      ignored_out_of_order: outcome.ignored_out_of_order ?? false,
      registration_id: outcome.registration_id,
      member_id: outcome.member_id,
      payment_status: outcome.payment_status,
      thank_you_token: outcome.thank_you_token,
    });
  });

  app.post('/api/payments/verify-razorpay', async (req, res) => {
    const clientIp = req.ip || 'unknown';
    if (isRateLimited(clientIp)) {
      res.status(429).json({
        ok: false,
        message: 'Too many verification attempts. Please wait a minute and try again.',
      });
      return;
    }

    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      res.status(400).json({
        ok: false,
        message: 'Invalid payment verification payload.',
      });
      return;
    }

    const result = await registrationService.verifyRazorpayPaymentCallbackAsync(
      req.body,
      {
        razorpayKeyId: process.env.RAZORPAY_KEY_ID,
        razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET,
        thankYouTokenSecret:
          process.env.THANK_YOU_TOKEN_SECRET || process.env.RAZORPAY_WEBHOOK_SECRET,
        supabaseConfig: getSupabaseConfigFromEnv(),
      },
    );

    if (result.ok && result.welcome_member) {
      triggerVerifiedWelcomeNotifications(result.welcome_member, 'payment.verified');
    }

    res.setHeader('Cache-Control', 'no-store');
    res.status(result.statusCode).json({
      ok: result.ok,
      message: result.message,
      member_id: result.welcome_member?.member_id,
      thank_you_token: result.thank_you_token,
      redirect_url: result.redirect_url,
    });
  });

  // Authoritative "Already Paid? Verify & Continue" endpoint across Razorpay + Supabase + durable state
  app.post('/api/payments/reverify', async (req, res) => {
    const clientIp = req.ip || 'unknown';
    if (isRateLimited(clientIp)) {
      res.status(429).json({
        ok: false,
        already_member: false,
        membership_active: false,
        message: 'Bahut zyada verification attempts ho gaye hain. Kripya 1 minute baad dobara try karein.',
      });
      return;
    }

    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      res.status(400).json({
        ok: false,
        already_member: false,
        membership_active: false,
        message: 'Invalid verification request.',
      });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const result = await registrationService.verifyExistingPaidMember(
      {
        email: typeof body.email === 'string' ? body.email : undefined,
        whatsapp_number:
          typeof body.whatsapp_number === 'string' ? body.whatsapp_number : undefined,
        country_code:
          typeof body.country_code === 'string' ? body.country_code : undefined,
        registration_id:
          typeof body.registration_id === 'string' ? body.registration_id : undefined,
        subscription_id:
          typeof body.subscription_id === 'string' ? body.subscription_id : undefined,
        full_name:
          typeof body.full_name === 'string' ? body.full_name : undefined,
      },
      {
        razorpayKeyId: process.env.RAZORPAY_KEY_ID,
        razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET,
        thankYouTokenSecret:
          process.env.THANK_YOU_TOKEN_SECRET || process.env.RAZORPAY_WEBHOOK_SECRET,
        supabaseConfig: getSupabaseConfigFromEnv(),
      },
    );

    if (result.ok && result.welcome_member) {
      triggerVerifiedWelcomeNotifications(result.welcome_member, 'payment.reverified');
    }

    res.setHeader('Cache-Control', 'no-store');
    res.status(result.statusCode).json({
      ok: result.ok,
      already_member: result.already_member,
      membership_active: result.membership_active,
      profile_completed: result.profile_completed,
      registration_id: result.registration_id,
      member_id: result.member_id,
      full_name: result.full_name,
      payment_status: result.payment_status,
      thank_you_token: result.thank_you_token,
      redirect_url: result.redirect_url,
      message: result.message,
    });
  });

  // Handles Razorpay full-page POST redirect callback (mobile UPI / bank 3DS redirects)
  app.post('/api/payments/razorpay-callback', async (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const regFromQuery =
      typeof req.query.registration_id === 'string'
        ? req.query.registration_id.trim()
        : undefined;
    const subFromQuery =
      typeof req.query.subscription_id === 'string'
        ? req.query.subscription_id.trim()
        : undefined;

    const result = await registrationService.verifyRazorpayPaymentCallbackAsync(
      {
        registration_id:
          (typeof body.registration_id === 'string' ? body.registration_id : '') ||
          regFromQuery,
        razorpay_payment_id:
          typeof body.razorpay_payment_id === 'string'
            ? body.razorpay_payment_id
            : undefined,
        razorpay_subscription_id:
          (typeof body.razorpay_subscription_id === 'string'
            ? body.razorpay_subscription_id
            : '') || subFromQuery,
        razorpay_order_id:
          typeof body.razorpay_order_id === 'string'
            ? body.razorpay_order_id
            : undefined,
        razorpay_signature:
          typeof body.razorpay_signature === 'string'
            ? body.razorpay_signature
            : undefined,
      },
      {
        razorpayKeyId: process.env.RAZORPAY_KEY_ID,
        razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET,
        thankYouTokenSecret:
          process.env.THANK_YOU_TOKEN_SECRET || process.env.RAZORPAY_WEBHOOK_SECRET,
        supabaseConfig: getSupabaseConfigFromEnv(),
      },
    );

    if (result.ok && result.welcome_member) {
      triggerVerifiedWelcomeNotifications(result.welcome_member, 'payment.verified');
    }

    res.setHeader('Cache-Control', 'no-store');
    if (result.ok && result.redirect_url) {
      res.redirect(303, result.redirect_url);
      return;
    }

    const fallbackParams = new URLSearchParams();
    if (regFromQuery) fallbackParams.set('registration_id', regFromQuery);
    if (subFromQuery) fallbackParams.set('subscription_id', subFromQuery);
    res.redirect(
      303,
      fallbackParams.toString()
        ? `/thank-you?${fallbackParams.toString()}`
        : '/thank-you',
    );
  });

  // Live payment confirmation polling & Razorpay API reconciliation endpoint
  app.get('/api/registrations/:id/status', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const registrationId = String(req.params.id || '').trim();
    const subscriptionId =
      typeof req.query.subscription_id === 'string'
        ? req.query.subscription_id.trim()
        : undefined;
    const emailHint =
      typeof req.query.email === 'string' ? req.query.email.trim() : undefined;
    const nameHint =
      typeof req.query.name === 'string' ? req.query.name.trim() : undefined;
    const whatsappHint =
      typeof req.query.whatsapp === 'string'
        ? req.query.whatsapp.trim()
        : undefined;
    const syncWithRazorpay = req.query.sync === '1' || req.query.sync === 'true';

    if (!registrationId && !subscriptionId) {
      res.status(400).json({ ok: false, message: 'Missing registration reference.' });
      return;
    }

    const statusResult = await registrationService.checkAndSyncRegistrationStatus(
      {
        registrationId,
        subscriptionId,
        fullName: nameHint,
        email: emailHint,
        whatsapp: whatsappHint,
        syncWithRazorpay,
      },
      {
        razorpayKeyId: process.env.RAZORPAY_KEY_ID,
        razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET,
        thankYouTokenSecret:
          process.env.THANK_YOU_TOKEN_SECRET || process.env.RAZORPAY_WEBHOOK_SECRET,
        supabaseConfig: getSupabaseConfigFromEnv(),
      },
    );

    if (statusResult.membership_active && statusResult.welcome_member) {
      triggerVerifiedWelcomeNotifications(
        statusResult.welcome_member,
        'payment.reconciled',
      );
    }

    res.status(200).json({
      ok: true,
      found: statusResult.found,
      registration_id: statusResult.registration_id,
      payment_status: statusResult.payment_status,
      membership_active: statusResult.membership_active,
      member_id: statusResult.member_id,
      thank_you_token: statusResult.thank_you_token,
      redirect_url: statusResult.redirect_url,
    });
  });

  app.get('/api/thank-you/verify', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');

    // Development-only visual preview when explicitly requested via ?preview=1.
    // Strictly disabled in production (IS_PROD === true).
    if (!IS_PROD && req.query.preview === '1') {
      res.status(200).json({
        verified: true,
        registration_id: 'DEV-PREVIEW',
        member_id: 'GRX-MEM-00001',
        profile_form_url:
          '/family-profile?name=Aarav+Sharma&whatsapp=9876543210&email=aarav%40example.com&payment_id=DEV-PREVIEW&member_id=GRX-MEM-00001',
      });
      return;
    }

    const rawToken =
      typeof req.query.token === 'string' ? req.query.token.trim() : undefined;

    const result = registrationService.verifyThankYouAccess(rawToken, {
      thankYouTokenSecret:
        process.env.THANK_YOU_TOKEN_SECRET || process.env.RAZORPAY_WEBHOOK_SECRET,
    });

    res.status(result.statusCode).json({
      verified: result.verified,
      reason: result.reason,
      registration_id: result.registration_id,
      member_id: result.member_id,
      profile_form_url: result.profile_form_url,
    });
  });

  // Authenticated Admin / Cron endpoint for Opportunity Matching (Weekly Digest & Urgent Alerts)
  app.post('/api/opportunities/match', async (req, res) => {
    const expectedSecret = process.env.GROWX_ADMIN_CRON_SECRET?.trim() || '';
    const providedSecret = req.header('x-growx-admin-secret')?.trim() || '';
    if (!expectedSecret || !timingSafeSecretMatch(expectedSecret, providedSecret)) {
      res.status(401).json({ ok: false, message: 'Unauthorized' });
      return;
    }

    const body = req.body as {
      mode?: MatchingMode;
      batch_key?: string;
      students?: StudentMatchProfile[];
      opportunities?: OpportunityRecord[];
      dispatch_to_make?: boolean;
    };

    const mode: MatchingMode =
      body.mode === 'urgent_alert' ? 'urgent_alert' : 'weekly_digest';
    const batchKey =
      body.batch_key?.trim() || `${mode}-${new Date().toISOString().slice(0, 10)}`;

    const result = matchOpportunitiesForBatch({
      mode,
      batchKey,
      students: Array.isArray(body.students) ? body.students : [],
      opportunities: Array.isArray(body.opportunities) ? body.opportunities : [],
    });

    if (body.dispatch_to_make === true) {
      const scenario =
        mode === 'urgent_alert'
          ? 'scenario_6_urgent_opportunity_alert'
          : 'scenario_5_weekly_opportunity_digest';
      for (const item of result.matched) {
        await dispatchMakeScenarioEvent({
          scenario,
          eventType:
            mode === 'urgent_alert'
              ? 'opportunity.urgent_matched'
              : 'opportunity.weekly_matched',
          idempotencyKey: `${mode}:${item.dedupe_key}`,
          payload: item as unknown as Record<string, unknown>,
        });
      }
    }

    res.status(200).json({ ok: true, ...result });
  });

  // Development-only visual preview of the Profile Completion Welcome Email
  // Uses inline base64 data URIs so all 6 assets render reliably on mobile Chrome/WebView and HTTPS proxies
  if (!IS_PROD) {
    app.get('/api/email/welcome-preview', (req, res) => {
      const fullName =
        typeof req.query.name === 'string' && req.query.name.trim()
          ? req.query.name.trim()
          : 'Mohd Younis';
      const toEmail =
        typeof req.query.email === 'string' && req.query.email.trim()
          ? req.query.email.trim()
          : 'younismd93@gmail.com';
      const details = {
        full_name: fullName,
        email: toEmail,
        member_id: 'GRX-MEM-00001',
        student_count: 1,
      };
      res.setHeader('Cache-Control', 'no-store, max-age=0');
      if (req.query.raw === '1') {
        const email = buildProfileCompletionWelcomeEmailContent(details, undefined, {
          assetMode: 'data_uri',
        });
        res.type('text/html').send(email.html);
        return;
      }
      res.type('text/html').send(renderWelcomeEmailInboxPreviewHtml(details));
    });
  }

  // Admin-authenticated live Welcome Email test endpoint (never pollutes Supabase)
  app.post('/api/email/test-welcome', async (req, res) => {
    const clientIp = req.ip || 'unknown';
    if (isRateLimited(clientIp)) {
      res.status(429).json({ ok: false, message: 'Too many requests.' });
      return;
    }

    const expectedSecret =
      process.env.GROWX_ADMIN_CRON_SECRET?.trim() ||
      process.env.THANK_YOU_TOKEN_SECRET?.trim() ||
      '';
    const providedSecret = req.header('x-growx-admin-secret')?.trim() || '';
    if (!expectedSecret || !timingSafeSecretMatch(expectedSecret, providedSecret)) {
      res.status(401).json({ ok: false, message: 'Unauthorized' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const toEmail = typeof body.email === 'string' ? body.email.trim() : '';
    const fullName =
      typeof body.full_name === 'string' && body.full_name.trim()
        ? body.full_name.trim()
        : 'Mohd Younis';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) {
      res.status(400).json({ ok: false, message: 'Valid email address is required.' });
      return;
    }

    const status = await sendProfileCompletionWelcomeEmail(
      {
        full_name: fullName,
        email: toEmail,
        member_id:
          typeof body.member_id === 'string' && body.member_id.trim()
            ? body.member_id.trim()
            : 'GRX-MEM-TEST01',
        student_count: 1,
      },
      getWelcomeNotificationConfigFromEnv(),
    );

    res.status(status === 'sent' ? 200 : 500).json({
      ok: status === 'sent',
      status,
      to: toEmail,
    });
  });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({
      ok: false,
      message: 'API endpoint not found.',
    });
  });

  if (!IS_PROD) {
    // Allow browser caching of optimized static WebP/email assets during dev sessions for snappy repeat navigation
    app.use('/assets/web', (_req, res, next) => {
      res.setHeader('Cache-Control', 'public, max-age=86400');
      next();
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    const MIME_BY_EXT: Record<string, string> = {
      '.js': 'application/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.svg': 'image/svg+xml; charset=utf-8',
      '.html': 'text/html; charset=utf-8',
    };

    const getAssetCacheControl = (relPath: string): string => {
      const normalized = relPath.replace(/\\/g, '/');
      if (normalized === 'index.html' || normalized.endsWith('/index.html')) {
        return 'no-cache';
      }
      if (
        /^assets\/[^/]+\.(?:js|css|woff2?)$/i.test(normalized)
      ) {
        return 'public, max-age=31536000, immutable';
      }
      if (normalized.startsWith('assets/email/')) {
        return 'public, max-age=2592000, stale-while-revalidate=86400, no-transform';
      }
      if (
        normalized.startsWith('assets/web/') ||
        normalized === 'favicon.png'
      ) {
        return 'public, max-age=2592000, stale-while-revalidate=86400';
      }
      return 'public, max-age=604800';
    };

    // Serve build-time Brotli (.br) or Gzip (.gz) pre-compressed JS/CSS/SVG assets with zero runtime CPU cost
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        next();
        return;
      }
      const ext = path.extname(req.path).toLowerCase();
      const mimeType = MIME_BY_EXT[ext];
      if (!mimeType || ext === '.html') {
        next();
        return;
      }

      const acceptEncoding = String(req.headers['accept-encoding'] || '');
      const encodings: Array<{ enc: 'br' | 'gzip'; suffix: '.br' | '.gz' }> = [];
      if (acceptEncoding.includes('br')) {
        encodings.push({ enc: 'br', suffix: '.br' });
      }
      if (acceptEncoding.includes('gzip')) {
        encodings.push({ enc: 'gzip', suffix: '.gz' });
      }
      if (encodings.length === 0) {
        next();
        return;
      }

      let decodedPath: string;
      try {
        decodedPath = decodeURIComponent(req.path).replace(/^\/+/, '');
      } catch {
        next();
        return;
      }
      const resolved = path.resolve(distDir, decodedPath);
      if (!resolved.startsWith(distDir + path.sep)) {
        next();
        return;
      }

      for (const { enc, suffix } of encodings) {
        const compressedPath = `${resolved}${suffix}`;
        if (fs.existsSync(compressedPath)) {
          res.setHeader('Content-Encoding', enc);
          res.setHeader('Vary', 'Accept-Encoding');
          res.setHeader('Content-Type', mimeType);
          res.setHeader('Cache-Control', getAssetCacheControl(decodedPath));
          res.sendFile(compressedPath);
          return;
        }
      }
      next();
    });

    app.use(
      express.static(distDir, {
        index: false,
        setHeaders(res, filePath) {
          const relPath = path.relative(distDir, filePath);
          res.setHeader('Cache-Control', getAssetCacheControl(relPath));
        },
      }),
    );

    const indexHtmlPath = path.join(distDir, 'index.html');
    const indexHtmlBrPath = `${indexHtmlPath}.br`;
    const indexHtmlGzPath = `${indexHtmlPath}.gz`;

    app.get('*', (req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      const acceptEncoding = String(req.headers['accept-encoding'] || '');
      if (acceptEncoding.includes('br') && fs.existsSync(indexHtmlBrPath)) {
        res.setHeader('Content-Encoding', 'br');
        res.sendFile(indexHtmlBrPath);
        return;
      }
      if (acceptEncoding.includes('gzip') && fs.existsSync(indexHtmlGzPath)) {
        res.setHeader('Content-Encoding', 'gzip');
        res.sendFile(indexHtmlGzPath);
        return;
      }
      res.sendFile(indexHtmlPath);
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`GrowX server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

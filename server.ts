import 'dotenv/config';
import path from 'node:path';
import express, { type Request } from 'express';
import {
  RegistrationService,
  verifyRazorpayWebhookSignature,
} from './server/popupFormAndRazorpayBackend';
import { saveFamilyProfileSubmission } from './server/studentProfileFormBackend';
import {
  getWelcomeNotificationConfigFromEnv,
  sendWelcomeNotifications,
} from './server/welcomeNotificationService';
import type { NormalizedFamilySheetPayload } from './src/utils/studentProfileFormValidation';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const ROOT_DIR = process.cwd();

interface RawBodyRequest extends Request {
  rawBody?: Buffer;
}

const registrationService = new RegistrationService();

// Simple sliding-window IP rate limiter for registration submissions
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
    res.json({ status: 'ok', service: 'growx-landing' });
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

    const body = req.body as Partial<NormalizedFamilySheetPayload> | undefined;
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

    try {
      const outcome = await saveFamilyProfileSubmission(
        body as NormalizedFamilySheetPayload,
      );
      res.status(200).json(outcome);
    } catch {
      res.status(502).json({
        success: false,
        message: 'Google Sheet se connect karte waqt problem aayi. Kripya thodi der baad try karein.',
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
      popupGoogleSheetsUrl: process.env.POPUP_GOOGLE_SHEETS_WEBAPP_URL,
      popupLeadsFilePath: path.join(ROOT_DIR, 'data', 'popup-registrations.json'),
      razorpayKeyId: process.env.RAZORPAY_KEY_ID,
      razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET,
      razorpayPlanId: process.env.RAZORPAY_PLAN_ID,
      razorpayCheckoutUrl: process.env.RAZORPAY_CHECKOUT_URL,
    });

    res.status(result.statusCode).json({
      ok: result.ok,
      duplicate: result.duplicate ?? false,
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
    );

    if (
      outcome.handled &&
      outcome.payment_status === 'active' &&
      outcome.welcome_member &&
      registrationService.claimWelcomeDispatch(outcome.welcome_member)
    ) {
      void sendWelcomeNotifications(
        outcome.welcome_member,
        getWelcomeNotificationConfigFromEnv(),
      );
    }

    res.status(200).json({
      ok: true,
      handled: outcome.handled,
      registration_id: outcome.registration_id,
      payment_status: outcome.payment_status,
      thank_you_token: outcome.thank_you_token,
    });
  });

  app.post('/api/payments/verify-razorpay', (req, res) => {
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

    const result = registrationService.verifyRazorpayPaymentCallback(req.body, {
      razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET,
      thankYouTokenSecret:
        process.env.THANK_YOU_TOKEN_SECRET || process.env.RAZORPAY_WEBHOOK_SECRET,
    });

    if (
      result.ok &&
      result.welcome_member &&
      registrationService.claimWelcomeDispatch(result.welcome_member)
    ) {
      void sendWelcomeNotifications(
        result.welcome_member,
        getWelcomeNotificationConfigFromEnv(),
      );
    }

    res.setHeader('Cache-Control', 'no-store');
    res.status(result.statusCode).json({
      ok: result.ok,
      message: result.message,
      thank_you_token: result.thank_you_token,
      redirect_url: result.redirect_url,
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
        profile_form_url:
          '/family-profile?name=Aarav+Sharma&whatsapp=9876543210&email=aarav%40example.com&payment_id=DEV-PREVIEW',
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
      profile_form_url: result.profile_form_url,
    });
  });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({
      ok: false,
      message: 'API endpoint not found.',
    });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir, { maxAge: '7d' }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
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

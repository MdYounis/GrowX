import fs from 'node:fs';
import path from 'node:path';
import nodemailer from 'nodemailer';

/**
 * GrowX Welcome & Notification Delivery Service.
 *
 * Approved Architecture Rules (Part 2, Part 3 Step 9, Part 8):
 * - Primary channel: WhatsApp Business API (via Make.com or Meta Cloud API adapter)
 *   using APPROVED templates ONLY and ONLY to consenting primary recipients.
 * - NEVER message alternate contacts automatically.
 * - Email and SMS MUST remain DISABLED by default (`disabled` status) unless explicitly
 *   activated in a future phase via `ENABLE_EMAIL_NOTIFICATIONS=true` / `ENABLE_SMS_NOTIFICATIONS=true`.
 */

export interface WelcomeMemberDetails {
  registration_id: string;
  member_id?: string;
  full_name: string;
  email: string;
  whatsapp_number: string;
  whatsapp_e164?: string;
  payment_id?: string | null;
  profile_token?: string | null;
  whatsapp_consent_granted?: boolean;
  is_alternate_contact?: boolean;
}

export interface ProfileCompletionEmailDetails {
  full_name: string;
  email: string;
  member_id?: string | null;
  family_id?: string | null;
  student_names?: string[];
  student_count?: number;
  preferred_language?: string;
}

export interface WelcomeNotificationConfig {
  appUrl?: string;
  /** Optional explicit HTTPS base URL for email assets (e.g. CDN / Supabase Storage public bucket) */
  emailAssetBaseUrl?: string;
  /** Supabase project URL used to derive the public `email-assets` Storage CDN bucket */
  supabaseUrl?: string;
  /** Enables Profile-Completion Welcome Email via SMTP (post-payment email stays permanently disabled) */
  emailEnabled?: boolean;
  /** Future integration flag — MUST default to false per GrowX approved architecture */
  smsEnabled?: boolean;
  smtpHost?: string;
  smtpPort?: string | number;
  smtpUser?: string;
  smtpPass?: string;
  emailFrom?: string;
  whatsappApiToken?: string;
  whatsappPhoneNumberId?: string;
  whatsappTemplateName?: string;
  whatsappTemplateLang?: string;
  /** Enforce approved WhatsApp template usage (defaults to true) */
  requireApprovedWhatsappTemplate?: boolean;
}

export type ChannelDeliveryStatus =
  | 'sent'
  | 'not_configured'
  | 'failed'
  | 'disabled'
  | 'blocked_no_consent'
  | 'blocked_alternate_contact'
  | 'blocked_template_required';

export interface WelcomeNotificationResult {
  profile_url: string;
  whatsapp: ChannelDeliveryStatus;
  email: ChannelDeliveryStatus;
  sms: ChannelDeliveryStatus;
}

export interface EmailInlineAttachment {
  filename: string;
  path: string;
  cid: string;
  contentDisposition: 'inline';
}

export interface WelcomeNotificationDeps {
  fetchFn?: typeof fetch;
  sendMailFn?: (options: {
    host: string;
    port: number;
    secure: boolean;
    user: string;
    pass: string;
    from: string;
    to: string;
    subject: string;
    text: string;
    html: string;
    attachments?: EmailInlineAttachment[];
  }) => Promise<void>;
}

const DEFAULT_PUBLIC_ORIGIN = 'https://wavorzservices.com';

const OFFICIAL_GROWX_LOGO_REL = 'assets/email/growx-logo.png';
const OFFICIAL_GROWX_LOGO_FALLBACK_REL =
  'assets/aistudio/file_00000000fd9882118caf087a22cd8e5c_107513d7.png';
const WELCOME_HERO_STUDENTS_REL = 'assets/email/growx-welcome-students.jpg';
const WELCOME_ICON_CHECK_REL = 'assets/email/icon-check-circle.png';
const WELCOME_ICON_WHATSAPP_REL = 'assets/email/icon-whatsapp.png';
const WELCOME_ICON_BELL_REL = 'assets/email/icon-bell.png';
const WELCOME_ICON_MAIL_REL = 'assets/email/icon-mail.png';

export type EmailAssetMode = 'public_url' | 'cid' | 'data_uri';

const DATA_URI_CACHE = new Map<string, string>();

function resolveLocalEmailAssetPath(
  relAssetPath: string,
  fallbackRelPath?: string,
): string | null {
  const relCandidates = fallbackRelPath
    ? [relAssetPath, fallbackRelPath]
    : [relAssetPath];
  for (const rel of relCandidates) {
    const candidates = [
      path.resolve(process.cwd(), 'public', rel),
      path.resolve(process.cwd(), 'dist', rel),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
  }
  return null;
}

function getAssetMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  return 'image/png';
}

function readAssetAsDataUri(
  relAssetPath: string,
  fallbackRelPath?: string,
): string | null {
  const diskPath = resolveLocalEmailAssetPath(relAssetPath, fallbackRelPath);
  if (!diskPath) return null;
  const cached = DATA_URI_CACHE.get(diskPath);
  if (cached) return cached;
  try {
    const mime = getAssetMimeType(diskPath);
    const base64 = fs.readFileSync(diskPath).toString('base64');
    const uri = `data:${mime};base64,${base64}`;
    DATA_URI_CACHE.set(diskPath, uri);
    return uri;
  } catch {
    return null;
  }
}

function buildEmailAssetRef(
  relAssetPath: string,
  cid: string,
  assetBaseUrl: string,
  assetMode: EmailAssetMode,
  attachments: EmailInlineAttachment[],
  fallbackRelPath?: string,
): string {
  if (assetMode === 'cid') {
    const diskPath = resolveLocalEmailAssetPath(relAssetPath, fallbackRelPath);
    if (diskPath) {
      attachments.push({
        filename: path.basename(diskPath),
        path: diskPath,
        cid,
        contentDisposition: 'inline',
      });
      return `cid:${cid}`;
    }
  }
  if (assetMode === 'data_uri') {
    const dataUri = readAssetAsDataUri(relAssetPath, fallbackRelPath);
    if (dataUri) {
      return dataUri;
    }
  }
  const cleanBase = assetBaseUrl.replace(/\/+$/, '');
  const fileName = path.basename(relAssetPath);
  return `${cleanBase}/${fileName}`;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeHeaderText(value: string, maxLen = 200): string {
  return value.replace(/[\r\n]+/g, ' ').trim().slice(0, maxLen);
}

export function resolveSafePublicOrigin(rawAppUrl?: string): string {
  const candidate = rawAppUrl?.trim();
  if (!candidate) return DEFAULT_PUBLIC_ORIGIN;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.origin;
    }
  } catch {
    // Fall back to canonical production domain if APP_URL is malformed
  }
  return DEFAULT_PUBLIC_ORIGIN;
}

/**
 * Ensures hosted email image URLs always point to a publicly reachable HTTPS origin
 * (never localhost/127.0.0.1, AI Studio auth-gated *.run.app URLs, or plain http://).
 */
export function resolveEmailPublicAssetOrigin(rawAppUrl?: string): string {
  const candidate = rawAppUrl?.trim();
  if (!candidate) return DEFAULT_PUBLIC_ORIGIN;
  try {
    const parsed = new URL(candidate);
    const host = parsed.hostname.toLowerCase();
    const isPrivateOrPreview =
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host.endsWith('.local') ||
      host.endsWith('.run.app');
    if (parsed.protocol === 'https:' && !isPrivateOrPreview) {
      return parsed.origin;
    }
  } catch {
    // Fall back to canonical production domain
  }
  return DEFAULT_PUBLIC_ORIGIN;
}

/**
 * Resolves the public HTTPS base URL for GrowX email images.
 * Priority:
 * 1. Explicit `EMAIL_ASSET_BASE_URL` override (if valid public HTTPS URL).
 * 2. Supabase Storage public CDN (`https://<project>.supabase.co/storage/v1/object/public/email-assets`)
 *    which bypasses Hostinger `hcdn` WAF blocks against Gmail's GoogleImageProxy.
 * 3. Canonical public domain fallback (`https://wavorzservices.com/assets/email`).
 */
export function resolveEmailAssetBaseUrl(options: {
  emailAssetBaseUrl?: string;
  supabaseUrl?: string;
  appUrl?: string;
} = {}): string {
  const explicit = options.emailAssetBaseUrl?.trim();
  if (explicit) {
    try {
      const parsed = new URL(explicit);
      const host = parsed.hostname.toLowerCase();
      if (
        parsed.protocol === 'https:' &&
        host !== 'localhost' &&
        host !== '127.0.0.1' &&
        !host.endsWith('.run.app')
      ) {
        return parsed.toString().replace(/\/+$/, '');
      }
    } catch {
      // Ignore malformed override
    }
  }

  const supabaseUrl = options.supabaseUrl?.trim();
  if (supabaseUrl) {
    try {
      const parsed = new URL(supabaseUrl);
      if (
        parsed.protocol === 'https:' &&
        parsed.hostname.toLowerCase().endsWith('.supabase.co')
      ) {
        return `${parsed.origin}/storage/v1/object/public/email-assets`;
      }
    } catch {
      // Ignore malformed Supabase URL
    }
  }

  return `${resolveEmailPublicAssetOrigin(options.appUrl)}/assets/email`;
}

/**
 * Normalizes a WhatsApp number to Meta WhatsApp Cloud API format (digits only, with country code).
 * Examples: "+91 9858960633" -> "919858960633", "9858960633" -> "919858960633".
 */
export function normalizeWhatsAppDigits(
  whatsappE164?: string,
  whatsappNumber?: string,
): string {
  const raw = (whatsappE164 || whatsappNumber || '').trim();
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) {
    return `91${digits}`;
  }
  if (digits.length >= 11 && digits.length <= 15) {
    return digits;
  }
  return '';
}

export function extractTenDigitMobile(
  whatsappNumber?: string,
  whatsappE164?: string,
): string {
  const direct = (whatsappNumber || '').replace(/\D/g, '');
  if (direct.length === 10) return direct;
  const full = (whatsappE164 || '').replace(/\D/g, '');
  if (full.length === 12 && full.startsWith('91')) {
    return full.slice(2);
  }
  return direct.slice(-10);
}

export function buildWelcomeProfileUrl(
  appUrl: string | undefined,
  member: WelcomeMemberDetails,
): string {
  const origin = resolveSafePublicOrigin(appUrl);
  const params = new URLSearchParams();
  if (member.full_name?.trim()) params.set('name', member.full_name.trim());
  const mobile10 = extractTenDigitMobile(
    member.whatsapp_number,
    member.whatsapp_e164,
  );
  if (mobile10) params.set('whatsapp', mobile10);
  if (member.email?.trim()) params.set('email', member.email.trim());
  const paymentRef = member.payment_id?.trim() || member.registration_id?.trim();
  if (paymentRef) params.set('payment_id', paymentRef);
  if (member.member_id?.trim()) params.set('member_id', member.member_id.trim());
  if (member.profile_token?.trim()) {
    params.set('profile_token', member.profile_token.trim());
  }

  const query = params.toString();
  return query ? `${origin}/family-profile?${query}` : `${origin}/family-profile`;
}

/**
 * Future-compatible email content builder (Email channel remains DISABLED until explicitly enabled).
 */
export function buildWelcomeEmailContent(
  member: WelcomeMemberDetails,
  profileUrl: string,
): { subject: string; text: string; html: string } {
  const safeNameText = sanitizeHeaderText(member.full_name || 'Member', 100);
  const safeNameHtml = escapeHtml(safeNameText);
  const memberDisplayId = member.member_id || member.registration_id || 'Active';
  const safeRegRef = escapeHtml(
    sanitizeHeaderText(member.payment_id || memberDisplayId, 80),
  );
  const safeMemberIdHtml = escapeHtml(sanitizeHeaderText(memberDisplayId, 80));
  const safeUrlHtml = escapeHtml(profileUrl);

  const subject = sanitizeHeaderText(
    `Welcome to GrowX, ${safeNameText}! Complete Your Student Profile`,
    160,
  );

  const text = [
    `Namaste ${safeNameText},`,
    '',
    'Welcome to GrowX by Wavorz Services! Aapki GrowX Membership (₹99/month) successfully activate ho gayi hai.',
    `Member ID: ${memberDisplayId}`,
    `Payment / Reference ID: ${member.payment_id || member.registration_id}`,
    '',
    'Next Step: Apna Family & Student Profile Form complete karein taaki hum aapko aapki education, location aur interests ke hisaab se personalised updates bhej sakein.',
    '',
    `Complete Your Profile Now: ${profileUrl}`,
    '',
    'Team GrowX by Wavorz Services',
  ].join('\n');

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Welcome to GrowX</title>
  </head>
  <body style="margin:0;padding:0;background-color:#F5F3FF;font-family:Inter,Arial,Helvetica,sans-serif;color:#1F1638;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F5F3FF;padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background-color:#FFFFFF;border:1px solid #DDD6FE;border-radius:20px;overflow:hidden;">
            <tr>
              <td style="background:linear-gradient(135deg,#2D1B69 0%,#6D28D9 60%,#9333EA 100%);padding:28px 24px;text-align:center;color:#FFFFFF;">
                <div style="font-size:24px;font-weight:800;letter-spacing:-0.02em;">GrowX</div>
                <div style="font-size:12px;opacity:0.9;margin-top:4px;">by Wavorz Services • Learn • Apply • Earn • Grow</div>
              </td>
            </tr>
            <tr>
              <td style="padding:28px 24px;">
                <h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;color:#2D1B69;">Welcome to GrowX, ${safeNameHtml}!</h1>
                <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#3B2F5C;">
                  Aapki <strong>GrowX Membership (₹99/month)</strong> successfully activate ho gayi hai.
                </p>
                <div style="background-color:#F5F3FF;border:1px solid #DDD6FE;border-radius:12px;padding:14px 16px;margin:0 0 22px;font-size:14px;color:#2D1B69;">
                  <div><strong>Member ID:</strong> <span style="font-family:monospace;">${safeMemberIdHtml}</span></div>
                  <div><strong>Payment / Reference ID:</strong> <span style="font-family:monospace;">${safeRegRef}</span></div>
                </div>
                <table role="presentation" cellspacing="0" cellpadding="0" style="margin:24px auto;">
                  <tr>
                    <td align="center" style="border-radius:999px;background-color:#6D28D9;">
                      <a href="${safeUrlHtml}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:14px 28px;font-size:15px;font-weight:700;color:#FFFFFF;text-decoration:none;border-radius:999px;">
                        Complete Your Student Profile Now &rarr;
                      </a>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, text, html };
}

/**
 * Builds the automated Welcome Email sent right after a customer completes
 * their Detailed Family & Student Profile Form.
 * - Authentic, clean GrowX purple transactional email format (multipart HTML + structured Plain Text).
 * - Uses the official GrowX logo, custom Indian students portrait, customer's FULL NAME, and ZERO emojis.
 * - Strictly escapes all user-supplied strings and NEVER includes disability or alternate contact data.
 * - Supports inline CID attachments (`cid`) for Gmail/Outlook SMTP delivery and inline base64 (`data_uri`) for live preview.
 */
export function buildProfileCompletionWelcomeEmailContent(
  details: ProfileCompletionEmailDetails,
  appUrl?: string,
  options: {
    useCidAttachments?: boolean;
    assetMode?: EmailAssetMode;
    emailAssetBaseUrl?: string;
    supabaseUrl?: string;
  } = {},
): {
  subject: string;
  text: string;
  html: string;
  attachments: EmailInlineAttachment[];
} {
  const assetBaseUrl = resolveEmailAssetBaseUrl({
    emailAssetBaseUrl: options.emailAssetBaseUrl,
    supabaseUrl: options.supabaseUrl,
    appUrl,
  });
  const assetMode: EmailAssetMode =
    options.assetMode ?? (options.useCidAttachments === true ? 'cid' : 'public_url');
  const attachments: EmailInlineAttachment[] = [];

  const safeNameText = sanitizeHeaderText(details.full_name || 'Member', 100);
  const safeNameHtml = escapeHtml(safeNameText);
  const cleanedStudents = (details.student_names || [])
    .map((n) => sanitizeHeaderText(n, 80))
    .filter(Boolean)
    .slice(0, 10);
  const studentCount = Math.max(
    1,
    details.student_count || cleanedStudents.length || 1,
  );
  const safeMemberIdText = details.member_id
    ? sanitizeHeaderText(details.member_id, 80)
    : '';
  const safeMemberIdHtml = escapeHtml(safeMemberIdText);

  const logoSrc = escapeHtml(
    buildEmailAssetRef(
      OFFICIAL_GROWX_LOGO_REL,
      'growx-official-logo',
      assetBaseUrl,
      assetMode,
      attachments,
      OFFICIAL_GROWX_LOGO_FALLBACK_REL,
    ),
  );
  const heroStudentsSrc = escapeHtml(
    buildEmailAssetRef(
      WELCOME_HERO_STUDENTS_REL,
      'growx-welcome-students',
      assetBaseUrl,
      assetMode,
      attachments,
    ),
  );
  const checkIconSrc = escapeHtml(
    buildEmailAssetRef(
      WELCOME_ICON_CHECK_REL,
      'growx-icon-check',
      assetBaseUrl,
      assetMode,
      attachments,
    ),
  );
  const whatsappIconSrc = escapeHtml(
    buildEmailAssetRef(
      WELCOME_ICON_WHATSAPP_REL,
      'growx-icon-whatsapp',
      assetBaseUrl,
      assetMode,
      attachments,
    ),
  );
  const bellIconSrc = escapeHtml(
    buildEmailAssetRef(
      WELCOME_ICON_BELL_REL,
      'growx-icon-bell',
      assetBaseUrl,
      assetMode,
      attachments,
    ),
  );
  const mailIconSrc = escapeHtml(
    buildEmailAssetRef(
      WELCOME_ICON_MAIL_REL,
      'growx-icon-mail',
      assetBaseUrl,
      assetMode,
      attachments,
    ),
  );

  const subject = sanitizeHeaderText(
    `Welcome to GrowX, ${safeNameText}! Your Family & Student Profile is Complete`,
    160,
  );

  const studentSummaryValueText =
    cleanedStudents.length > 0
      ? `${cleanedStudents.join(', ')} (${studentCount})`
      : `${studentCount} Student Profile`;

  const studentSummaryValueHtml =
    cleanedStudents.length > 0
      ? `${cleanedStudents.map((s) => escapeHtml(s)).join(', ')} (${studentCount})`
      : `${studentCount} Student Profile`;

  const text = [
    'GrowX by Wavorz Services',
    '==================================================',
    'WELCOME TO GROWX!',
    'Your Family & Student Profile is Complete',
    '==================================================',
    '',
    `Hi ${safeNameText},`,
    '',
    'Shukriya! Aapka Family & Student Profile successfully submit ho gaya hai.',
    'Ab hum aapke education, interests aur goals ke hisaab se relevant opportunities',
    'ka update aapko directly WhatsApp aur Email par bhejenge.',
    '',
    '--------------------------------------------------',
    'ACCOUNT SUMMARY',
    '--------------------------------------------------',
    ...(safeMemberIdText ? [`Member ID      : ${safeMemberIdText}`] : []),
    'Profile Status : Active & Complete',
    `Students Added : ${studentSummaryValueText}`,
    '',
    '--------------------------------------------------',
    'WHAT YOU WILL RECEIVE',
    '--------------------------------------------------',
    '1. Weekly Updates',
    '   Har week aapko personalised opportunity updates WhatsApp par milengi.',
    '',
    '2. Important Alerts',
    '   Koi important ya time-sensitive opportunity hogi to hum aapko turant inform karenge.',
    '',
    '3. Email Notifications',
    '   Selected updates aur important information aapke email par bhi bheji jayegi.',
    '',
    '--------------------------------------------------',
    'Warm regards,',
    'Team GrowX',
    'by Wavorz Services',
    '',
    'Inbox Tip: Agar yeh email Spam ya Promotions folder mein aaya ho, toh kripya',
    'isse "Not Spam" mark kar dein taaki GrowX ki saari updates seedha aapke',
    'Primary Inbox mein aayein.',
    '',
    'Need help? Write to us at team@wavorzservices.com',
  ].join('\n');

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="color-scheme" content="light only" />
    <meta name="supported-color-schemes" content="light only" />
    <title>${escapeHtml(subject)}</title>
    <style>
      @media only screen and (max-width: 580px) {
        .email-outer { padding: 12px 8px !important; }
        .email-sheet { border-radius: 12px !important; }
        .email-pad { padding-left: 18px !important; padding-right: 18px !important; }
        .hero-col { display: block !important; width: 100% !important; text-align: center !important; padding-left: 0 !important; padding-right: 0 !important; }
        .hero-img-cell { padding-bottom: 14px !important; }
        .hero-title { font-size: 26px !important; text-align: center !important; }
        .hero-badge-table { margin: 0 auto !important; }
        .feature-col { display: block !important; width: 100% !important; border-right: 0 !important; border-bottom: 1px solid #E5DAFE !important; padding: 14px 12px !important; box-sizing: border-box !important; }
        .feature-col-last { border-bottom: 0 !important; }
        .logo-rule { width: 28px !important; }
      }
    </style>
  </head>
  <body style="margin:0;padding:0;background-color:#F5F3FA;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,Helvetica,sans-serif;color:#1F1638;-webkit-font-smoothing:antialiased;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" class="email-outer" style="background-color:#F5F3FA;padding:20px 10px;">
      <tr>
        <td align="center">
          <!-- Standard 600px Transactional Email Container -->
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" class="email-sheet" style="max-width:600px;background-color:#FFFFFF;border:1px solid #E5DCFA;border-top:4px solid #7C3AED;border-radius:14px;overflow:hidden;">

            <!-- 1. EMAIL LETTERHEAD: OFFICIAL GROWX LOGO -->
            <tr>
              <td align="center" class="email-pad" style="padding:22px 28px 14px;background-color:#FFFFFF;border-bottom:1px solid #F1EBFF;">
                <table role="presentation" cellspacing="0" cellpadding="0" align="center" style="margin:0 auto;">
                  <tr>
                    <td valign="middle" style="padding-right:14px;">
                      <div class="logo-rule" style="width:52px;height:1.5px;background-color:#A855F7;line-height:1px;font-size:1px;">&nbsp;</div>
                    </td>
                    <td valign="middle" align="center">
                      <img src="${logoSrc}" alt="GrowX by Wavorz Services" width="168" height="56" style="display:block;width:168px;max-width:168px;height:auto;border:0;outline:none;text-decoration:none;margin:0 auto;" />
                    </td>
                    <td valign="middle" style="padding-left:14px;">
                      <div class="logo-rule" style="width:52px;height:1.5px;background-color:#A855F7;line-height:1px;font-size:1px;">&nbsp;</div>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>

            <!-- 2. COMPACT WELCOME HEADER WITH RELEVANT STUDENTS PHOTO (NO EMOJIS) -->
            <tr>
              <td class="email-pad" style="padding:20px 28px 16px;background-color:#FFFFFF;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                  <tr>
                    <td width="42%" valign="middle" align="center" class="hero-col hero-img-cell" style="padding-right:16px;">
                      <img src="${heroStudentsSrc}" alt="GrowX student giving thumbs up" width="206" height="186" style="display:block;width:206px;max-width:100%;height:auto;border:0;border-radius:12px;margin:0 auto;" />
                    </td>
                    <td width="58%" valign="middle" align="left" class="hero-col" style="padding-left:4px;">
                      <div style="font-size:11px;line-height:1.3;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#7C3AED;margin-bottom:6px;">
                        Profile Confirmation
                      </div>
                      <h1 class="hero-title" style="margin:0 0 12px;font-size:30px;line-height:1.15;font-weight:800;letter-spacing:-0.02em;color:#2D1B69;">
                        Welcome to <span style="color:#7C3AED;">GrowX!</span>
                      </h1>
                      <table role="presentation" cellspacing="0" cellpadding="0" class="hero-badge-table" style="background-color:#F5F0FF;border:1px solid #E2D4FE;border-radius:10px;">
                        <tr>
                          <td valign="middle" style="padding:8px 8px 8px 12px;">
                            <img src="${checkIconSrc}" alt="" width="26" height="26" style="display:block;width:26px;height:26px;border:0;" />
                          </td>
                          <td valign="middle" style="padding:8px 14px 8px 2px;text-align:left;">
                            <div style="font-size:13.5px;line-height:1.3;font-weight:700;color:#2D1B69;">
                              Your Family &amp; Student<br />Profile is Complete
                            </div>
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>

            <!-- 3. PERSONALIZED EMAIL BODY (CUSTOMER FULL NAME + CLEAR TEXT) -->
            <tr>
              <td class="email-pad" style="padding:4px 28px 18px;text-align:left;background-color:#FFFFFF;">
                <p style="margin:0 0 10px;font-size:18px;line-height:1.35;font-weight:800;color:#6D28D9;">
                  Hi ${safeNameHtml},
                </p>
                <p style="margin:0;font-size:15px;line-height:1.65;color:#2A1F47;">
                  <strong style="color:#1F1638;">Shukriya!</strong> Aapka Family &amp; Student Profile successfully submit ho gaya hai. Ab hum aapke education, interests aur goals ke hisaab se relevant opportunities ka update aapko directly <strong style="color:#6D28D9;">WhatsApp aur Email</strong> par bhejenge.
                </p>
              </td>
            </tr>

            <!-- 4. STRUCTURED ACCOUNT SUMMARY BLOCK -->
            <tr>
              <td class="email-pad" style="padding:0 28px 18px;background-color:#FFFFFF;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#FAF8FF;border:1px solid #EAE0FF;border-radius:10px;">
                  <tr>
                    <td style="padding:12px 16px;">
                      <div style="font-size:11px;line-height:1.3;font-weight:700;letter-spacing:0.07em;text-transform:uppercase;color:#6D28D9;margin-bottom:8px;">
                        Account Summary
                      </div>
                      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:13.5px;line-height:1.5;color:#2A1F47;">
                        ${
                          safeMemberIdHtml
                            ? `<tr>
                          <td width="112" style="padding:3px 8px 3px 0;color:#5E4E84;font-weight:600;white-space:nowrap;">Member ID</td>
                          <td style="padding:3px 0;color:#1F1638;font-weight:700;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;white-space:nowrap;">${safeMemberIdHtml}</td>
                        </tr>`
                            : ''
                        }
                        <tr>
                          <td width="112" style="padding:3px 8px 3px 0;color:#5E4E84;font-weight:600;white-space:nowrap;">Profile Status</td>
                          <td style="padding:3px 0;color:#6D28D9;font-weight:700;">Active &amp; Complete</td>
                        </tr>
                        <tr>
                          <td width="112" style="padding:3px 8px 3px 0;color:#5E4E84;font-weight:600;white-space:nowrap;">Students Added</td>
                          <td style="padding:3px 0;color:#1F1638;font-weight:600;">${studentSummaryValueHtml}</td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>

            <!-- 5. WHAT YOU WILL RECEIVE (3 CLEAN STRUCTURED COLUMNS) -->
            <tr>
              <td class="email-pad" style="padding:0 28px 22px;background-color:#FFFFFF;">
                <div style="font-size:11.5px;line-height:1.3;font-weight:700;letter-spacing:0.07em;text-transform:uppercase;color:#6D28D9;margin-bottom:10px;">
                  What You Will Receive
                </div>
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F7F3FF;border:1px solid #E8DDFF;border-radius:12px;">
                  <tr>
                    <td width="33.33%" valign="top" align="center" class="feature-col" style="padding:18px 12px;border-right:1px solid #E5DAFE;text-align:center;">
                      <img src="${whatsappIconSrc}" alt="" width="32" height="32" style="display:block;width:32px;height:32px;border:0;margin:0 auto 8px;" />
                      <div style="font-size:14px;line-height:1.3;font-weight:800;color:#2D1B69;margin-bottom:5px;">
                        Weekly Updates
                      </div>
                      <div style="font-size:12.5px;line-height:1.45;color:#362856;">
                        Har week aapko personalised opportunity updates WhatsApp par milengi.
                      </div>
                    </td>
                    <td width="33.33%" valign="top" align="center" class="feature-col" style="padding:18px 12px;border-right:1px solid #E5DAFE;text-align:center;">
                      <img src="${bellIconSrc}" alt="" width="32" height="32" style="display:block;width:32px;height:32px;border:0;margin:0 auto 8px;" />
                      <div style="font-size:14px;line-height:1.3;font-weight:800;color:#2D1B69;margin-bottom:5px;">
                        Important Alerts
                      </div>
                      <div style="font-size:12.5px;line-height:1.45;color:#362856;">
                        Koi important ya time-sensitive opportunity hogi to hum aapko turant inform karenge.
                      </div>
                    </td>
                    <td width="33.33%" valign="top" align="center" class="feature-col feature-col-last" style="padding:18px 12px;text-align:center;">
                      <img src="${mailIconSrc}" alt="" width="32" height="32" style="display:block;width:32px;height:32px;border:0;margin:0 auto 8px;" />
                      <div style="font-size:14px;line-height:1.3;font-weight:800;color:#2D1B69;margin-bottom:5px;">
                        Email Notifications
                      </div>
                      <div style="font-size:12.5px;line-height:1.45;color:#362856;">
                        Selected updates aur important information aapke email par bhi bheji jayegi.
                      </div>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>

            <!-- 6. EMAIL SIGNATURE WITH GROWX PURPLE ACCENT BAR -->
            <tr>
              <td class="email-pad" style="padding:2px 28px 24px;text-align:left;background-color:#FFFFFF;">
                <table role="presentation" cellspacing="0" cellpadding="0">
                  <tr>
                    <td width="4" style="width:4px;background-color:#7C3AED;border-radius:4px;font-size:1px;line-height:1px;">&nbsp;</td>
                    <td style="padding-left:12px;">
                      <div style="font-size:14px;line-height:1.35;color:#362856;font-weight:500;">
                        Warm regards,
                      </div>
                      <div style="font-size:18px;line-height:1.25;color:#2D1B69;font-weight:800;margin-top:2px;">
                        Team GrowX
                      </div>
                      <div style="font-size:13px;line-height:1.35;color:#5E4E84;font-weight:600;margin-top:1px;">
                        by Wavorz Services
                      </div>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>

            <!-- 7. STANDARD TRANSACTIONAL EMAIL FOOTER -->
            <tr>
              <td class="email-pad" style="padding:16px 28px;background-color:#FAF8FF;border-top:1px solid #EDE6FF;text-align:left;">
                <p style="margin:0 0 6px;font-size:12px;line-height:1.55;color:#5E4E84;">
                  <strong style="color:#2D1B69;">Inbox Tip:</strong> Agar yeh email Spam ya Promotions folder mein aaya ho, toh kripya <strong>&ldquo;Not Spam&rdquo;</strong> mark karein taaki GrowX ki saari future updates seedha aapke Primary Inbox mein aayein.
                </p>
                <p style="margin:0;font-size:12px;line-height:1.5;color:#6B5E8A;">
                  Need help? Email us at <a href="mailto:team@wavorzservices.com" style="color:#6D28D9;font-weight:700;text-decoration:none;">team@wavorzservices.com</a> &nbsp;&bull;&nbsp; GrowX by Wavorz Services
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, text, html, attachments };
}

/**
 * Wraps the real Welcome Email inside a realistic Inbox preview shell (From/To/Subject +
 * Branded HTML vs Plain Text toggle) with all 6 images embedded as inline base64 data URIs
 * so preview links work 100% reliably on mobile Chrome, Android WebViews, and HTTPS proxies.
 */
export function renderWelcomeEmailInboxPreviewHtml(
  details: ProfileCompletionEmailDetails,
  appUrl?: string,
): string {
  const email = buildProfileCompletionWelcomeEmailContent(details, appUrl, {
    assetMode: 'data_uri',
  });
  const bodyMatch = email.html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const styleMatch = email.html.match(/<style[^>]*>([\s\S]*?)<\/style>/i);
  const innerEmailBody = bodyMatch ? bodyMatch[1] : email.html;
  const emailMediaCss = styleMatch ? styleMatch[1] : '';
  const safeTo = escapeHtml(
    sanitizeHeaderText(details.email || 'younismd93@gmail.com', 160),
  );
  const safeSubject = escapeHtml(email.subject);
  const safePlainText = escapeHtml(email.text);

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Inbox Preview &mdash; ${safeSubject}</title>
    <style>
      * { box-sizing: border-box; }
      body {
        margin: 0;
        padding: 0;
        background-color: #ECE7F6;
        color: #1F1638;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, Helvetica, sans-serif;
        -webkit-font-smoothing: antialiased;
      }
      .inbox-shell {
        max-width: 720px;
        margin: 0 auto;
        padding: 16px 12px 32px;
      }
      .inbox-topbar {
        background-color: #2D1B69;
        color: #FFFFFF;
        border-radius: 14px 14px 0 0;
        padding: 14px 18px;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
      }
      .inbox-topbar-title {
        font-size: 14px;
        font-weight: 700;
        letter-spacing: -0.01em;
      }
      .inbox-topbar-sub {
        font-size: 11.5px;
        color: #DDD6FE;
        margin-top: 2px;
      }
      .inbox-tabs {
        display: inline-flex;
        background-color: rgba(255, 255, 255, 0.14);
        border-radius: 10px;
        padding: 3px;
        gap: 4px;
      }
      .inbox-tab-btn {
        border: 0;
        background: transparent;
        color: #EDE9FE;
        font-family: inherit;
        font-size: 12.5px;
        font-weight: 700;
        padding: 7px 12px;
        border-radius: 7px;
        cursor: pointer;
        transition: background-color 0.15s ease, color 0.15s ease;
      }
      .inbox-tab-btn[aria-selected="true"] {
        background-color: #FFFFFF;
        color: #2D1B69;
      }
      .inbox-meta {
        background-color: #FFFFFF;
        border-left: 1px solid #DFD5F5;
        border-right: 1px solid #DFD5F5;
        border-bottom: 1px solid #EAE2FA;
        padding: 16px 18px;
      }
      .inbox-subject {
        margin: 0 0 10px;
        font-size: 17px;
        line-height: 1.35;
        font-weight: 800;
        color: #1F1638;
      }
      .inbox-meta-row {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        font-size: 13px;
        line-height: 1.5;
        color: #4C3D70;
        margin-top: 3px;
      }
      .inbox-meta-label {
        width: 58px;
        font-weight: 700;
        color: #6D28D9;
        flex-shrink: 0;
      }
      .inbox-meta-val {
        color: #1F1638;
        word-break: break-word;
      }
      .inbox-pane {
        background-color: #F5F3FA;
        border: 1px solid #DFD5F5;
        border-top: 0;
        border-radius: 0 0 14px 14px;
        overflow: hidden;
      }
      .inbox-plain-wrap {
        padding: 20px;
        background-color: #FFFFFF;
      }
      .inbox-plain-note {
        font-size: 12px;
        color: #5E4E84;
        background-color: #FAF8FF;
        border: 1px solid #E8DDFF;
        border-radius: 8px;
        padding: 10px 12px;
        margin-bottom: 14px;
      }
      .inbox-plain-pre {
        margin: 0;
        white-space: pre-wrap;
        word-break: break-word;
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        font-size: 13px;
        line-height: 1.6;
        color: #1F1638;
        background-color: #FAF9FD;
        border: 1px solid #EAE2FA;
        border-radius: 10px;
        padding: 16px;
      }
      .inbox-hidden { display: none !important; }
      @media only screen and (max-width: 580px) {
        .inbox-shell { padding: 8px 6px 24px; }
        .inbox-topbar { padding: 12px 14px; }
        .inbox-meta { padding: 14px; }
        .inbox-subject { font-size: 15.5px; }
        .inbox-plain-wrap { padding: 14px; }
      }
      ${emailMediaCss}
    </style>
  </head>
  <body>
    <main class="inbox-shell">
      <header class="inbox-topbar">
        <div>
          <div class="inbox-topbar-title">GrowX Automated Welcome Email Preview</div>
          <div class="inbox-topbar-sub">Real Multipart Email (HTML + Plain Text + Embedded Images)</div>
        </div>
        <div class="inbox-tabs" role="tablist" aria-label="Email format view">
          <button type="button" id="tab-html" class="inbox-tab-btn" role="tab" aria-selected="true" aria-controls="panel-html">Branded Email</button>
          <button type="button" id="tab-text" class="inbox-tab-btn" role="tab" aria-selected="false" aria-controls="panel-text">Plain Text</button>
        </div>
      </header>

      <section class="inbox-meta" aria-label="Email message headers">
        <h2 class="inbox-subject">${safeSubject}</h2>
        <div class="inbox-meta-row">
          <span class="inbox-meta-label">From:</span>
          <span class="inbox-meta-val">GrowX by Wavorz Services &lt;team@wavorzservices.com&gt;</span>
        </div>
        <div class="inbox-meta-row">
          <span class="inbox-meta-label">To:</span>
          <span class="inbox-meta-val">${safeTo}</span>
        </div>
        <div class="inbox-meta-row">
          <span class="inbox-meta-label">Delivery:</span>
          <span class="inbox-meta-val">Hostinger SMTP (TLS 465) &bull; Hosted HTTPS Images on wavorzservices.com (zero file attachments in Gmail/Outlook)</span>
        </div>
      </section>

      <section class="inbox-pane">
        <div id="panel-html" role="tabpanel" aria-labelledby="tab-html">
          ${innerEmailBody}
        </div>
        <div id="panel-text" class="inbox-plain-wrap inbox-hidden" role="tabpanel" aria-labelledby="tab-text">
          <div class="inbox-plain-note">
            Yeh exact <strong>Plain Text</strong> email version har customer ke email ke saath automatically bheji jaati hai (multipart/alternative format), taaki har email app aur smartwatch/notification preview mein clean text dikhe.
          </div>
          <pre class="inbox-plain-pre">${safePlainText}</pre>
        </div>
      </section>
    </main>
    <script>
      (function () {
        var tabHtml = document.getElementById('tab-html');
        var tabText = document.getElementById('tab-text');
        var panelHtml = document.getElementById('panel-html');
        var panelText = document.getElementById('panel-text');
        if (!tabHtml || !tabText || !panelHtml || !panelText) return;
        function activate(mode) {
          var isHtml = mode === 'html';
          tabHtml.setAttribute('aria-selected', isHtml ? 'true' : 'false');
          tabText.setAttribute('aria-selected', isHtml ? 'false' : 'true');
          panelHtml.classList.toggle('inbox-hidden', !isHtml);
          panelText.classList.toggle('inbox-hidden', isHtml);
        }
        tabHtml.addEventListener('click', function () { activate('html'); });
        tabText.addEventListener('click', function () { activate('text'); });
      })();
    </script>
  </body>
</html>`;
}

/**
 * Builds the approved WhatsApp Business API template message payload containing:
 * - Welcome to GrowX & member name
 * - Confirmed Member ID
 * - Next-step Profile Completion URL
 */
export function buildWelcomeWhatsAppPayload(
  toDigits: string,
  member: WelcomeMemberDetails,
  profileUrl: string,
  config: Pick<
    WelcomeNotificationConfig,
    'whatsappTemplateName' | 'whatsappTemplateLang'
  >,
): Record<string, unknown> {
  const memberName = sanitizeHeaderText(member.full_name || 'Member', 80);
  const memberIdText = sanitizeHeaderText(
    member.member_id || member.registration_id || 'GRX-MEMBER',
    64,
  );
  const templateName = config.whatsappTemplateName?.trim();
  const templateLang = config.whatsappTemplateLang?.trim() || 'en';

  if (templateName) {
    return {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: toDigits,
      type: 'template',
      template: {
        name: templateName,
        language: { code: templateLang },
        components: [
          {
            type: 'body',
            parameters: [
              { type: 'text', text: memberName },
              { type: 'text', text: memberIdText },
              { type: 'text', text: profileUrl },
            ],
          },
        ],
      },
    };
  }

  return {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: toDigits,
    type: 'text',
    text: {
      preview_url: true,
      body: [
        `Namaste ${memberName}!`,
        `Welcome to GrowX — aapki ₹99/month membership confirm ho gayi hai.`,
        `Member ID: ${memberIdText}`,
        '',
        'Next Step: Apna Family & Student Profile complete karein:',
        profileUrl,
      ].join('\n'),
    },
  };
}

async function defaultSendMail(options: {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
  to: string;
  subject: string;
  text: string;
  html: string;
  attachments?: EmailInlineAttachment[];
}): Promise<void> {
  const transporter = nodemailer.createTransport({
    host: options.host,
    port: options.port,
    secure: options.secure,
    auth: {
      user: options.user,
      pass: options.pass,
    },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });

  await transporter.sendMail({
    from: options.from,
    to: options.to,
    subject: options.subject,
    text: options.text,
    html: options.html,
    attachments: options.attachments,
  });
}

/**
 * Dispatches Welcome Confirmation exclusively after verified payment confirmation.
 * - WhatsApp: Primary channel (approved template + explicit consent + never alternate contacts).
 * - Email & SMS: Strictly DISABLED by default per approved GrowX architecture.
 */
export async function sendWelcomeNotifications(
  member: WelcomeMemberDetails,
  config: WelcomeNotificationConfig,
  deps: WelcomeNotificationDeps = {},
): Promise<WelcomeNotificationResult> {
  const profileUrl = buildWelcomeProfileUrl(config.appUrl, member);
  const fetchImpl = deps.fetchFn ?? fetch;

  // Post-payment "Complete Your Student Profile Now" email is permanently disabled so customers
  // receive ONLY the single branded Welcome Email after completing their Family & Student Profile.
  const emailPromise = Promise.resolve<ChannelDeliveryStatus>('disabled');

  // SMS MUST remain disabled per approved GrowX architecture
  const smsStatus: ChannelDeliveryStatus =
    config.smsEnabled === true ? 'not_configured' : 'disabled';

  const whatsappPromise = (async (): Promise<ChannelDeliveryStatus> => {
    if (member.is_alternate_contact === true) {
      return 'blocked_alternate_contact';
    }
    if (member.whatsapp_consent_granted === false) {
      return 'blocked_no_consent';
    }

    const apiToken = config.whatsappApiToken?.trim();
    const phoneNumberId = config.whatsappPhoneNumberId?.trim();
    const toDigits = normalizeWhatsAppDigits(
      member.whatsapp_e164,
      member.whatsapp_number,
    );

    if (
      !apiToken ||
      !phoneNumberId ||
      !/^\d{5,30}$/.test(phoneNumberId) ||
      !toDigits
    ) {
      return 'not_configured';
    }

    const requireTemplate = config.requireApprovedWhatsappTemplate !== false;
    if (requireTemplate && !config.whatsappTemplateName?.trim()) {
      return 'blocked_template_required';
    }

    try {
      const endpoint = `https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}/messages`;
      const payload = buildWelcomeWhatsAppPayload(
        toDigits,
        member,
        profileUrl,
        config,
      );
      const res = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiToken}`,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(10_000),
      });

      if (!res.ok) {
        console.warn('[Welcome WhatsApp] Meta Cloud API returned non-OK status', {
          registration_id: member.registration_id,
          status: res.status,
        });
        return 'failed';
      }
      return 'sent';
    } catch (err) {
      console.warn('[Welcome WhatsApp] Failed to send welcome WhatsApp message', {
        registration_id: member.registration_id,
        reason: err instanceof Error ? err.message : 'unknown_error',
      });
      return 'failed';
    }
  })();

  const [email, whatsapp] = await Promise.all([emailPromise, whatsappPromise]);
  return {
    profile_url: profileUrl,
    whatsapp,
    email,
    sms: smsStatus,
  };
}

/**
 * Dispatches the automated Welcome Email right after a customer completes
 * their Detailed Family & Student Profile Form.
 * Requires `ENABLE_EMAIL_NOTIFICATIONS=true` and server-side SMTP env vars.
 */
export async function sendProfileCompletionWelcomeEmail(
  details: ProfileCompletionEmailDetails,
  config: WelcomeNotificationConfig,
  deps: Pick<WelcomeNotificationDeps, 'sendMailFn'> = {},
): Promise<ChannelDeliveryStatus> {
  if (config.emailEnabled !== true) {
    return 'disabled';
  }

  const smtpHost = config.smtpHost?.trim();
  const smtpUser = config.smtpUser?.trim();
  const smtpPass = config.smtpPass?.trim();
  const recipientEmail = sanitizeHeaderText(details.email || '', 160);
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail);

  if (!smtpHost || !smtpUser || !smtpPass || !emailValid) {
    return 'not_configured';
  }

  const parsedPort = Number(config.smtpPort) || 465;
  const port =
    Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535
      ? parsedPort
      : 465;
  const secure = port === 465;
  const fromHeader =
    sanitizeHeaderText(config.emailFrom || '', 160) ||
    `GrowX by Wavorz Services <${smtpUser}>`;

  const sendMailImpl = deps.sendMailFn ?? defaultSendMail;

  try {
    // Serve images from Supabase Storage public CDN (bypassing Hostinger hcdn WAF blocks
    // against Gmail's GoogleImageProxy) with ZERO MIME attachments for clean Primary Inbox delivery.
    const { subject, text, html } =
      buildProfileCompletionWelcomeEmailContent(details, config.appUrl, {
        assetMode: 'public_url',
        emailAssetBaseUrl: config.emailAssetBaseUrl,
        supabaseUrl: config.supabaseUrl,
      });
    await sendMailImpl({
      host: smtpHost,
      port,
      secure,
      user: smtpUser,
      pass: smtpPass,
      from: fromHeader,
      to: recipientEmail,
      subject,
      text,
      html,
    });
    return 'sent';
  } catch (err) {
    console.warn('[Profile Welcome Email] Failed to send profile completion welcome email', {
      family_id: details.family_id || null,
      reason: err instanceof Error ? err.message : 'unknown_error',
    });
    return 'failed';
  }
}

export function getWelcomeNotificationConfigFromEnv(): WelcomeNotificationConfig {
  return {
    appUrl: process.env.APP_URL,
    emailAssetBaseUrl: process.env.EMAIL_ASSET_BASE_URL,
    supabaseUrl: process.env.SUPABASE_URL,
    // Strictly disabled by default per GrowX Master Spec
    emailEnabled: process.env.ENABLE_EMAIL_NOTIFICATIONS === 'true',
    smsEnabled: process.env.ENABLE_SMS_NOTIFICATIONS === 'true',
    smtpHost: process.env.EMAIL_SMTP_HOST,
    smtpPort: process.env.EMAIL_SMTP_PORT,
    smtpUser: process.env.EMAIL_SMTP_USER,
    smtpPass: process.env.EMAIL_SMTP_PASS,
    emailFrom: process.env.EMAIL_FROM,
    whatsappApiToken: process.env.WHATSAPP_API_TOKEN,
    whatsappPhoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID,
    whatsappTemplateName: process.env.WHATSAPP_WELCOME_TEMPLATE_NAME,
    whatsappTemplateLang: process.env.WHATSAPP_WELCOME_TEMPLATE_LANG,
    requireApprovedWhatsappTemplate: true,
  };
}

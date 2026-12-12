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
  /** Future integration flag — MUST default to false per GrowX approved architecture */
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
  }) => Promise<void>;
}

const DEFAULT_PUBLIC_ORIGIN = 'https://wavorzservices.com';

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
 * Strictly escapes all user-supplied strings and NEVER includes disability or alternate contact data.
 */
export function buildProfileCompletionWelcomeEmailContent(
  details: ProfileCompletionEmailDetails,
  appUrl?: string,
): { subject: string; text: string; html: string } {
  const origin = resolveSafePublicOrigin(appUrl);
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
  const safeOriginHtml = escapeHtml(origin);

  const subject = sanitizeHeaderText(
    `Welcome to GrowX, ${safeNameText}! Your Personalised Profile Is Active`,
    160,
  );

  const studentSummaryText =
    cleanedStudents.length > 0
      ? `Students Registered (${studentCount}): ${cleanedStudents.join(', ')}`
      : `Students Registered: ${studentCount}`;

  const text = [
    `Namaste ${safeNameText},`,
    '',
    'Welcome to GrowX by Wavorz Services! Aapki Detailed Family & Student Profile successfully complete aur save ho gayi hai.',
    ...(safeMemberIdText ? [`Member ID: ${safeMemberIdText}`] : []),
    studentSummaryText,
    '',
    'Ab aapko aur aapki family ke students ko aapki profile, education aur interests ke according personalised scholarships, internships, skill courses aur growth opportunities ke alerts milenge.',
    '',
    'Important Tip: Agar yeh email aapke Spam ya Promotions folder mein aaya ho, toh kripya isse "Not Spam" mark kar dein ya support@wavorzservices.com ko apni contacts list mein save kar lein — taaki future mein GrowX ki saari important notifications seedha aapke Primary Inbox mein aayein.',
    '',
    `Visit GrowX: ${origin}`,
    'Need help? Email us at support@wavorzservices.com',
    '',
    'Warm regards,',
    'Team GrowX by Wavorz Services',
  ].join('\n');

  const studentListHtml =
    cleanedStudents.length > 0
      ? `<div style="margin-top:6px;"><strong>Students Added (${studentCount}):</strong> ${cleanedStudents.map((s) => escapeHtml(s)).join(', ')}</div>`
      : `<div style="margin-top:6px;"><strong>Students Added:</strong> ${studentCount}</div>`;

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
                <div style="font-size:26px;font-weight:800;letter-spacing:-0.02em;">GrowX</div>
                <div style="font-size:12px;opacity:0.92;margin-top:4px;">by Wavorz Services &bull; Learn &bull; Apply &bull; Earn &bull; Grow</div>
              </td>
            </tr>
            <tr>
              <td style="padding:28px 24px;">
                <h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;color:#2D1B69;">Welcome to GrowX, ${safeNameHtml}!</h1>
                <p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#3B2F5C;">
                  Aapki <strong>GrowX Membership</strong> aur <strong>Detailed Family &amp; Student Profile</strong> dono successfully active ho gayi hain.
                </p>
                <div style="background-color:#F5F3FF;border:1px solid #DDD6FE;border-radius:14px;padding:16px 18px;margin:0 0 20px;font-size:14px;line-height:1.6;color:#2D1B69;">
                  ${safeMemberIdHtml ? `<div><strong>Member ID:</strong> <span style="font-family:monospace;">${safeMemberIdHtml}</span></div>` : ''}
                  ${studentListHtml}
                </div>
                <p style="margin:0 0 18px;font-size:14.5px;line-height:1.65;color:#3B2F5C;">
                  Ab aapko aapki profile aur interests ke according <strong>personalised scholarships, skill courses, internships, aur growth opportunities</strong> ki timely notifications milengi.
                </p>
                <div style="background-color:#FAF5FF;border-left:4px solid #6D28D9;border-radius:10px;padding:14px 16px;margin:0 0 22px;font-size:13.5px;line-height:1.6;color:#2D1B69;">
                  <strong>Quick Tip for Future Alerts:</strong> Agar yeh email aapko Spam ya Promotions mein mila ho, toh kripya isse <strong>&ldquo;Not Spam&rdquo;</strong> mark karein taaki GrowX ki saari future updates seedha aapke Primary Inbox mein aayein.
                </div>
                <table role="presentation" cellspacing="0" cellpadding="0" style="margin:22px auto 12px;">
                  <tr>
                    <td align="center" style="border-radius:999px;background-color:#6D28D9;">
                      <a href="${safeOriginHtml}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:13px 28px;font-size:14.5px;font-weight:700;color:#FFFFFF;text-decoration:none;border-radius:999px;">
                        Explore GrowX &rarr;
                      </a>
                    </td>
                  </tr>
                </table>
                <p style="margin:18px 0 0;font-size:12.5px;line-height:1.6;color:#5B4E80;text-align:center;">
                  Need help? Write to us at <a href="mailto:support@wavorzservices.com" style="color:#6D28D9;font-weight:600;text-decoration:none;">support@wavorzservices.com</a>
                </p>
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
  const sendMailImpl = deps.sendMailFn ?? defaultSendMail;

  // Email MUST remain disabled unless explicitly enabled for a future phase
  const emailPromise = (async (): Promise<ChannelDeliveryStatus> => {
    if (config.emailEnabled !== true) {
      return 'disabled';
    }

    const smtpHost = config.smtpHost?.trim();
    const smtpUser = config.smtpUser?.trim();
    const smtpPass = config.smtpPass?.trim();
    const recipientEmail = sanitizeHeaderText(member.email || '', 160);

    if (!smtpHost || !smtpUser || !smtpPass || !recipientEmail) {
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

    try {
      const { subject, text, html } = buildWelcomeEmailContent(
        member,
        profileUrl,
      );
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
      console.warn('[Welcome Email] Failed to send welcome email', {
        registration_id: member.registration_id,
        reason: err instanceof Error ? err.message : 'unknown_error',
      });
      return 'failed';
    }
  })();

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
    const { subject, text, html } = buildProfileCompletionWelcomeEmailContent(
      details,
      config.appUrl,
    );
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

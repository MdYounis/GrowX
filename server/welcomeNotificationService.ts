import nodemailer from 'nodemailer';

export interface WelcomeMemberDetails {
  registration_id: string;
  full_name: string;
  email: string;
  whatsapp_number: string;
  whatsapp_e164?: string;
  payment_id?: string | null;
}

export interface WelcomeNotificationConfig {
  appUrl?: string;
  smtpHost?: string;
  smtpPort?: string | number;
  smtpUser?: string;
  smtpPass?: string;
  emailFrom?: string;
  whatsappApiToken?: string;
  whatsappPhoneNumberId?: string;
  whatsappTemplateName?: string;
  whatsappTemplateLang?: string;
}

export type ChannelDeliveryStatus = 'sent' | 'not_configured' | 'failed';

export interface WelcomeNotificationResult {
  profile_url: string;
  email: ChannelDeliveryStatus;
  whatsapp: ChannelDeliveryStatus;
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

  const query = params.toString();
  return query ? `${origin}/family-profile?${query}` : `${origin}/family-profile`;
}

export function buildWelcomeEmailContent(
  member: WelcomeMemberDetails,
  profileUrl: string,
): { subject: string; text: string; html: string } {
  const safeNameText = sanitizeHeaderText(member.full_name || 'Member', 100);
  const safeNameHtml = escapeHtml(safeNameText);
  const safeRegRef = escapeHtml(
    sanitizeHeaderText(member.payment_id || member.registration_id || 'Active', 80),
  );
  const safeUrlHtml = escapeHtml(profileUrl);

  const subject = sanitizeHeaderText(
    `Welcome to GrowX, ${safeNameText}! Complete Your Student Profile`,
    160,
  );

  const text = [
    `Namaste ${safeNameText},`,
    '',
    'Welcome to GrowX by Wavorz Services! Aapki GrowX Membership (₹99/month) successfully activate ho gayi hai.',
    `Payment / Reference ID: ${member.payment_id || member.registration_id}`,
    '',
    'Aakhri zaroori step: Apna Family & Student Profile Form complete karein taaki hum aapko aapki education, location aur interests ke hisaab se scholarships, internships, free courses aur giveaways ke personalised updates bhej sakein.',
    '',
    `Complete Your Profile Now: ${profileUrl}`,
    '',
    '(Agar payment ke baad aapka browser ya internet band ho gaya tha, toh aap is link par click karke kabhi bhi apna profile complete kar sakte hain.)',
    '',
    'Kisi bhi madad ke liye humein email karein: support@wavorzservices.com',
    '',
    'Team GrowX by Wavorz Services',
    'Learn • Apply • Earn • Grow',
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
                  Aapki <strong>GrowX Membership (₹99/month)</strong> successfully activate ho gayi hai. Humein khushi hai ki aap aur aapki family GrowX ke saath judi hain!
                </p>
                <div style="background-color:#F5F3FF;border:1px solid #DDD6FE;border-radius:12px;padding:14px 16px;margin:0 0 22px;font-size:14px;color:#2D1B69;">
                  <strong>Reference / Payment ID:</strong> <span style="font-family:monospace;">${safeRegRef}</span>
                </div>
                <p style="margin:0 0 18px;font-size:15px;line-height:1.6;color:#3B2F5C;">
                  <strong>Aakhri zaroori step:</strong> Neeche diye gaye button par click karke apna <strong>Family &amp; Student Profile Form</strong> complete karein, taaki hum aapko aapki class/course, city aur interests ke hisaab se verified scholarships, internships, free courses aur giveaways ke updates bhej sakein.
                </p>
                <table role="presentation" cellspacing="0" cellpadding="0" style="margin:24px auto;">
                  <tr>
                    <td align="center" style="border-radius:999px;background-color:#6D28D9;">
                      <a href="${safeUrlHtml}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:14px 28px;font-size:15px;font-weight:700;color:#FFFFFF;text-decoration:none;border-radius:999px;">
                        Complete Your Student Profile Now &rarr;
                      </a>
                    </td>
                  </tr>
                </table>
                <p style="margin:0 0 12px;font-size:13px;line-height:1.6;color:#5B4E7A;">
                  Agar payment ke baad aapka browser ya internet disconnect ho gaya tha, toh koi tension nahi—aap is link par click karke kabhi bhi apna profile bhar sakte hain:
                </p>
                <p style="margin:0 0 22px;font-size:12px;line-height:1.5;word-break:break-all;">
                  <a href="${safeUrlHtml}" style="color:#6D28D9;">${safeUrlHtml}</a>
                </p>
                <hr style="border:none;border-top:1px solid #EDE9FE;margin:20px 0;" />
                <p style="margin:0;font-size:13px;line-height:1.6;color:#5B4E7A;">
                  Kisi bhi help ke liye humein email karein: <a href="mailto:support@wavorzservices.com" style="color:#6D28D9;font-weight:600;">support@wavorzservices.com</a>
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
        `Namaste ${memberName}! 🎉`,
        'Welcome to *GrowX by Wavorz Services* — aapki ₹99/month membership successfully activate ho gayi hai.',
        '',
        'Personalised scholarships, internships, free courses aur giveaways paane ke liye apna *Student Profile Form* abhi complete karein:',
        profileUrl,
        '',
        'Help ke liye: support@wavorzservices.com',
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
 * Dispatches automated Welcome Email (SMTP) and Welcome WhatsApp (Meta Cloud API)
 * exclusively after verified payment confirmation. Never throws and never blocks checkout.
 */
export async function sendWelcomeNotifications(
  member: WelcomeMemberDetails,
  config: WelcomeNotificationConfig,
  deps: WelcomeNotificationDeps = {},
): Promise<WelcomeNotificationResult> {
  const profileUrl = buildWelcomeProfileUrl(config.appUrl, member);
  const fetchImpl = deps.fetchFn ?? fetch;
  const sendMailImpl = deps.sendMailFn ?? defaultSendMail;

  const emailPromise = (async (): Promise<ChannelDeliveryStatus> => {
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

  const whatsappPromise = (async (): Promise<ChannelDeliveryStatus> => {
    const apiToken = config.whatsappApiToken?.trim();
    const phoneNumberId = config.whatsappPhoneNumberId?.trim();
    const toDigits = normalizeWhatsAppDigits(
      member.whatsapp_e164,
      member.whatsapp_number,
    );

    if (!apiToken || !phoneNumberId || !/^\d{5,30}$/.test(phoneNumberId) || !toDigits) {
      return 'not_configured';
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
    email,
    whatsapp,
  };
}

export function getWelcomeNotificationConfigFromEnv(): WelcomeNotificationConfig {
  return {
    appUrl: process.env.APP_URL,
    smtpHost: process.env.EMAIL_SMTP_HOST,
    smtpPort: process.env.EMAIL_SMTP_PORT,
    smtpUser: process.env.EMAIL_SMTP_USER,
    smtpPass: process.env.EMAIL_SMTP_PASS,
    emailFrom: process.env.EMAIL_FROM,
    whatsappApiToken: process.env.WHATSAPP_API_TOKEN,
    whatsappPhoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID,
    whatsappTemplateName: process.env.WHATSAPP_WELCOME_TEMPLATE_NAME,
    whatsappTemplateLang: process.env.WHATSAPP_WELCOME_TEMPLATE_LANG,
  };
}

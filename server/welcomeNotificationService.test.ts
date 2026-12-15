import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildProfileCompletionWelcomeEmailContent,
  buildWelcomeEmailContent,
  buildWelcomeProfileUrl,
  normalizeWhatsAppDigits,
  renderWelcomeEmailInboxPreviewHtml,
  sendProfileCompletionWelcomeEmail,
  sendWelcomeNotifications,
  type WelcomeMemberDetails,
} from './welcomeNotificationService';
import { RegistrationService } from './popupFormAndRazorpayBackend';

const sampleMember: WelcomeMemberDetails = {
  registration_id: 'GX-ABCD1234',
  member_id: 'GRX-MEM-00001',
  full_name: 'Aarav <script>alert(1)</script> Sharma',
  email: 'aarav@example.com',
  whatsapp_number: '9858960633',
  whatsapp_e164: '+919858960633',
  payment_id: 'pay_GrowX9901',
  whatsapp_consent_granted: true,
};

test('buildWelcomeProfileUrl builds pre-filled profile link with member_id and rejects unsafe APP_URL protocols', () => {
  const safeUrl = buildWelcomeProfileUrl('https://wavorzservices.com/', sampleMember);
  assert.ok(safeUrl.startsWith('https://wavorzservices.com/family-profile?'));
  assert.ok(safeUrl.includes('whatsapp=9858960633'));
  assert.ok(safeUrl.includes('email=aarav%40example.com'));
  assert.ok(safeUrl.includes('payment_id=pay_GrowX9901'));
  assert.ok(safeUrl.includes('member_id=GRX-MEM-00001'));

  const fallbackUrl = buildWelcomeProfileUrl('javascript:alert(1)', sampleMember);
  assert.ok(fallbackUrl.startsWith('https://wavorzservices.com/family-profile?'));
});

test('buildWelcomeEmailContent escapes HTML tags and sanitizes headers (future-compatible email builder)', () => {
  const url = buildWelcomeProfileUrl('https://wavorzservices.com', sampleMember);
  const content = buildWelcomeEmailContent(
    {
      ...sampleMember,
      full_name: 'Aarav <b>Sharma</b>\r\nBcc: evil@attacker.com',
    },
    url,
  );

  assert.equal(content.subject.includes('\r'), false);
  assert.equal(content.subject.includes('\n'), false);
  assert.equal(content.html.includes('<b>Sharma</b>'), false);
  assert.ok(content.html.includes('&lt;b&gt;Sharma&lt;/b&gt;'));
  assert.ok(content.html.includes('GRX-MEM-00001'));
  assert.ok(content.text.includes('https://wavorzservices.com/family-profile?'));
});

test('normalizeWhatsAppDigits converts Indian 10-digit and E.164 numbers to Cloud API format', () => {
  assert.equal(normalizeWhatsAppDigits('+91 9858960633'), '919858960633');
  assert.equal(normalizeWhatsAppDigits('', '9858960633'), '919858960633');
  assert.equal(normalizeWhatsAppDigits('+44 7911123456'), '447911123456');
  assert.equal(normalizeWhatsAppDigits('123'), '');
});

test('Post-payment email ("Complete Your Student Profile Now") stays strictly DISABLED even when emailEnabled and SMTP vars are set', async () => {
  let mailCalled = false;
  const res = await sendWelcomeNotifications(
    sampleMember,
    {
      emailEnabled: true,
      smtpHost: 'smtp.hostinger.com',
      smtpUser: 'team@wavorzservices.com',
      smtpPass: 'secret',
    },
    {
      sendMailFn: async () => {
        mailCalled = true;
      },
    },
  );
  assert.equal(res.email, 'disabled');
  assert.equal(res.sms, 'disabled');
  assert.equal(res.whatsapp, 'not_configured');
  assert.equal(mailCalled, false);
});

test('WhatsApp enforces approved template, explicit consent, and blocks alternate contacts', async () => {
  // 1. Alternate contact MUST be blocked
  const altRes = await sendWelcomeNotifications(
    { ...sampleMember, is_alternate_contact: true },
    {
      whatsappApiToken: 'wa-meta-token',
      whatsappPhoneNumberId: '123456789012345',
      whatsappTemplateName: 'growx_welcome_confirmation',
    },
  );
  assert.equal(altRes.whatsapp, 'blocked_alternate_contact');

  // 2. Missing consent MUST be blocked
  const noConsentRes = await sendWelcomeNotifications(
    { ...sampleMember, whatsapp_consent_granted: false },
    {
      whatsappApiToken: 'wa-meta-token',
      whatsappPhoneNumberId: '123456789012345',
      whatsappTemplateName: 'growx_welcome_confirmation',
    },
  );
  assert.equal(noConsentRes.whatsapp, 'blocked_no_consent');

  // 3. Missing approved template name MUST be blocked by default
  const noTemplateRes = await sendWelcomeNotifications(sampleMember, {
    whatsappApiToken: 'wa-meta-token',
    whatsappPhoneNumberId: '123456789012345',
  });
  assert.equal(noTemplateRes.whatsapp, 'blocked_template_required');

  // 4. Approved template sends name, Member ID, and profile URL while Email & SMS stay disabled
  let capturedWaUrl = '';
  let capturedTemplateBody = '';
  const templateRes = await sendWelcomeNotifications(
    sampleMember,
    {
      appUrl: 'https://wavorzservices.com',
      whatsappApiToken: 'wa-meta-token',
      whatsappPhoneNumberId: '123456789012345',
      whatsappTemplateName: 'growx_welcome_confirmation',
      whatsappTemplateLang: 'en',
    },
    {
      fetchFn: async (url, init) => {
        capturedWaUrl = String(url);
        capturedTemplateBody = String(init?.body || '');
        return new Response(JSON.stringify({ messages: [{ id: 'wamid.2' }] }), {
          status: 200,
        });
      },
    },
  );

  assert.equal(templateRes.whatsapp, 'sent');
  assert.equal(templateRes.email, 'disabled');
  assert.equal(templateRes.sms, 'disabled');
  assert.equal(
    capturedWaUrl,
    'https://graph.facebook.com/v21.0/123456789012345/messages',
  );
  const tmplJson = JSON.parse(capturedTemplateBody);
  assert.equal(tmplJson.type, 'template');
  assert.equal(tmplJson.template.name, 'growx_welcome_confirmation');
  assert.equal(tmplJson.template.components[0].parameters.length, 3);
  assert.equal(tmplJson.template.components[0].parameters[1].text, 'GRX-MEM-00001');
});

test('RegistrationService deduplicates welcome dispatch across callback + webhook and supports post-restart verified activation', async () => {
  const service = new RegistrationService();
  const created = await service.processRegistration({
    full_name: 'Sana Khan',
    email: 'sana@example.com',
    country_code: '+91',
    whatsapp_number: '9858960633',
    students_in_family: '1',
    user_type: 'student',
  });
  const regId = created.record!.registration_id;

  // Payment failure never yields a welcome_member
  const failed = service.handleVerifiedRazorpayEvent({
    event: 'payment.failed',
    payload: { payment: { entity: { notes: { registration_id: regId } } } },
  });
  assert.equal(failed.welcome_member, undefined);

  // Verified activation yields welcome_member with Member ID and claims dispatch exactly once
  const activated = service.handleVerifiedRazorpayEvent({
    event: 'subscription.activated',
    payload: {
      subscription: { entity: { id: 'sub_123', notes: { registration_id: regId } } },
    },
  });
  assert.ok(activated.welcome_member);
  assert.ok(activated.welcome_member?.member_id?.startsWith('GRX-MEM-'));
  assert.equal(service.claimWelcomeDispatch(activated.welcome_member!), true);
  assert.equal(service.claimWelcomeDispatch(activated.welcome_member!), false);

  // Post-restart verified webhook (subscription.activated) returns welcome_member from Razorpay notes
  const freshService = new RegistrationService();
  const afterRestart = freshService.handleVerifiedRazorpayEvent({
    event: 'subscription.activated',
    payload: {
      subscription: {
        entity: {
          id: 'sub_restart_99',
          notes: {
            registration_id: 'GX-RESTART1',
            full_name: 'Muhammad Younis',
            email: 'younis@example.com',
            whatsapp_e164: '+919858960633',
          },
        },
      },
    },
  });
  assert.equal(afterRestart.handled, true);
  assert.equal(afterRestart.payment_status, 'active');
  assert.equal(afterRestart.welcome_member?.email, 'younis@example.com');
  assert.equal(afterRestart.welcome_member?.whatsapp_e164, '+919858960633');
  assert.equal(freshService.claimWelcomeDispatch(afterRestart.welcome_member!), true);
  assert.equal(freshService.claimWelcomeDispatch(afterRestart.welcome_member!), false);
});

test('buildProfileCompletionWelcomeEmailContent sanitizes headers, escapes HTML, uses official logo + full name + zero emojis, and includes Not-Spam inbox guidance', () => {
  const email = buildProfileCompletionWelcomeEmailContent(
    {
      full_name: 'Mohd <script>alert(1)</script> Younis\r\nBcc: bad@evil.com',
      email: 'younismd93@gmail.com',
      member_id: 'GRX-MEM-00001',
      family_id: 'GRX-FAM-00001',
      student_names: ['Ayaan <b>Khan</b>', 'Zara'],
      student_count: 2,
    },
    'https://wavorzservices.com',
  );

  assert.equal(email.subject.includes('\r'), false);
  assert.equal(email.subject.includes('\n'), false);
  assert.equal(email.html.includes('<script>'), false);
  assert.equal(email.html.includes('🎉'), false);
  assert.ok(email.html.includes('Hi Mohd &lt;script&gt;alert(1)&lt;/script&gt; Younis Bcc: bad@evil.com,'));
  assert.ok(email.html.includes('assets/email/growx-logo.png'));
  assert.ok(email.html.includes('growx-welcome-students.jpg'));
  assert.ok(email.html.includes('Weekly Updates'));
  assert.ok(email.html.includes('Important Alerts'));
  assert.ok(email.html.includes('Email Notifications'));
  assert.ok(email.html.includes('Ayaan &lt;b&gt;Khan&lt;/b&gt;'));
  assert.ok(email.html.includes('GRX-MEM-00001'));
  assert.ok(email.html.includes('Not Spam'));
  assert.ok(email.text.includes('Not Spam'));
  assert.ok(email.text.includes('ACCOUNT SUMMARY'));
  assert.ok(email.text.includes('WHAT YOU WILL RECEIVE'));

  // CID mode attaches all 6 inline assets cleanly for Gmail/Outlook compatibility
  const cidEmail = buildProfileCompletionWelcomeEmailContent(
    {
      full_name: 'Mohd Younis',
      email: 'younismd93@gmail.com',
      member_id: 'GRX-MEM-00001',
      student_count: 1,
    },
    'https://wavorzservices.com',
    { useCidAttachments: true },
  );
  assert.equal(cidEmail.attachments.length, 6);
  assert.ok(cidEmail.html.includes('cid:growx-official-logo'));
  assert.ok(cidEmail.html.includes('cid:growx-welcome-students'));
  assert.ok(cidEmail.html.includes('Hi Mohd Younis,'));

  // data_uri mode embeds all 6 images inline as base64 data URIs with zero external http/https img URLs
  const dataUriEmail = buildProfileCompletionWelcomeEmailContent(
    {
      full_name: 'Mohd Younis',
      email: 'younismd93@gmail.com',
      member_id: 'GRX-MEM-00001',
      student_count: 1,
    },
    'https://wavorzservices.com',
    { assetMode: 'data_uri' },
  );
  const imgSrcMatches = [...dataUriEmail.html.matchAll(/<img[^>]+src="([^"]+)"/g)].map(
    (m) => m[1],
  );
  assert.equal(imgSrcMatches.length, 6);
  for (const src of imgSrcMatches) {
    assert.ok(
      src.startsWith('data:image/png;base64,') || src.startsWith('data:image/jpeg;base64,'),
      `Expected inline data URI image, got: ${src.slice(0, 48)}`,
    );
  }

  // Inbox preview wraps both HTML email (with data URIs) and Plain Text toggle cleanly
  const previewHtml = renderWelcomeEmailInboxPreviewHtml({
    full_name: 'Mohd Younis',
    email: 'younismd93@gmail.com',
    member_id: 'GRX-MEM-00001',
    student_count: 1,
  });
  assert.ok(previewHtml.includes('team@wavorzservices.com'));
  assert.ok(previewHtml.includes('Branded Email'));
  assert.ok(previewHtml.includes('Plain Text'));
  assert.equal(previewHtml.includes('http://localhost'), false);
  assert.equal(previewHtml.includes('🎉'), false);
});

test('sendProfileCompletionWelcomeEmail respects enable flag, validates SMTP config, sends on enabled SMTP, and handles failures safely', async () => {
  const details = {
    full_name: 'Mohd Younis',
    email: 'younismd93@gmail.com',
    member_id: 'GRX-MEM-00001',
    family_id: 'GRX-FAM-00001',
    student_names: ['Ayaan'],
    student_count: 1,
  };

  // 1. Disabled by default
  const disabledStatus = await sendProfileCompletionWelcomeEmail(details, {
    emailEnabled: false,
    smtpHost: 'smtp.hostinger.com',
    smtpUser: 'team@wavorzservices.com',
    smtpPass: 'secret',
  });
  assert.equal(disabledStatus, 'disabled');

  // 2. Missing SMTP credentials or invalid recipient email -> not_configured
  const missingSmtp = await sendProfileCompletionWelcomeEmail(details, {
    emailEnabled: true,
    smtpHost: '',
    smtpUser: '',
    smtpPass: '',
  });
  assert.equal(missingSmtp, 'not_configured');

  const badEmail = await sendProfileCompletionWelcomeEmail(
    { ...details, email: 'not-an-email' },
    {
      emailEnabled: true,
      smtpHost: 'smtp.hostinger.com',
      smtpUser: 'team@wavorzservices.com',
      smtpPass: 'secret',
    },
  );
  assert.equal(badEmail, 'not_configured');

  // 3. Enabled & configured -> sends welcome email over TLS port 465 using Supabase CDN images (never localhost or *.run.app) and ZERO file attachments
  let sentTo = '';
  let sentSubject = '';
  let sentSecure = false;
  let sentHtml = '';
  let sentAttachmentsCount = -1;
  const sentStatus = await sendProfileCompletionWelcomeEmail(
    details,
    {
      appUrl: 'https://ais-dev-example.asia-southeast1.run.app',
      supabaseUrl: 'https://hhmjeywcrvpfkukfrwlh.supabase.co',
      emailEnabled: true,
      smtpHost: 'smtp.hostinger.com',
      smtpPort: 465,
      smtpUser: 'team@wavorzservices.com',
      smtpPass: 'app-pass',
      emailFrom: 'GrowX by Wavorz Services <team@wavorzservices.com>',
    },
    {
      sendMailFn: async (opts) => {
        sentTo = opts.to;
        sentSubject = opts.subject;
        sentSecure = opts.secure;
        sentHtml = opts.html;
        sentAttachmentsCount = opts.attachments?.length ?? 0;
      },
    },
  );
  assert.equal(sentStatus, 'sent');
  assert.equal(sentTo, 'younismd93@gmail.com');
  assert.equal(sentSecure, true);
  assert.equal(sentAttachmentsCount, 0);
  assert.ok(sentSubject.includes('Welcome to GrowX'));
  assert.ok(
    sentHtml.includes(
      'https://hhmjeywcrvpfkukfrwlh.supabase.co/storage/v1/object/public/email-assets/growx-logo.png',
    ),
  );
  assert.ok(
    sentHtml.includes(
      'https://hhmjeywcrvpfkukfrwlh.supabase.co/storage/v1/object/public/email-assets/growx-welcome-students.jpg',
    ),
  );
  assert.equal(sentHtml.includes('cid:'), false);
  assert.equal(sentHtml.includes('http://localhost'), false);
  assert.equal(sentHtml.includes('.run.app'), false);

  // 4. Transporter failure returns failed without throwing
  const failStatus = await sendProfileCompletionWelcomeEmail(
    details,
    {
      emailEnabled: true,
      smtpHost: 'smtp.hostinger.com',
      smtpPort: 465,
      smtpUser: 'team@wavorzservices.com',
      smtpPass: 'bad-pass',
    },
    {
      sendMailFn: async () => {
        throw new Error('SMTP auth rejected');
      },
    },
  );
  assert.equal(failStatus, 'failed');
});


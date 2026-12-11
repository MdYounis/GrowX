import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWelcomeEmailContent,
  buildWelcomeProfileUrl,
  normalizeWhatsAppDigits,
  sendWelcomeNotifications,
  type WelcomeMemberDetails,
} from './welcomeNotificationService';
import { RegistrationService } from './popupFormAndRazorpayBackend';

const sampleMember: WelcomeMemberDetails = {
  registration_id: 'GX-ABCD1234',
  full_name: 'Aarav <script>alert(1)</script> Sharma',
  email: 'aarav@example.com',
  whatsapp_number: '9858960633',
  whatsapp_e164: '+919858960633',
  payment_id: 'pay_GrowX9901',
};

test('buildWelcomeProfileUrl builds pre-filled profile link and rejects unsafe APP_URL protocols', () => {
  const safeUrl = buildWelcomeProfileUrl('https://wavorzservices.com/', sampleMember);
  assert.ok(safeUrl.startsWith('https://wavorzservices.com/family-profile?'));
  assert.ok(safeUrl.includes('whatsapp=9858960633'));
  assert.ok(safeUrl.includes('email=aarav%40example.com'));
  assert.ok(safeUrl.includes('payment_id=pay_GrowX9901'));

  const fallbackUrl = buildWelcomeProfileUrl('javascript:alert(1)', sampleMember);
  assert.ok(fallbackUrl.startsWith('https://wavorzservices.com/family-profile?'));
});

test('buildWelcomeEmailContent escapes HTML tags and sanitizes headers', () => {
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
  assert.ok(content.html.includes('Complete Your Student Profile Now'));
  assert.ok(content.text.includes('https://wavorzservices.com/family-profile?'));
});

test('normalizeWhatsAppDigits converts Indian 10-digit and E.164 numbers to Cloud API format', () => {
  assert.equal(normalizeWhatsAppDigits('+91 9858960633'), '919858960633');
  assert.equal(normalizeWhatsAppDigits('', '9858960633'), '919858960633');
  assert.equal(normalizeWhatsAppDigits('+44 7911123456'), '447911123456');
  assert.equal(normalizeWhatsAppDigits('123'), '');
});

test('sendWelcomeNotifications returns not_configured cleanly when SMTP and WhatsApp are unset', async () => {
  const res = await sendWelcomeNotifications(sampleMember, {});
  assert.equal(res.email, 'not_configured');
  assert.equal(res.whatsapp, 'not_configured');
  assert.ok(res.profile_url.startsWith('https://wavorzservices.com/family-profile?'));
});

test('sendWelcomeNotifications sends Welcome Email and Meta WhatsApp message (text and template modes)', async () => {
  const capturedMails: Array<Record<string, unknown>> = [];
  let capturedWaUrl = '';
  let capturedWaBody = '';

  const result = await sendWelcomeNotifications(
    sampleMember,
    {
      appUrl: 'https://wavorzservices.com',
      smtpHost: 'smtp.hostinger.com',
      smtpPort: 465,
      smtpUser: 'support@wavorzservices.com',
      smtpPass: 'smtp-secret-pass',
      whatsappApiToken: 'wa-meta-token',
      whatsappPhoneNumberId: '123456789012345',
    },
    {
      sendMailFn: async (opts) => {
        capturedMails.push(opts);
      },
      fetchFn: async (url, init) => {
        capturedWaUrl = String(url);
        capturedWaBody = String(init?.body || '');
        return new Response(JSON.stringify({ messages: [{ id: 'wamid.1' }] }), {
          status: 200,
        });
      },
    },
  );

  assert.equal(result.email, 'sent');
  assert.equal(result.whatsapp, 'sent');
  assert.equal(capturedMails.length, 1);
  assert.equal(capturedMails[0].host, 'smtp.hostinger.com');
  assert.equal(capturedMails[0].port, 465);
  assert.equal(capturedMails[0].secure, true);
  assert.equal(capturedMails[0].to, 'aarav@example.com');
  assert.equal(
    capturedWaUrl,
    'https://graph.facebook.com/v21.0/123456789012345/messages',
  );
  const waJson = JSON.parse(capturedWaBody);
  assert.equal(waJson.to, '919858960633');
  assert.equal(waJson.type, 'text');
  assert.ok(String(waJson.text.body).includes('https://wavorzservices.com/family-profile?'));

  // Template mode when WHATSAPP_WELCOME_TEMPLATE_NAME is configured
  let capturedTemplateBody = '';
  const templateRes = await sendWelcomeNotifications(
    sampleMember,
    {
      appUrl: 'https://wavorzservices.com',
      whatsappApiToken: 'wa-meta-token',
      whatsappPhoneNumberId: '123456789012345',
      whatsappTemplateName: 'growx_welcome_member',
      whatsappTemplateLang: 'en',
    },
    {
      fetchFn: async (_url, init) => {
        capturedTemplateBody = String(init?.body || '');
        return new Response(JSON.stringify({ messages: [{ id: 'wamid.2' }] }), {
          status: 200,
        });
      },
    },
  );

  assert.equal(templateRes.whatsapp, 'sent');
  const tmplJson = JSON.parse(capturedTemplateBody);
  assert.equal(tmplJson.type, 'template');
  assert.equal(tmplJson.template.name, 'growx_welcome_member');
  assert.equal(tmplJson.template.components[0].parameters.length, 2);
});

test('RegistrationService deduplicates welcome dispatch across callback + webhook and supports post-restart webhook fallback', async () => {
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

  // Verified activation yields welcome_member and claims dispatch exactly once
  const activated = service.handleVerifiedRazorpayEvent({
    event: 'subscription.activated',
    payload: {
      subscription: { entity: { id: 'sub_123', notes: { registration_id: regId } } },
    },
  });
  assert.ok(activated.welcome_member);
  assert.equal(service.claimWelcomeDispatch(activated.welcome_member!), true);
  assert.equal(service.claimWelcomeDispatch(activated.welcome_member!), false);

  // Post-restart webhook (record not in memory) still returns welcome_member from verified Razorpay notes
  const freshService = new RegistrationService();
  const afterRestart = freshService.handleVerifiedRazorpayEvent({
    event: 'subscription.authenticated',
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

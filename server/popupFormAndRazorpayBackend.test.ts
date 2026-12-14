import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  isAllowedOutboundWebhookUrl,
  RegistrationService,
  verifyRazorpaySubscriptionCallbackSignature,
  verifyRazorpayWebhookSignature,
  verifySignedProfileToken,
} from './popupFormAndRazorpayBackend';

test('isAllowedOutboundWebhookUrl allows public HTTPS endpoints and blocks private/HTTP URLs', () => {
  assert.equal(isAllowedOutboundWebhookUrl('https://hook.eu2.make.com/abc123xyz'), true);
  assert.equal(isAllowedOutboundWebhookUrl('http://hook.eu2.make.com/abc123xyz'), false);
  assert.equal(isAllowedOutboundWebhookUrl('https://127.0.0.1/hook'), false);
  assert.equal(isAllowedOutboundWebhookUrl('https://localhost:8080/hook'), false);
  assert.equal(isAllowedOutboundWebhookUrl('https://169.254.169.254/latest/meta-data'), false);
  assert.equal(isAllowedOutboundWebhookUrl('https://192.168.1.10/hook'), false);
});

test('RegistrationService creates pending_payment record, prevents duplicates, and forwards to Make.com', async () => {
  const service = new RegistrationService();
  let makeCallCount = 0;
  let capturedBody = '';

  const mockFetch: typeof fetch = async (_url, init) => {
    makeCallCount += 1;
    capturedBody = String(init?.body || '');
    return new Response('Accepted', { status: 200 });
  };

  const payload = {
    full_name: 'Aakash Sharma',
    email: 'aakash@example.com',
    country_code: '+91',
    whatsapp_number: '9876543210',
    students_in_family: '2',
    user_type: 'student',
    marketing_consent: false,
    idempotency_key: 'idem-001',
  };

  const first = await service.processRegistration(payload, {
    makeWebhookUrl: 'https://hook.eu2.make.com/growx-test',
    fetchFn: mockFetch,
  });

  assert.equal(first.ok, true);
  assert.equal(first.statusCode, 201);
  assert.equal(first.duplicate, false);
  assert.equal(first.record?.payment_status, 'pending_payment');
  assert.equal(first.record?.membership_active, false);
  assert.equal(first.record?.make_webhook_status, 'sent');
  assert.equal(makeCallCount, 1);

  const parsedSent = JSON.parse(capturedBody);
  assert.equal(parsedSent.scenario, 'scenario_1_lead_sync');
  assert.equal(parsedSent.event_type, 'lead.created');
  assert.equal(parsedSent.data.sheet_name, 'Leads');
  assert.equal(parsedSent.data.payment_status, 'pending_payment');
  assert.equal(parsedSent.data.marketing_consent, false);

  // Duplicate submission returns existing record without calling Make.com again
  const duplicate = await service.processRegistration(payload, {
    makeWebhookUrl: 'https://hook.eu2.make.com/growx-test',
    fetchFn: mockFetch,
  });

  assert.equal(duplicate.ok, true);
  assert.equal(duplicate.duplicate, true);
  assert.equal(duplicate.record?.registration_id, first.record?.registration_id);
  assert.equal(makeCallCount, 1);
});

test('Razorpay webhook verification activates membership ONLY on valid verified payment confirmation', async () => {
  const service = new RegistrationService();
  const created = await service.processRegistration({
    full_name: 'Faizan Mir',
    email: 'faizan@example.com',
    country_code: '+91',
    whatsapp_number: '9988776655',
    students_in_family: '3',
    user_type: 'student',
  });

  const regId = created.record!.registration_id;
  assert.equal(service.getRecord(regId)?.membership_active, false);

  // Payment failure never activates membership
  service.handleVerifiedRazorpayEvent({
    event: 'payment.failed',
    payload: { payment: { entity: { notes: { registration_id: regId } } } },
  });
  assert.equal(service.getRecord(regId)?.membership_active, false);
  assert.equal(service.getRecord(regId)?.payment_status, 'payment_failed');

  // Verify HMAC-SHA256 signature validation
  const secret = 'test_razorpay_webhook_secret';
  const rawBody = JSON.stringify({
    event: 'subscription.activated',
    payload: { subscription: { entity: { notes: { registration_id: regId } } } },
  });
  const validSig = crypto
    .createHmac('sha256', secret)
    .update(rawBody)
    .digest('hex');

  assert.equal(verifyRazorpayWebhookSignature(rawBody, validSig, secret), true);
  assert.equal(verifyRazorpayWebhookSignature(rawBody, '0'.repeat(64), secret), false);
  assert.equal(verifyRazorpayWebhookSignature(rawBody, undefined, secret), false);

  // Verified activation activates membership
  service.handleVerifiedRazorpayEvent(JSON.parse(rawBody));
  assert.equal(service.getRecord(regId)?.membership_active, true);
  assert.equal(service.getRecord(regId)?.payment_status, 'active');
});

test('Thank You access is strictly denied for missing, forged, expired, pending, or failed payments and granted only after verified payment', async () => {
  const service = new RegistrationService();
  const tokenSecret = 'test_thank_you_signing_secret';
  const keySecret = 'test_razorpay_key_secret';

  const created = await service.processRegistration({
    full_name: 'Sana Khan',
    email: 'sana.thankyou@example.com',
    country_code: '+91',
    whatsapp_number: '9876543211',
    students_in_family: '1',
    user_type: 'student',
  });
  const regId = created.record!.registration_id;

  // Missing or forged tokens are always denied
  assert.equal(service.verifyThankYouAccess(undefined, { thankYouTokenSecret: tokenSecret }).verified, false);
  assert.equal(service.verifyThankYouAccess('forged.token', { thankYouTokenSecret: tokenSecret }).verified, false);

  // Invalid Razorpay callback signature is rejected and never activates membership
  const badCallback = service.verifyRazorpayPaymentCallback(
    {
      registration_id: regId,
      razorpay_payment_id: 'pay_123',
      razorpay_subscription_id: 'sub_123',
      razorpay_signature: 'a'.repeat(64),
    },
    { razorpayKeySecret: keySecret, thankYouTokenSecret: tokenSecret },
  );
  assert.equal(badCallback.ok, false);
  assert.equal(badCallback.statusCode, 401);
  assert.equal(service.getRecord(regId)?.membership_active, false);

  // Valid Razorpay HMAC callback signature activates membership and issues signed /thank-you redirect token
  const validCallbackSig = crypto
    .createHmac('sha256', keySecret)
    .update('pay_987|sub_987')
    .digest('hex');

  const goodCallback = service.verifyRazorpayPaymentCallback(
    {
      registration_id: regId,
      razorpay_payment_id: 'pay_987',
      razorpay_subscription_id: 'sub_987',
      razorpay_signature: validCallbackSig,
    },
    { razorpayKeySecret: keySecret, thankYouTokenSecret: tokenSecret },
  );
  assert.equal(goodCallback.ok, true);
  assert.ok(goodCallback.thank_you_token);
  assert.ok(goodCallback.redirect_url?.startsWith('/thank-you?token='));

  const verified = service.verifyThankYouAccess(goodCallback.thank_you_token, {
    thankYouTokenSecret: tokenSecret,
  });
  assert.equal(verified.verified, true);
  assert.equal(verified.registration_id, regId);
  assert.equal(verified.member_name, 'Sana Khan');
  assert.ok(verified.profile_form_url?.startsWith('/family-profile?'));
  assert.ok(verified.profile_form_url?.includes('name=Sana+Khan'));
  assert.ok(verified.profile_form_url?.includes('whatsapp=9876543211'));
  assert.ok(verified.profile_form_url?.includes('email=sana.thankyou%40example.com'));
  assert.ok(verified.profile_form_url?.includes('payment_id=pay_987'));

  // Expired token is denied
  const expired = service.verifyThankYouAccess(
    goodCallback.thank_you_token,
    { thankYouTokenSecret: tokenSecret },
    Date.now() + 25 * 60 * 60 * 1000,
  );
  assert.equal(expired.verified, false);
  assert.equal(expired.reason, 'expired_token');

  // If payment later fails/halts, Thank You access is revoked immediately
  service.handleVerifiedRazorpayEvent({
    event: 'payment.failed',
    payload: { payment: { entity: { notes: { registration_id: regId } } } },
  });
  const afterFailure = service.verifyThankYouAccess(goodCallback.thank_you_token, {
    thankYouTokenSecret: tokenSecret,
  });
  assert.equal(afterFailure.verified, false);
  assert.equal(afterFailure.reason, 'payment_failed');
});

test('Razorpay Order flow works with Key ID + Secret only (no Plan ID required) and enforces order signature + binding', async () => {
  const service = new RegistrationService();
  const keySecret = 'test_order_key_secret';
  const tokenSecret = 'test_order_token_secret';
  let capturedOrderPayload = '';

  const mockFetch: typeof fetch = async (url, init) => {
    assert.equal(String(url), 'https://api.razorpay.com/v1/orders');
    capturedOrderPayload = String(init?.body || '');
    return new Response(JSON.stringify({ id: 'order_GrowX99' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  const created = await service.processRegistration(
    {
      full_name: 'Rohan Verma',
      email: 'rohan@example.com',
      country_code: '+91',
      whatsapp_number: '9876501234',
      students_in_family: '1',
      user_type: 'student',
    },
    {
      razorpayKeyId: 'rzp_test_public_id',
      razorpayKeySecret: keySecret,
      fetchFn: mockFetch,
    },
  );

  assert.equal(created.ok, true);
  assert.equal(created.record?.razorpay_configured, true);
  assert.equal(created.record?.razorpay_checkout?.key_id, 'rzp_test_public_id');
  assert.equal(created.record?.razorpay_checkout?.order_id, 'order_GrowX99');
  assert.equal(created.record?.razorpay_checkout?.amount, 9900);
  assert.equal(created.record?.razorpay_checkout?.currency, 'INR');

  const parsedOrder = JSON.parse(capturedOrderPayload);
  assert.equal(parsedOrder.amount, 9900);
  assert.equal(parsedOrder.currency, 'INR');

  const regId = created.record!.registration_id;

  // Tampered order signature rejected
  const badOrder = service.verifyRazorpayPaymentCallback(
    {
      registration_id: regId,
      razorpay_order_id: 'order_GrowX99',
      razorpay_payment_id: 'pay_order_1',
      razorpay_signature: 'f'.repeat(64),
    },
    { razorpayKeySecret: keySecret, thankYouTokenSecret: tokenSecret },
  );
  assert.equal(badOrder.ok, false);
  assert.equal(badOrder.statusCode, 401);

  // Valid order signature with mismatched registration_id rejected (403)
  const validOrderSig = crypto
    .createHmac('sha256', keySecret)
    .update('order_GrowX99|pay_order_1')
    .digest('hex');

  const crossRegAttempt = service.verifyRazorpayPaymentCallback(
    {
      registration_id: 'GX-OTHER999',
      razorpay_order_id: 'order_GrowX99',
      razorpay_payment_id: 'pay_order_1',
      razorpay_signature: validOrderSig,
    },
    { razorpayKeySecret: keySecret, thankYouTokenSecret: tokenSecret },
  );
  assert.equal(crossRegAttempt.ok, false);
  assert.equal(crossRegAttempt.statusCode, 403);

  // Valid order signature with matching registration activates membership and authorizes /thank-you
  const verifiedOrder = service.verifyRazorpayPaymentCallback(
    {
      registration_id: regId,
      razorpay_order_id: 'order_GrowX99',
      razorpay_payment_id: 'pay_order_1',
      razorpay_signature: validOrderSig,
    },
    { razorpayKeySecret: keySecret, thankYouTokenSecret: tokenSecret },
  );
  assert.equal(verifiedOrder.ok, true);
  assert.ok(verifiedOrder.redirect_url?.startsWith('/thank-you?token='));
  assert.equal(service.getRecord(regId)?.membership_active, true);
  assert.equal(
    service.verifyThankYouAccess(verifiedOrder.thank_you_token, {
      thankYouTokenSecret: tokenSecret,
    }).verified,
    true,
  );
});

test('RegistrationService forwards Signup Popup leads to separate Popup Google Sheet Web App', async () => {
  const service = new RegistrationService();
  let capturedUrl = '';
  let capturedBody = '';

  const mockFetch: typeof fetch = async (url, init) => {
    capturedUrl = String(url);
    capturedBody = String(init?.body || '');
    return new Response(JSON.stringify({ success: true }), { status: 200 });
  };

  const result = await service.processRegistration(
    {
      full_name: 'Neha Verma',
      email: 'neha@example.com',
      country_code: '+91',
      whatsapp_number: '9876512345',
      students_in_family: '2',
      user_type: 'parent',
      marketing_consent: true,
    },
    {
      popupGoogleSheetsUrl: 'https://script.google.com/macros/s/AKfycb_test_popup/exec',
      fetchFn: mockFetch,
    },
  );

  assert.equal(result.ok, true);
  assert.equal(result.record?.popup_sheet_status, 'sent');
  assert.equal(capturedUrl, 'https://script.google.com/macros/s/AKfycb_test_popup/exec');
  const parsed = JSON.parse(capturedBody);
  assert.equal(parsed.sheet_name, 'Popup Leads');
  assert.equal(parsed.whatsapp_number, '9876512345');
  assert.equal(parsed.user_type, 'parent');
});

test('Razorpay Subscription signature verifies payment_id|subscription_id with trimmed RAZORPAY_KEY_SECRET and resolves server subscription_id fallback', async () => {
  const service = new RegistrationService();
  const keySecret = 'rzp_live_key_secret_999';
  const webhookSecret = 'rzp_webhook_secret_different';
  const tokenSecret = 'test_sub_token_secret';

  const mockFetch: typeof fetch = async (url) => {
    assert.equal(String(url), 'https://api.razorpay.com/v1/subscriptions');
    return new Response(
      JSON.stringify({ id: 'sub_GrowXMonthly01', short_url: 'https://rzp.io/i/sub01' }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  const created = await service.processRegistration(
    {
      full_name: 'Muhammad Younis',
      email: 'younis@example.com',
      country_code: '+91',
      whatsapp_number: '9858960633',
      students_in_family: '2',
      user_type: 'student',
    },
    {
      razorpayKeyId: 'rzp_live_public_id',
      razorpayKeySecret: `  ${keySecret}\n`,
      razorpayPlanId: 'plan_GrowX99',
      fetchFn: mockFetch,
    },
  );

  assert.equal(created.ok, true);
  assert.equal(created.record?.razorpay_checkout?.subscription_id, 'sub_GrowXMonthly01');
  const regId = created.record!.registration_id;

  // Exact Razorpay Subscriptions formula: payment_id + '|' + subscription_id signed with RAZORPAY_KEY_SECRET
  const validSubSig = crypto
    .createHmac('sha256', keySecret)
    .update('pay_SubTest123|sub_GrowXMonthly01')
    .digest('hex');

  // Swapped order (subscription_id|payment_id) MUST fail
  const swappedSig = crypto
    .createHmac('sha256', keySecret)
    .update('sub_GrowXMonthly01|pay_SubTest123')
    .digest('hex');

  // Signed with RAZORPAY_WEBHOOK_SECRET instead of RAZORPAY_KEY_SECRET MUST fail
  const wrongSecretSig = crypto
    .createHmac('sha256', webhookSecret)
    .update('pay_SubTest123|sub_GrowXMonthly01')
    .digest('hex');

  assert.equal(
    verifyRazorpaySubscriptionCallbackSignature(
      '  pay_SubTest123  ',
      ' sub_GrowXMonthly01\n',
      ` ${validSubSig.toUpperCase()} `,
      `  ${keySecret} \n`,
    ),
    true,
  );
  assert.equal(
    verifyRazorpaySubscriptionCallbackSignature(
      'pay_SubTest123',
      'sub_GrowXMonthly01',
      swappedSig,
      keySecret,
    ),
    false,
  );
  assert.equal(
    verifyRazorpaySubscriptionCallbackSignature(
      'pay_SubTest123',
      'sub_GrowXMonthly01',
      wrongSecretSig,
      keySecret,
    ),
    false,
  );

  // Even if client omits razorpay_subscription_id (or passes an extra razorpay_order_id),
  // server uses stored subscription_id and verifies payment_id|subscription_id with trimmed RAZORPAY_KEY_SECRET
  const verified = service.verifyRazorpayPaymentCallback(
    {
      registration_id: regId,
      razorpay_payment_id: '  pay_SubTest123  ',
      razorpay_order_id: 'order_ignored_for_sub',
      razorpay_signature: ` ${validSubSig} `,
    },
    {
      razorpayKeySecret: ` ${keySecret}\n`,
      thankYouTokenSecret: tokenSecret,
    },
  );

  assert.equal(verified.ok, true);
  assert.equal(verified.statusCode, 200);
  assert.ok(verified.redirect_url?.startsWith('/thank-you?token='));
  assert.equal(service.getRecord(regId)?.membership_active, true);
  assert.equal(service.getRecord(regId)?.razorpay_subscription_id, 'sub_GrowXMonthly01');

  // CRITICAL: Webhook subscription.authenticated (mandate only) MUST NOT activate membership!
  const second = await service.processRegistration({
    full_name: 'Aisha Bano',
    email: 'aisha@example.com',
    country_code: '+91',
    whatsapp_number: '9858960634',
    students_in_family: '1',
    user_type: 'student',
  });
  const secondRegId = second.record!.registration_id;
  const authOutcome = service.handleVerifiedRazorpayEvent(
    {
      event: 'subscription.authenticated',
      created_at: 1_700_000_100,
      payload: { subscription: { entity: { id: 'sub_aisha', notes: { registration_id: secondRegId } } } },
    },
    tokenSecret,
    'evt_auth_001',
  );
  assert.equal(authOutcome.handled, true);
  assert.equal(service.getRecord(secondRegId)?.membership_active, false);
  assert.equal(service.getRecord(secondRegId)?.payment_status, 'authenticated');
  assert.equal(service.getRecord(secondRegId)?.thank_you_token, null);

  // Verified subscription.charged activates membership, generates Member ID + signed profile token
  const chargedOutcome = service.handleVerifiedRazorpayEvent(
    {
      event: 'subscription.charged',
      created_at: 1_700_000_200,
      payload: {
        subscription: { entity: { id: 'sub_aisha', customer_id: 'cust_aisha', notes: { registration_id: secondRegId } } },
        payment: { entity: { id: 'pay_aisha_1' } },
      },
    },
    tokenSecret,
    'evt_charged_001',
  );
  assert.equal(chargedOutcome.handled, true);
  assert.equal(service.getRecord(secondRegId)?.membership_active, true);
  assert.equal(service.getRecord(secondRegId)?.payment_status, 'active');
  assert.ok(chargedOutcome.member_id?.startsWith('GRX-MEM-'));
  assert.ok(chargedOutcome.profile_token);
  const tokenCheck = verifySignedProfileToken(chargedOutcome.profile_token!, tokenSecret);
  assert.equal(tokenCheck.valid, true);
  assert.equal(tokenCheck.memberId, chargedOutcome.member_id);

  // Duplicate webhook replay with same event ID is safely ignored
  const dupReplay = service.handleVerifiedRazorpayEvent(
    {
      event: 'subscription.charged',
      created_at: 1_700_000_200,
      payload: {
        subscription: { entity: { id: 'sub_aisha', notes: { registration_id: secondRegId } } },
        payment: { entity: { id: 'pay_aisha_1' } },
      },
    },
    tokenSecret,
    'evt_charged_001',
  );
  assert.equal(dupReplay.duplicate, true);
  assert.equal(dupReplay.handled, false);

  // Out-of-order older payment.failed CANNOT downgrade a newer active membership
  const staleFailed = service.handleVerifiedRazorpayEvent(
    {
      event: 'payment.failed',
      created_at: 1_700_000_150,
      payload: { payment: { entity: { id: 'pay_old_fail', notes: { registration_id: secondRegId } } } },
    },
    tokenSecret,
    'evt_old_fail_001',
  );
  assert.equal(staleFailed.ignored_out_of_order, true);
  assert.equal(service.getRecord(secondRegId)?.membership_active, true);
  assert.equal(service.getRecord(secondRegId)?.payment_status, 'active');

  // Lifecycle transitions: paused -> resumed -> cancelled
  service.handleVerifiedRazorpayEvent(
    {
      event: 'subscription.paused',
      created_at: 1_700_000_300,
      payload: { subscription: { entity: { id: 'sub_aisha', notes: { registration_id: secondRegId } } } },
    },
    tokenSecret,
    'evt_pause_001',
  );
  assert.equal(service.getRecord(secondRegId)?.payment_status, 'paused');
  assert.equal(service.getRecord(secondRegId)?.membership_active, false);

  service.handleVerifiedRazorpayEvent(
    {
      event: 'subscription.resumed',
      created_at: 1_700_000_400,
      payload: { subscription: { entity: { id: 'sub_aisha', notes: { registration_id: secondRegId } } } },
    },
    tokenSecret,
    'evt_resume_001',
  );
  assert.equal(service.getRecord(secondRegId)?.payment_status, 'active');
  assert.equal(service.getRecord(secondRegId)?.membership_active, true);

  service.handleVerifiedRazorpayEvent(
    {
      event: 'subscription.cancelled',
      created_at: 1_700_000_500,
      payload: { subscription: { entity: { id: 'sub_aisha', notes: { registration_id: secondRegId } } } },
    },
    tokenSecret,
    'evt_cancel_001',
  );
  assert.equal(service.getRecord(secondRegId)?.payment_status, 'cancelled');
  assert.equal(service.getRecord(secondRegId)?.membership_active, false);
});

test('RegistrationService persists verified payments across server restarts and supports stateless HMAC Thank You token verification', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const tmpFile = path.join(os.tmpdir(), `growx-state-test-${Date.now()}.json`);
  const tokenSecret = 'test_thankyou_secret_xyz';
  const keySecret = 'rzp_live_secret_xyz';

  try {
    const svc1 = new RegistrationService({ stateFilePath: tmpFile });
    const reg = await svc1.processRegistration(
      {
        full_name: 'Mohd Younis',
        email: 'younis.test@example.com',
        country_code: '+91',
        whatsapp_number: '9858960633',
        students_in_family: '2',
        user_type: 'student',
      },
      {
        razorpayKeyId: 'rzp_live_key',
        razorpayKeySecret: keySecret,
        razorpayPlanId: 'plan_test_1',
        fetchFn: (async () =>
          new Response(
            JSON.stringify({
              id: 'sub_PersistTest1',
              short_url: 'https://rzp.io/rzp/persist1',
              plan: { item: { amount: 100 } },
            }),
            { status: 200 },
          )) as typeof fetch,
      },
    );
    assert.equal(reg.ok, true);
    const regId = reg.record!.registration_id;

    // Simulate server restart BEFORE payment callback arrives!
    const svcAfterRestart = new RegistrationService({ stateFilePath: tmpFile });
    assert.ok(svcAfterRestart.getRecord(regId), 'Record should be hydrated from disk');

    const sig = crypto
      .createHmac('sha256', keySecret)
      .update(`pay_Persist001|sub_PersistTest1`)
      .digest('hex');
    const verified = svcAfterRestart.verifyRazorpayPaymentCallback(
      {
        registration_id: regId,
        razorpay_payment_id: 'pay_Persist001',
        razorpay_subscription_id: 'sub_PersistTest1',
        razorpay_signature: sig,
      },
      { razorpayKeySecret: keySecret, thankYouTokenSecret: tokenSecret },
    );
    assert.equal(verified.ok, true);
    assert.ok(verified.thank_you_token);

    // Simulate /thank-you hitting a completely separate stateless worker with empty RAM
    const statelessWorker = new RegistrationService();
    const tyCheck = statelessWorker.verifyThankYouAccess(verified.thank_you_token, {
      thankYouTokenSecret: tokenSecret,
    });
    assert.equal(tyCheck.verified, true);
    assert.equal(tyCheck.registration_id, regId);
    assert.ok(tyCheck.profile_form_url?.includes('name=Mohd+Younis'));
    assert.ok(tyCheck.profile_form_url?.includes('payment_id=pay_Persist001'));
  } finally {
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  }
});

test('verifyRazorpayPaymentCallbackAsync and checkAndSyncRegistrationStatus reconcile active Razorpay subscriptions even after server memory loss and reject unpaid ones', async () => {
  const tokenSecret = 'test_reconcile_secret';
  const freshService = new RegistrationService();

  // Case 1: Unpaid subscription ("created", paid_count: 0) MUST be rejected
  const unpaidRes = await freshService.checkAndSyncRegistrationStatus(
    {
      registrationId: 'GX-UNPAID01',
      subscriptionId: 'sub_UnpaidTest1',
      syncWithRazorpay: true,
    },
    {
      razorpayKeyId: 'rzp_live_key',
      razorpayKeySecret: 'rzp_live_secret',
      thankYouTokenSecret: tokenSecret,
      fetchFn: (async () =>
        new Response(
          JSON.stringify({
            id: 'sub_UnpaidTest1',
            status: 'created',
            paid_count: 0,
            notes: { registration_id: 'GX-UNPAID01', full_name: 'Unpaid User' },
          }),
          { status: 200 },
        )) as typeof fetch,
    },
  );
  assert.equal(unpaidRes.membership_active, false);
  assert.equal(unpaidRes.redirect_url, null);

  // Case 2: Paid active subscription ("active", paid_count: 1) reconciles even when RAM was wiped
  const paidRes = await freshService.checkAndSyncRegistrationStatus(
    {
      registrationId: 'GX-PAID0001',
      subscriptionId: 'sub_PaidActive1',
      syncWithRazorpay: true,
    },
    {
      razorpayKeyId: 'rzp_live_key',
      razorpayKeySecret: 'rzp_live_secret',
      thankYouTokenSecret: tokenSecret,
      fetchFn: (async () =>
        new Response(
          JSON.stringify({
            id: 'sub_PaidActive1',
            status: 'active',
            paid_count: 1,
            notes: {
              registration_id: 'GX-PAID0001',
              full_name: 'Verified Member',
              email: 'verified@example.com',
              whatsapp_e164: '+919858960633',
              students_in_family: '2',
              user_type: 'student',
            },
          }),
          { status: 200 },
        )) as typeof fetch,
    },
  );
  assert.equal(paidRes.membership_active, true);
  assert.equal(paidRes.payment_status, 'active');
  assert.ok(paidRes.thank_you_token);
  assert.ok(paidRes.redirect_url?.startsWith('/thank-you?token='));
});

test('verifyExistingPaidMember confirms paid Razorpay member by email + WhatsApp and strictly rejects unpaid or mismatched users', async () => {
  const tokenSecret = 'test_reverify_secret';
  const svc = new RegistrationService();

  const mockRazorpayFetch = (async (url: string | URL | Request) => {
    const u = String(url);
    if (u.includes('/v1/subscriptions?count=50')) {
      return new Response(
        JSON.stringify({
          items: [
            {
              id: 'sub_PaidReal123',
              status: 'active',
              paid_count: 1,
              customer_id: 'cust_Real123',
              notes: {
                registration_id: 'GX-REAL001',
                full_name: 'Mohd Younis',
                email: 'younismd93@gmail.com',
                whatsapp_e164: '+919858960633',
                students_in_family: '4',
                user_type: 'student',
              },
            },
            {
              id: 'sub_Unpaid999',
              status: 'created',
              paid_count: 0,
              notes: {
                registration_id: 'GX-UNPAID99',
                full_name: 'Unpaid Student',
                email: 'unpaid@example.com',
                whatsapp_e164: '+919999999999',
              },
            },
          ],
        }),
        { status: 200 },
      );
    }
    if (u.includes('/v1/invoices?subscription_id=sub_PaidReal123')) {
      return new Response(
        JSON.stringify({
          items: [{ status: 'paid', payment_id: 'pay_RealCaptured01' }],
        }),
        { status: 200 },
      );
    }
    if (u.includes('/v1/payments?count=50')) {
      return new Response(JSON.stringify({ items: [] }), { status: 200 });
    }
    return new Response(JSON.stringify({}), { status: 404 });
  }) as typeof fetch;

  // 1. Missing inputs -> 400
  const missingRes = await svc.verifyExistingPaidMember(
    { email: 'bad-email', whatsapp_number: '123' },
    { razorpayKeyId: 'rzp_live_k', razorpayKeySecret: 'rzp_live_s', thankYouTokenSecret: tokenSecret, fetchFn: mockRazorpayFetch },
  );
  assert.equal(missingRes.ok, false);
  assert.equal(missingRes.statusCode, 400);

  // 2. Unpaid user -> 404 (cannot bypass payment)
  const unpaidRes = await svc.verifyExistingPaidMember(
    { email: 'unpaid@example.com', whatsapp_number: '9999999999' },
    { razorpayKeyId: 'rzp_live_k', razorpayKeySecret: 'rzp_live_s', thankYouTokenSecret: tokenSecret, fetchFn: mockRazorpayFetch },
  );
  assert.equal(unpaidRes.ok, false);
  assert.equal(unpaidRes.statusCode, 404);
  assert.equal(unpaidRes.membership_active, false);
  assert.equal(unpaidRes.redirect_url, null);

  // 3. Mismatched email + paid user's phone -> 404 (prevents hijacking another member's payment)
  const mismatchRes = await svc.verifyExistingPaidMember(
    { email: 'attacker@example.com', whatsapp_number: '9858960633' },
    { razorpayKeyId: 'rzp_live_k', razorpayKeySecret: 'rzp_live_s', thankYouTokenSecret: tokenSecret, fetchFn: mockRazorpayFetch },
  );
  assert.equal(mismatchRes.ok, false);
  assert.equal(mismatchRes.statusCode, 404);
  assert.equal(mismatchRes.membership_active, false);

  // 4. Genuine paid user (matching Email + 10-digit WhatsApp) -> 200 + valid signed thank-you link
  const paidRes = await svc.verifyExistingPaidMember(
    { email: 'YOUNISMD93@gmail.com', whatsapp_number: '+91 98589 60633' },
    { razorpayKeyId: 'rzp_live_k', razorpayKeySecret: 'rzp_live_s', thankYouTokenSecret: tokenSecret, fetchFn: mockRazorpayFetch },
  );
  assert.equal(paidRes.ok, true);
  assert.equal(paidRes.statusCode, 200);
  assert.equal(paidRes.already_member, true);
  assert.equal(paidRes.membership_active, true);
  assert.equal(paidRes.registration_id, 'GX-REAL001');
  assert.ok(paidRes.thank_you_token);
  assert.ok(paidRes.redirect_url?.startsWith('/thank-you?token='));

  const tyCheck = svc.verifyThankYouAccess(paidRes.thank_you_token!, {
    thankYouTokenSecret: tokenSecret,
  });
  assert.equal(tyCheck.verified, true);
  assert.ok(tyCheck.profile_form_url?.includes('payment_id=pay_RealCaptured01'));
});

test('processRegistration detects an existing active GrowX member and returns already_member without creating a duplicate Razorpay subscription', async () => {
  const tokenSecret = 'test_dup_guard_secret';
  const svc = new RegistrationService();
  let createSubCalls = 0;

  const mockFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    if (u.endsWith('/v1/subscriptions') && init?.method === 'POST') {
      createSubCalls += 1;
      return new Response(
        JSON.stringify({ id: 'sub_ShouldNotBeCreated', short_url: 'https://rzp.io/i/dup' }),
        { status: 200 },
      );
    }
    if (u.includes('/v1/subscriptions?count=50')) {
      return new Response(
        JSON.stringify({
          items: [
            {
              id: 'sub_ExistingPaid1',
              status: 'active',
              paid_count: 1,
              notes: {
                registration_id: 'GX-EXIST01',
                full_name: 'Riya Sharma',
                email: 'riya.member@example.com',
                whatsapp_e164: '+919876543210',
                students_in_family: '2',
                user_type: 'student',
              },
            },
          ],
        }),
        { status: 200 },
      );
    }
    if (u.includes('/v1/invoices?subscription_id=sub_ExistingPaid1')) {
      return new Response(
        JSON.stringify({ items: [{ status: 'paid', payment_id: 'pay_Exist01' }] }),
        { status: 200 },
      );
    }
    return new Response(JSON.stringify({ items: [] }), { status: 200 });
  }) as typeof fetch;

  const res = await svc.processRegistration(
    {
      full_name: 'Riya Sharma',
      email: 'riya.member@example.com',
      country_code: '+91',
      whatsapp_number: '9876543210',
      students_in_family: '2',
      user_type: 'student',
    },
    {
      razorpayKeyId: 'rzp_live_k',
      razorpayKeySecret: 'rzp_live_s',
      razorpayPlanId: 'plan_123',
      thankYouTokenSecret: tokenSecret,
      checkExistingPaidOnRazorpay: true,
      fetchFn: mockFetch,
    },
  );

  assert.equal(res.ok, true);
  assert.equal(res.statusCode, 200);
  assert.equal(res.already_member, true);
  assert.equal(res.record?.membership_active, true);
  assert.equal(res.record?.razorpay_checkout, null);
  assert.ok(res.record?.redirect_url?.startsWith('/thank-you?token='));
  assert.equal(createSubCalls, 0, 'Must NOT create a duplicate Razorpay subscription for an existing paid member');
});

test('handleVerifiedRazorpayEvent tracks webhook audit log, upserts subscription, and updates lead status in Supabase even with empty RAM', async () => {
  const svc = new RegistrationService();
  const calls: Array<{ url: string; method: string; body: Record<string, unknown> }> = [];
  const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({
      url: String(input),
      method: init?.method || 'GET',
      body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {},
    });
    return new Response(JSON.stringify([{ id: 'row-1' }]), { status: 201 });
  }) as typeof fetch;

  const sbConfig = {
    url: 'https://hhmjeywcrvpfkukfrwlh.supabase.co',
    serviceRoleKey: 'sb_secret_mock_key_1234567890abcdef',
  };

  const outcome = svc.handleVerifiedRazorpayEvent(
    {
      event: 'subscription.charged',
      created_at: 1_700_100_000,
      payload: {
        subscription: {
          entity: {
            id: 'sub_PostRestart99',
            customer_id: 'cust_PostRestart99',
            plan_id: 'plan_U9cNvrphRIPIek',
            status: 'active',
            paid_count: 2,
            total_count: 120,
            current_start: 1_700_100_000,
            current_end: 1_702_692_000,
            notes: {
              registration_id: 'GX-RESTART99',
              full_name: 'Mohd Younis',
              email: 'younismd93@gmail.com',
              whatsapp_e164: '+919858960633',
            },
          },
        },
        payment: {
          entity: {
            id: 'pay_PostRestart99',
            customer_id: 'cust_PostRestart99',
            amount: 9900,
            currency: 'INR',
            method: 'upi',
            email: 'younismd93@gmail.com',
          },
        },
      },
    },
    'test_webhook_secret',
    'evt_post_restart_99',
    { config: sbConfig, fetchFn: mockFetch },
  );

  // Allow microtasks from fire-and-forget Supabase sync to settle
  await new Promise((r) => setTimeout(r, 20));

  assert.equal(outcome.handled, true);
  assert.equal(outcome.payment_status, 'active');

  const webhookCall = calls.find((c) => c.url.includes('/rest/v1/razorpay_webhook_events'));
  const subCall = calls.find((c) => c.url.includes('/rest/v1/subscriptions'));
  const leadCall = calls.find((c) => c.url.includes('/rest/v1/leads?'));

  assert.ok(webhookCall, 'Must log verified Razorpay webhook into razorpay_webhook_events');
  assert.equal(webhookCall.body.razorpay_event_id, 'evt_post_restart_99');
  assert.equal(webhookCall.body.event_type, 'subscription.charged');
  assert.equal(webhookCall.body.signature_verified, true);
  assert.equal(webhookCall.body.processing_status, 'processed');

  assert.ok(subCall, 'Must upsert live Razorpay subscription state into subscriptions table');
  assert.equal(subCall.body.razorpay_subscription_id, 'sub_PostRestart99');
  assert.equal(subCall.body.status, 'active');
  assert.equal(subCall.body.paid_count, 2);

  assert.ok(leadCall, 'Must update lead_status in leads table on conversion');
  assert.equal(leadCall.method, 'PATCH');
  assert.equal(leadCall.body.lead_status, 'converted');
});

test('verifyRazorpayPaymentCallbackAsync confirms UPI Autopay when subscription is authenticated and invoice is already paid', async () => {
  const tokenSecret = 'test_upi_invoice_secret';
  const svc = new RegistrationService();

  const mockFetch = (async (url: string | URL | Request) => {
    const u = String(url);
    if (u.includes('/v1/subscriptions/sub_UpiLag001')) {
      return new Response(
        JSON.stringify({
          id: 'sub_UpiLag001',
          status: 'authenticated',
          paid_count: 0,
          customer_id: 'cust_UpiLag001',
          notes: {
            registration_id: 'GX-UPILAG01',
            full_name: 'Sheikh Younis',
            email: 'younismd93@gmail.com',
            whatsapp_e164: '+919858960633',
          },
        }),
        { status: 200 },
      );
    }
    if (u.includes('/v1/invoices?subscription_id=sub_UpiLag001')) {
      return new Response(
        JSON.stringify({
          items: [{ status: 'paid', payment_id: 'pay_UpiPaid001' }],
        }),
        { status: 200 },
      );
    }
    return new Response(JSON.stringify({}), { status: 404 });
  }) as typeof fetch;

  const res = await svc.verifyRazorpayPaymentCallbackAsync(
    {
      registration_id: 'GX-UPILAG01',
      razorpay_subscription_id: 'sub_UpiLag001',
      razorpay_payment_id: 'pay_UpiPaid001',
      razorpay_signature: '',
    },
    {
      razorpayKeyId: 'rzp_live_k',
      razorpayKeySecret: 'rzp_live_s',
      thankYouTokenSecret: tokenSecret,
      fetchFn: mockFetch,
    },
  );

  assert.equal(res.ok, true);
  assert.equal(res.statusCode, 200);
  assert.ok(res.redirect_url?.startsWith('/thank-you?token='));

  const ty = svc.verifyThankYouAccess(res.thank_you_token!, {
    thankYouTokenSecret: tokenSecret,
  });
  assert.equal(ty.verified, true);
  assert.ok(ty.profile_form_url?.includes('payment_id=pay_UpiPaid001'));
});

test('checkAndSyncRegistrationStatus reconciles active subscription from Supabase across multi-worker processes', async () => {
  const tokenSecret = 'test_sb_reconcile_secret';
  const svc = new RegistrationService();
  const sbConfig = {
    url: 'https://demo-project.supabase.co',
    serviceRoleKey: 'sb_secret_mock_reconcile_key',
  };

  const mockFetch = (async (url: string | URL | Request) => {
    const u = String(url);
    if (u.includes('/rest/v1/subscriptions')) {
      return new Response(
        JSON.stringify([
          {
            razorpay_subscription_id: 'sub_WorkerBActive99',
            razorpay_customer_id: 'cust_WorkerB99',
            status: 'active',
            paid_count: 1,
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    return new Response(JSON.stringify([]), { status: 200 });
  }) as typeof fetch;

  const status = await svc.checkAndSyncRegistrationStatus(
    {
      registrationId: 'GX-WORKERB99',
      subscriptionId: 'sub_WorkerBActive99',
      fullName: 'Sheikh Younis',
      email: 'younismd93@gmail.com',
      whatsapp: '+919858960633',
      syncWithRazorpay: false,
    },
    {
      thankYouTokenSecret: tokenSecret,
      supabaseConfig: sbConfig,
      fetchFn: mockFetch,
    },
  );

  assert.equal(status.found, true);
  assert.equal(status.membership_active, true);
  assert.equal(status.payment_status, 'active');
  assert.ok(status.redirect_url?.startsWith('/thank-you?token='));

  const ty = svc.verifyThankYouAccess(status.thank_you_token!, {
    thankYouTokenSecret: tokenSecret,
  });
  assert.equal(ty.verified, true);
  assert.ok(ty.profile_form_url?.includes('name=Sheikh+Younis'));
  assert.ok(ty.profile_form_url?.includes('email=younismd93%40gmail.com'));
});


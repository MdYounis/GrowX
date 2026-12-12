// Supabase Edge Function: razorpay-webhook
// Verifies raw body HMAC-SHA256 with RAZORPAY_WEBHOOK_SECRET, prevents duplicate &
// out-of-order processing, reconciles subscriptions/payments/memberships in Supabase,
// and dispatches sanitized events to Make.com (Scenarios 2 & 4 + Webhook Logs).

import {
  hmacSha256Hex,
  jsonResponse,
  queueAndDispatchMakeEvent,
  supabaseRest,
  verifyHmacHex,
} from '../_shared/growx.ts';

const SUPPORTED_EVENTS = new Set([
  'subscription.activated',
  'subscription.charged',
  'subscription.pending',
  'subscription.halted',
  'subscription.cancelled',
  'subscription.paused',
  'subscription.resumed',
  'payment.authorized',
  'payment.captured',
  'payment.failed',
]);

function mapEventToStatuses(eventType: string): {
  membershipStatus: string | null;
  subscriptionStatus: string | null;
  paymentStatus: string | null;
  isPaymentSuccess: boolean;
} {
  switch (eventType) {
    case 'subscription.activated':
    case 'subscription.charged':
    case 'subscription.resumed':
      return {
        membershipStatus: 'active',
        subscriptionStatus: 'active',
        paymentStatus: 'captured',
        isPaymentSuccess: true,
      };
    case 'payment.captured':
      return {
        membershipStatus: 'active',
        subscriptionStatus: 'active',
        paymentStatus: 'captured',
        isPaymentSuccess: true,
      };
    case 'payment.authorized':
      // Payment authorized is NOT final capture; keep pending until captured/charged
      return {
        membershipStatus: null,
        subscriptionStatus: null,
        paymentStatus: 'authorized',
        isPaymentSuccess: false,
      };
    case 'subscription.pending':
      return {
        membershipStatus: 'pending',
        subscriptionStatus: 'pending',
        paymentStatus: null,
        isPaymentSuccess: false,
      };
    case 'subscription.paused':
      return {
        membershipStatus: 'paused',
        subscriptionStatus: 'paused',
        paymentStatus: null,
        isPaymentSuccess: false,
      };
    case 'subscription.halted':
      return {
        membershipStatus: 'halted',
        subscriptionStatus: 'halted',
        paymentStatus: null,
        isPaymentSuccess: false,
      };
    case 'subscription.cancelled':
      return {
        membershipStatus: 'cancelled',
        subscriptionStatus: 'cancelled',
        paymentStatus: null,
        isPaymentSuccess: false,
      };
    case 'payment.failed':
      return {
        membershipStatus: 'payment_failed',
        subscriptionStatus: null,
        paymentStatus: 'failed',
        isPaymentSuccess: false,
      };
    default:
      return {
        membershipStatus: null,
        subscriptionStatus: null,
        paymentStatus: null,
        isPaymentSuccess: false,
      };
  }
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, message: 'Method not allowed' }, 405);
  }

  const webhookSecret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET')?.trim();
  if (!webhookSecret) {
    return jsonResponse(
      { ok: false, message: 'RAZORPAY_WEBHOOK_SECRET is not configured.' },
      503,
    );
  }

  // 1. Read exact raw body BEFORE JSON parsing (mandatory for HMAC verification)
  const rawBody = await req.text();
  const signature = req.headers.get('x-razorpay-signature');
  const signatureValid = await verifyHmacHex(webhookSecret, rawBody, signature);

  if (!signatureValid) {
    return jsonResponse({ ok: false, message: 'Invalid webhook signature.' }, 401);
  }

  let parsed: Record<string, any>;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return jsonResponse({ ok: false, message: 'Invalid JSON payload.' }, 400);
  }

  const eventType = String(parsed.event || '').trim();
  const subEntity = parsed.payload?.subscription?.entity;
  const payEntity = parsed.payload?.payment?.entity;
  const razorpayEventId =
    req.headers.get('x-razorpay-event-id')?.trim() ||
    (await hmacSha256Hex('event-id-salt', `${eventType}|${parsed.created_at || ''}|${subEntity?.id || ''}|${payEntity?.id || ''}`));

  const eventCreatedAt = parsed.created_at
    ? new Date(Number(parsed.created_at) * 1000).toISOString()
    : new Date().toISOString();

  // Sanitized payload summary (never stores secrets or card tokens)
  const sanitizedSummary = {
    razorpay_event_id: razorpayEventId,
    event_type: eventType,
    event_created_at: eventCreatedAt,
    razorpay_subscription_id: subEntity?.id || null,
    razorpay_payment_id: payEntity?.id || null,
    razorpay_customer_id: subEntity?.customer_id || payEntity?.customer_id || null,
    amount_paise: payEntity?.amount || 9900,
    currency: payEntity?.currency || 'INR',
    payment_status: payEntity?.status || null,
    subscription_status: subEntity?.status || null,
    lead_code: subEntity?.notes?.registration_id || payEntity?.notes?.registration_id || null,
  };

  // 2. Idempotent insert into razorpay_webhook_events (duplicate event protection)
  const existingEvent = await supabaseRest<Array<{ id: string }>>(
    `razorpay_webhook_events?razorpay_event_id=eq.${encodeURIComponent(razorpayEventId)}&select=id`,
  );
  if (existingEvent.ok && Array.isArray(existingEvent.data) && existingEvent.data.length > 0) {
    return jsonResponse({ ok: true, duplicate: true, razorpay_event_id: razorpayEventId }, 200);
  }

  await supabaseRest('razorpay_webhook_events', {
    method: 'POST',
    body: {
      razorpay_event_id: razorpayEventId,
      event_type: eventType,
      event_created_at: eventCreatedAt,
      razorpay_subscription_id: sanitizedSummary.razorpay_subscription_id,
      razorpay_payment_id: sanitizedSummary.razorpay_payment_id,
      signature_verified: true,
      processing_status: 'received',
      payload_sanitized: sanitizedSummary,
    },
  });

  if (!SUPPORTED_EVENTS.has(eventType)) {
    await supabaseRest(
      `razorpay_webhook_events?razorpay_event_id=eq.${encodeURIComponent(razorpayEventId)}`,
      { method: 'PATCH', body: { processing_status: 'processed', processed_at: new Date().toISOString() } },
    );
    return jsonResponse({ ok: true, ignored: true, event_type: eventType }, 200);
  }

  const statuses = mapEventToStatuses(eventType);
  const rzSubId: string | null = sanitizedSummary.razorpay_subscription_id;
  const rzPayId: string | null = sanitizedSummary.razorpay_payment_id;
  const rzCustId: string | null = sanitizedSummary.razorpay_customer_id;

  // 3. Look up subscription row in Supabase to handle out-of-order events safely
  let subscriptionRow: Record<string, any> | null = null;
  if (rzSubId) {
    const subLookup = await supabaseRest<Array<Record<string, any>>>(
      `subscriptions?razorpay_subscription_id=eq.${encodeURIComponent(rzSubId)}&select=*`,
    );
    if (subLookup.ok && subLookup.data?.[0]) {
      subscriptionRow = subLookup.data[0];
    }
  }

  // Out-of-order protection: an older failure MUST NEVER overwrite a newer verified active state
  if (
    subscriptionRow?.last_event_at &&
    new Date(eventCreatedAt).getTime() < new Date(subscriptionRow.last_event_at).getTime() &&
    eventType === 'payment.failed' &&
    subscriptionRow.status === 'active'
  ) {
    await supabaseRest(
      `razorpay_webhook_events?razorpay_event_id=eq.${encodeURIComponent(razorpayEventId)}`,
      {
        method: 'PATCH',
        body: { processing_status: 'ignored_out_of_order', processed_at: new Date().toISOString() },
      },
    );
    return jsonResponse({ ok: true, ignored_out_of_order: true }, 200);
  }

  let memberRow: Record<string, any> | null = null;
  const leadId: string | null = subscriptionRow?.lead_id || null;

  // 4. Create or update Member ID on verified payment success
  if (statuses.isPaymentSuccess && leadId) {
    const existingMember = await supabaseRest<Array<Record<string, any>>>(
      `members?lead_id=eq.${encodeURIComponent(leadId)}&select=*`,
    );
    if (existingMember.ok && existingMember.data?.[0]) {
      memberRow = existingMember.data[0];
      await supabaseRest(`members?id=eq.${encodeURIComponent(memberRow.id)}`, {
        method: 'PATCH',
        body: { membership_status: 'active' },
      });
    } else {
      const leadRes = await supabaseRest<Array<Record<string, any>>>(
        `leads?id=eq.${encodeURIComponent(leadId)}&select=*`,
      );
      const lead = leadRes.data?.[0];
      if (lead) {
        const createdMem = await supabaseRest<Array<Record<string, any>>>('members', {
          method: 'POST',
          prefer: 'return=representation',
          body: {
            lead_id: lead.id,
            full_name: lead.full_name,
            email: lead.email,
            whatsapp_number: lead.whatsapp_number,
            whatsapp_e164: lead.whatsapp_e164,
            membership_status: 'active',
          },
        });
        memberRow = createdMem.data?.[0] || null;
        await supabaseRest(`leads?id=eq.${encodeURIComponent(lead.id)}`, {
          method: 'PATCH',
          body: { lead_status: 'converted' },
        });
      }
    }
  } else if (subscriptionRow?.member_id) {
    const memLookup = await supabaseRest<Array<Record<string, any>>>(
      `members?id=eq.${encodeURIComponent(subscriptionRow.member_id)}&select=*`,
    );
    memberRow = memLookup.data?.[0] || null;
    if (memberRow && statuses.membershipStatus) {
      await supabaseRest(`members?id=eq.${encodeURIComponent(memberRow.id)}`, {
        method: 'PATCH',
        body: { membership_status: statuses.membershipStatus },
      });
    }
  }

  // 5. Upsert Razorpay Customer, Subscription, Membership & Payment records
  if (rzCustId) {
    await supabaseRest('razorpay_customers', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates',
      body: {
        razorpay_customer_id: rzCustId,
        member_id: memberRow?.id || subscriptionRow?.member_id || null,
        lead_id: leadId,
        email: payEntity?.email || null,
        contact: payEntity?.contact || null,
      },
    });
  }

  if (subscriptionRow) {
    await supabaseRest(`subscriptions?id=eq.${encodeURIComponent(subscriptionRow.id)}`, {
      method: 'PATCH',
      body: {
        member_id: memberRow?.id || subscriptionRow.member_id || null,
        razorpay_customer_id: rzCustId || subscriptionRow.razorpay_customer_id,
        status: statuses.subscriptionStatus || subscriptionRow.status,
        paid_count: typeof subEntity?.paid_count === 'number' ? subEntity.paid_count : subscriptionRow.paid_count,
        last_event_at: eventCreatedAt,
      },
    });
  }

  if (memberRow && statuses.membershipStatus) {
    await supabaseRest('memberships', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates',
      body: {
        member_id: memberRow.id,
        subscription_id: subscriptionRow?.id || null,
        status: statuses.membershipStatus,
        ...(statuses.isPaymentSuccess
          ? {
              activated_at: new Date().toISOString(),
              last_verified_payment_at: new Date().toISOString(),
            }
          : {}),
        ...(statuses.membershipStatus === 'paused' ? { paused_at: new Date().toISOString() } : {}),
        ...(statuses.membershipStatus === 'cancelled'
          ? { cancelled_at: new Date().toISOString() }
          : {}),
      },
    });
  }

  if (rzPayId && statuses.paymentStatus) {
    await supabaseRest('payments', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates',
      body: {
        razorpay_payment_id: rzPayId,
        razorpay_subscription_id: rzSubId,
        razorpay_order_id: payEntity?.order_id || null,
        lead_id: leadId,
        member_id: memberRow?.id || subscriptionRow?.member_id || null,
        subscription_id: subscriptionRow?.id || null,
        amount_paise: payEntity?.amount || 9900,
        currency: payEntity?.currency || 'INR',
        method: payEntity?.method || null,
        status: statuses.paymentStatus,
        verified_via: 'webhook',
        failure_reason: payEntity?.error_description || null,
        verified_at: statuses.isPaymentSuccess ? new Date().toISOString() : null,
      },
    });
  }

  // 6. Queue Make.com Scenario 2 (Payment Confirmation) or Scenario 4 (Subscription Status Sync)
  const scenarioName = statuses.isPaymentSuccess
    ? 'SCENARIO_2_PAYMENT_CONFIRMATION'
    : 'SCENARIO_4_SUBSCRIPTION_STATUS_SYNC';
  const webhookEnvVar = statuses.isPaymentSuccess
    ? 'MAKE_PAYMENT_WEBHOOK_URL'
    : 'MAKE_SUBSCRIPTION_WEBHOOK_URL';

  await queueAndDispatchMakeEvent({
    idempotencyKey: `rzp-evt:${razorpayEventId}`,
    scenarioName,
    eventType,
    webhookEnvVar,
    payload: {
      ...sanitizedSummary,
      member_code: memberRow?.member_code || null,
      member_name: memberRow?.full_name || null,
      member_whatsapp_e164: memberRow?.whatsapp_e164 || null,
      membership_status: statuses.membershipStatus,
      email_channel_disabled: true,
      sms_channel_disabled: true,
    },
  });

  await supabaseRest(
    `razorpay_webhook_events?razorpay_event_id=eq.${encodeURIComponent(razorpayEventId)}`,
    {
      method: 'PATCH',
      body: { processing_status: 'processed', processed_at: new Date().toISOString() },
    },
  );

  return jsonResponse({
    ok: true,
    razorpay_event_id: razorpayEventId,
    event_type: eventType,
    membership_status: statuses.membershipStatus,
  });
});

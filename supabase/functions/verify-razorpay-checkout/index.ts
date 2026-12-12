// Supabase Edge Function: verify-razorpay-checkout
// Verifies Razorpay Subscriptions Checkout callback signature using:
// HMAC_SHA256(razorpay_payment_id + "|" + razorpay_subscription_id, RAZORPAY_KEY_SECRET)
// Creates/updates Member ID + Membership + Payment in Supabase, issues a short-lived
// one-time profile completion token, and queues Make.com Scenario 2 (Payment Confirmation).

import {
  getCorsHeaders,
  hmacSha256Hex,
  jsonResponse,
  queueAndDispatchMakeEvent,
  supabaseRest,
  verifyHmacHex,
} from '../_shared/growx.ts';

interface VerifyCheckoutBody {
  lead_code?: string;
  registration_id?: string;
  razorpay_payment_id?: string;
  razorpay_subscription_id?: string;
  razorpay_signature?: string;
}

Deno.serve(async (req: Request): Promise<Response> => {
  const cors = getCorsHeaders(req);
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: cors });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, message: 'Method not allowed' }, 405, cors);
  }

  const razorpayKeySecret = Deno.env.get('RAZORPAY_KEY_SECRET')?.trim();
  const profileTokenSecret =
    Deno.env.get('THANK_YOU_TOKEN_SECRET')?.trim() ||
    Deno.env.get('RAZORPAY_WEBHOOK_SECRET')?.trim() ||
    '';

  if (!razorpayKeySecret) {
    return jsonResponse(
      { ok: false, message: 'Razorpay key secret is not configured.' },
      503,
      cors,
    );
  }

  let body: VerifyCheckoutBody;
  try {
    body = (await req.json()) as VerifyCheckoutBody;
  } catch {
    return jsonResponse({ ok: false, message: 'Invalid JSON body.' }, 400, cors);
  }

  const paymentId = String(body.razorpay_payment_id || '').trim();
  const clientSubId = String(body.razorpay_subscription_id || '').trim();
  const signature = String(body.razorpay_signature || '').trim();
  const leadCode = String(body.lead_code || body.registration_id || '').trim();

  if (!paymentId || !clientSubId || !signature) {
    return jsonResponse(
      {
        ok: false,
        message: 'razorpay_payment_id, razorpay_subscription_id, and razorpay_signature are required.',
      },
      400,
      cors,
    );
  }

  // Look up authoritative server-stored subscription row first
  const subLookup = await supabaseRest<
    Array<{
      id: string;
      subscription_code: string;
      lead_id: string;
      member_id: string | null;
      razorpay_subscription_id: string;
      razorpay_customer_id: string | null;
      status: string;
      amount_paise: number;
    }>
  >(
    `subscriptions?razorpay_subscription_id=eq.${encodeURIComponent(clientSubId)}&select=id,subscription_code,lead_id,member_id,razorpay_subscription_id,razorpay_customer_id,status,amount_paise&limit=1`,
  );

  const subRow = subLookup.ok && subLookup.data?.[0] ? subLookup.data[0] : null;
  const authoritativeSubId = subRow?.razorpay_subscription_id?.trim() || clientSubId;

  // Razorpay Subscription signature formula: payment_id + "|" + subscription_id signed with RAZORPAY_KEY_SECRET
  const sigValid = await verifyHmacHex(
    razorpayKeySecret,
    `${paymentId}|${authoritativeSubId}`,
    signature,
  );

  if (!sigValid) {
    return jsonResponse(
      { ok: false, message: 'Payment signature verification failed.' },
      401,
      cors,
    );
  }

  if (!subRow) {
    return jsonResponse(
      { ok: false, message: 'Subscription record not found for this payment.' },
      404,
      cors,
    );
  }

  // Fetch associated lead
  const leadLookup = await supabaseRest<
    Array<{
      id: string;
      lead_code: string;
      full_name: string;
      email: string;
      whatsapp_number: string;
      whatsapp_e164: string;
      marketing_consent: boolean;
    }>
  >(
    `leads?id=eq.${encodeURIComponent(subRow.lead_id)}&select=id,lead_code,full_name,email,whatsapp_number,whatsapp_e164,marketing_consent&limit=1`,
  );

  const leadRow = leadLookup.ok && leadLookup.data?.[0] ? leadLookup.data[0] : null;
  if (!leadRow || (leadCode && leadRow.lead_code !== leadCode)) {
    return jsonResponse(
      { ok: false, message: 'Payment subscription does not match the registration lead.' },
      403,
      cors,
    );
  }

  const nowIso = new Date().toISOString();

  // Issue a short-lived profile completion token (24h TTL), store only SHA-256 hash in DB
  const rawProfileToken = crypto.randomUUID() + '-' + crypto.randomUUID();
  const profileTokenHash = await hmacSha256Hex(
    profileTokenSecret || razorpayKeySecret,
    rawProfileToken,
  );
  const profileTokenExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  // 1. Upsert Member linked to original Lead ID
  const memberUpsert = await supabaseRest<
    Array<{ id: string; member_code: string; welcome_whatsapp_sent_at: string | null }>
  >('members?on_conflict=lead_id', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=representation',
    body: {
      lead_id: leadRow.id,
      full_name: leadRow.full_name,
      email: leadRow.email,
      whatsapp_number: leadRow.whatsapp_number,
      whatsapp_e164: leadRow.whatsapp_e164,
      membership_status: 'active',
      profile_token_hash: profileTokenHash,
      profile_token_expires_at: profileTokenExpiresAt,
    },
  });

  const memberRow = memberUpsert.ok && memberUpsert.data?.[0] ? memberUpsert.data[0] : null;
  if (!memberRow) {
    return jsonResponse(
      { ok: false, message: 'Could not activate member record in database.' },
      500,
      cors,
    );
  }

  // 2. Update lead, subscription, membership, and payment rows
  await Promise.all([
    supabaseRest(`leads?id=eq.${encodeURIComponent(leadRow.id)}`, {
      method: 'PATCH',
      body: { lead_status: 'converted' },
    }),
    supabaseRest(`subscriptions?id=eq.${encodeURIComponent(subRow.id)}`, {
      method: 'PATCH',
      body: {
        member_id: memberRow.id,
        status: 'active',
        last_event_at: nowIso,
      },
    }),
    supabaseRest('memberships?on_conflict=member_id', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates',
      body: {
        member_id: memberRow.id,
        subscription_id: subRow.id,
        plan_code: 'GROWX_MONTHLY_99',
        amount_paise: subRow.amount_paise || 9900,
        currency: 'INR',
        status: 'active',
        activated_at: nowIso,
        last_verified_payment_at: nowIso,
      },
    }),
    supabaseRest('payments?on_conflict=razorpay_payment_id', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates',
      body: {
        lead_id: leadRow.id,
        member_id: memberRow.id,
        subscription_id: subRow.id,
        razorpay_payment_id: paymentId,
        razorpay_subscription_id: authoritativeSubId,
        amount_paise: subRow.amount_paise || 9900,
        currency: 'INR',
        status: 'captured',
        verified_via: 'checkout_callback',
        verified_at: nowIso,
      },
    }),
  ]);

  // 3. Queue Make.com Scenario 2 (Payment Confirmation -> Google Sheets CRM + Approved WhatsApp Welcome Template)
  // Email & SMS stay strictly disabled.
  const makeResult = await queueAndDispatchMakeEvent({
    idempotencyKey: `payment-confirmed:${paymentId}`,
    scenarioName: 'scenario_2_payment_confirmation',
    eventType: 'payment.verified',
    webhookEnvVar: 'MAKE_PAYMENT_WEBHOOK_URL',
    payload: {
      lead_code: leadRow.lead_code,
      member_code: memberRow.member_code,
      subscription_code: subRow.subscription_code,
      razorpay_subscription_id: authoritativeSubId,
      razorpay_payment_id: paymentId,
      razorpay_customer_id: subRow.razorpay_customer_id || '',
      full_name: leadRow.full_name,
      email: leadRow.email,
      whatsapp_number: leadRow.whatsapp_number,
      whatsapp_e164: leadRow.whatsapp_e164,
      membership_status: 'active',
      amount_inr: (subRow.amount_paise || 9900) / 100,
      currency: 'INR',
      whatsapp_welcome_allowed: true,
      email_enabled: false,
      sms_enabled: false,
      verified_at: nowIso,
    },
  });

  return jsonResponse(
    {
      ok: true,
      lead_code: leadRow.lead_code,
      member_code: memberRow.member_code,
      membership_status: 'active',
      profile_token: rawProfileToken,
      make_status: makeResult.makeStatus,
    },
    200,
    cors,
  );
});

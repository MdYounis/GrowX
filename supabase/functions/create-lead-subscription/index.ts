// Supabase Edge Function: create-lead-subscription
// Handles Popup Signup Form submission -> saves Lead in Supabase -> creates Razorpay
// ₹99/month subscription server-side -> queues Make.com Scenario 1 (Lead Sync).

import {
  getCorsHeaders,
  jsonResponse,
  queueAndDispatchMakeEvent,
  supabaseRest,
} from '../_shared/growx.ts';

Deno.serve(async (req: Request) => {
  const cors = getCorsHeaders(req);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return jsonResponse({ ok: false, message: 'Method not allowed' }, 405, cors);

  let body: Record<string, any>;
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ ok: false, message: 'Invalid JSON body.' }, 400, cors);
  }

  const fullName = String(body.full_name || '').trim();
  const email = String(body.email || '').trim().toLowerCase();
  const countryCode = String(body.country_code || '+91').trim();
  const whatsappNumber = String(body.whatsapp_number || '').replace(/\D/g, '');
  const studentsInFamily = String(body.students_in_family || '').trim();
  const userType = String(body.user_type || '').trim();

  if (
    fullName.length < 2 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) ||
    whatsappNumber.length < 7 ||
    !studentsInFamily ||
    (userType !== 'parent' && userType !== 'student')
  ) {
    return jsonResponse(
      { ok: false, message: 'Please provide valid required signup details.' },
      400,
      cors,
    );
  }

  const whatsappE164 = `${countryCode}${whatsappNumber}`;
  const fingerprint = `${email}|${whatsappE164}`;
  const idempotencyKey = String(body.idempotency_key || '').trim() || null;

  // 1. Save or return existing Lead in Supabase (duplicate-safe)
  if (idempotencyKey) {
    const existing = await supabaseRest<Array<Record<string, any>>>(
      `leads?idempotency_key=eq.${encodeURIComponent(idempotencyKey)}&select=*`,
    );
    if (existing.ok && existing.data?.[0]) {
      return jsonResponse({ ok: true, duplicate: true, lead: existing.data[0] }, 200, cors);
    }
  }

  const leadRes = await supabaseRest<Array<Record<string, any>>>('leads', {
    method: 'POST',
    prefer: 'return=representation',
    body: {
      idempotency_key: idempotencyKey,
      submission_fingerprint: fingerprint,
      full_name: fullName,
      email,
      country_code: countryCode,
      whatsapp_number: whatsappNumber,
      whatsapp_e164: whatsappE164,
      students_in_family: studentsInFamily,
      user_type: userType,
      lead_status: 'pending_payment',
      marketing_consent: Boolean(body.marketing_consent),
      marketing_consent_at: body.marketing_consent ? new Date().toISOString() : null,
      landing_page_source: String(body.landing_page_source || '/').slice(0, 240),
      utm_source: String(body.utm_params?.utm_source || ''),
      utm_medium: String(body.utm_params?.utm_medium || ''),
      utm_campaign: String(body.utm_params?.utm_campaign || ''),
      utm_term: String(body.utm_params?.utm_term || ''),
      utm_content: String(body.utm_params?.utm_content || ''),
    },
  });

  if (!leadRes.ok || !leadRes.data?.[0]) {
    return jsonResponse({ ok: false, message: 'Could not store lead in Supabase.' }, 502, cors);
  }

  const lead = leadRes.data[0];

  // Record initial consent row
  await supabaseRest('consents', {
    method: 'POST',
    body: {
      lead_id: lead.id,
      consent_type: 'marketing_updates',
      granted: Boolean(body.marketing_consent),
      source: 'popup_signup_form',
    },
  });

  // 2. Create Razorpay Subscription server-side (never exposes RAZORPAY_KEY_SECRET)
  const rzpKeyId = Deno.env.get('RAZORPAY_KEY_ID')?.trim() || '';
  const rzpKeySecret = Deno.env.get('RAZORPAY_KEY_SECRET')?.trim() || '';
  const rzpPlanId = Deno.env.get('RAZORPAY_PLAN_ID')?.trim() || '';
  let razorpayCheckout: Record<string, unknown> | null = null;

  if (rzpKeyId && rzpKeySecret && rzpPlanId) {
    const auth = btoa(`${rzpKeyId}:${rzpKeySecret}`);
    const rzRes = await fetch('https://api.razorpay.com/v1/subscriptions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Basic ${auth}`,
      },
      body: JSON.stringify({
        plan_id: rzpPlanId,
        total_count: 120,
        quantity: 1,
        customer_notify: 1,
        notes: {
          registration_id: lead.lead_code,
          lead_id: lead.id,
          full_name: fullName,
          email,
          whatsapp_e164: whatsappE164,
        },
      }),
    });

    if (rzRes.ok) {
      const subJson = await rzRes.json();
      if (subJson.id) {
        await supabaseRest('subscriptions', {
          method: 'POST',
          body: {
            lead_id: lead.id,
            razorpay_subscription_id: subJson.id,
            razorpay_plan_id: rzpPlanId,
            short_url: subJson.short_url || null,
            amount_paise: 9900,
            currency: 'INR',
            status: 'created',
          },
        });
        await supabaseRest(`leads?id=eq.${encodeURIComponent(lead.id)}`, {
          method: 'PATCH',
          body: { lead_status: 'checkout_initiated' },
        });
        razorpayCheckout = {
          key_id: rzpKeyId,
          subscription_id: subJson.id,
          short_url: subJson.short_url || null,
          amount: 9900,
          currency: 'INR',
        };
      }
    }
  }

  // 3. Queue Make.com Scenario 1 (Lead Sync to Google Sheets Leads tab)
  await queueAndDispatchMakeEvent({
    idempotencyKey: `lead-created:${lead.id}`,
    scenarioName: 'SCENARIO_1_LEAD_SYNC',
    eventType: 'lead.created',
    webhookEnvVar: 'MAKE_LEAD_WEBHOOK_URL',
    payload: {
      lead_id: lead.id,
      lead_code: lead.lead_code,
      full_name: lead.full_name,
      email: lead.email,
      whatsapp_e164: lead.whatsapp_e164,
      students_in_family: lead.students_in_family,
      user_type: lead.user_type,
      lead_status: razorpayCheckout ? 'checkout_initiated' : 'pending_payment',
      utm_source: lead.utm_source,
      utm_medium: lead.utm_medium,
      utm_campaign: lead.utm_campaign,
      created_at: lead.created_at,
    },
  });

  return jsonResponse(
    {
      ok: true,
      lead_id: lead.id,
      lead_code: lead.lead_code,
      razorpay_checkout: razorpayCheckout,
    },
    201,
    cors,
  );
});

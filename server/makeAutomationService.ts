/**
 * Make.com Automation Dispatcher for GrowX (Approved Automation Platform — Part 6).
 * Supports Scenarios 1–6 with idempotency keys, retry-safe outbox logging in Supabase,
 * and strict privacy sanitization (NEVER sends disability_details or payment secrets to CRM).
 */

import { isAllowedOutboundWebhookUrl } from './popupFormAndRazorpayBackend';
import {
  isSupabaseConfigured,
  recordIntegrationOutboxInSupabase,
  supabaseRequest,
  type SupabaseConfig,
} from './supabaseStore';

export type MakeScenarioName =
  | 'scenario_1_lead_sync'
  | 'scenario_2_payment_confirmation'
  | 'scenario_3_profile_sync'
  | 'scenario_4_subscription_status_sync'
  | 'scenario_5_weekly_opportunity_digest'
  | 'scenario_6_urgent_opportunity_alert';

export type MakeDispatchStatus = 'sent' | 'not_configured' | 'failed';

export interface MakeScenarioConfig {
  defaultWebhookUrl?: string;
  leadWebhookUrl?: string;
  paymentWebhookUrl?: string;
  profileWebhookUrl?: string;
  subscriptionWebhookUrl?: string;
  weeklyDigestWebhookUrl?: string;
  urgentAlertWebhookUrl?: string;
  webhookSecret?: string;
}

export function getMakeScenarioConfigFromEnv(): MakeScenarioConfig {
  return {
    defaultWebhookUrl: process.env.MAKE_WEBHOOK_URL?.trim(),
    leadWebhookUrl: process.env.MAKE_LEAD_WEBHOOK_URL?.trim(),
    paymentWebhookUrl: process.env.MAKE_PAYMENT_WEBHOOK_URL?.trim(),
    profileWebhookUrl: process.env.MAKE_PROFILE_WEBHOOK_URL?.trim(),
    subscriptionWebhookUrl: process.env.MAKE_SUBSCRIPTION_WEBHOOK_URL?.trim(),
    weeklyDigestWebhookUrl: process.env.MAKE_WEEKLY_DIGEST_WEBHOOK_URL?.trim(),
    urgentAlertWebhookUrl: process.env.MAKE_URGENT_ALERT_WEBHOOK_URL?.trim(),
    webhookSecret: process.env.MAKE_WEBHOOK_SECRET?.trim(),
  };
}

export function resolveMakeWebhookUrl(
  scenario: MakeScenarioName,
  config: MakeScenarioConfig,
): string {
  switch (scenario) {
    case 'scenario_1_lead_sync':
      return config.leadWebhookUrl || config.defaultWebhookUrl || '';
    case 'scenario_2_payment_confirmation':
      return config.paymentWebhookUrl || config.defaultWebhookUrl || '';
    case 'scenario_3_profile_sync':
      return config.profileWebhookUrl || config.defaultWebhookUrl || '';
    case 'scenario_4_subscription_status_sync':
      return config.subscriptionWebhookUrl || config.defaultWebhookUrl || '';
    case 'scenario_5_weekly_opportunity_digest':
      return config.weeklyDigestWebhookUrl || '';
    case 'scenario_6_urgent_opportunity_alert':
      return config.urgentAlertWebhookUrl || '';
  }
}

const RESTRICTED_CRM_KEYS = new Set([
  'disabilityDetails',
  'disability_details',
  'hasDisability',
  'has_disability',
  'affectedMembers',
  'affected_members',
  'affectedMemberName',
  'affected_member_name',
  'disabilityTypes',
  'disability_types',
  'disabilityCertificateStatus',
  'disability_certificate_status',
  'specialAssistanceNote',
  'special_assistance_note',
  'razorpay_key_secret',
  'razorpay_webhook_secret',
  'service_role_key',
]);

/**
 * Recursively strips any restricted disability, medical, or secret keys
 * before dispatching payloads to Make.com or general Google Sheets CRM tabs.
 */
export function stripSensitiveFieldsForCrm<T>(input: T): T {
  if (Array.isArray(input)) {
    return input.map((item) => stripSensitiveFieldsForCrm(item)) as unknown as T;
  }
  if (input && typeof input === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
      if (RESTRICTED_CRM_KEYS.has(key)) continue;
      clean[key] = stripSensitiveFieldsForCrm(value);
    }
    return clean as T;
  }
  return input;
}

export async function dispatchMakeScenarioEvent(params: {
  scenario: MakeScenarioName;
  eventType: string;
  idempotencyKey: string;
  payload: Record<string, unknown>;
  config?: MakeScenarioConfig;
  supabaseConfig?: SupabaseConfig;
  fetchFn?: typeof fetch;
}): Promise<{ status: MakeDispatchStatus; outboxRecorded: boolean }> {
  const config = params.config ?? getMakeScenarioConfigFromEnv();
  const fetchImpl = params.fetchFn ?? fetch;
  const sanitizedPayload = stripSensitiveFieldsForCrm(params.payload);

  let outboxRecorded = false;
  if (isSupabaseConfigured(params.supabaseConfig)) {
    const outboxRes = await recordIntegrationOutboxInSupabase(
      {
        idempotency_key: params.idempotencyKey,
        target_system: 'make.com',
        scenario_name: params.scenario,
        event_type: params.eventType,
        payload: sanitizedPayload,
        status: 'pending',
      },
      { config: params.supabaseConfig, fetchFn: fetchImpl },
    );
    outboxRecorded = outboxRes.ok;
  }

  const webhookUrl = resolveMakeWebhookUrl(params.scenario, config).trim();
  if (!webhookUrl || !isAllowedOutboundWebhookUrl(webhookUrl)) {
    return { status: 'not_configured', outboxRecorded };
  }

  const envelope = {
    event_type: params.eventType,
    scenario: params.scenario,
    idempotency_key: params.idempotencyKey,
    timestamp: new Date().toISOString(),
    data: sanitizedPayload,
  };

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-GrowX-Idempotency-Key': params.idempotencyKey,
      'X-GrowX-Event-Type': params.eventType,
    };
    if (config.webhookSecret?.trim()) {
      headers['X-GrowX-Webhook-Secret'] = config.webhookSecret.trim();
    }

    const res = await fetchImpl(webhookUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(envelope),
      signal: AbortSignal.timeout(8000),
    });

    if (outboxRecorded) {
      await supabaseRequest(
        `integration_outbox?idempotency_key=eq.${encodeURIComponent(params.idempotencyKey)}`,
        {
          method: 'PATCH',
          body: res.ok
            ? {
                status: 'sent',
                last_http_status: res.status,
                sent_at: new Date().toISOString(),
              }
            : {
                status: 'failed',
                last_http_status: res.status,
                last_error: `HTTP ${res.status}`,
              },
          config: params.supabaseConfig,
          fetchFn: fetchImpl,
        },
      );
    }

    return {
      status: res.ok ? 'sent' : 'failed',
      outboxRecorded,
    };
  } catch (err) {
    if (outboxRecorded) {
      await supabaseRequest(
        `integration_outbox?idempotency_key=eq.${encodeURIComponent(params.idempotencyKey)}`,
        {
          method: 'PATCH',
          body: {
            status: 'failed',
            last_error: err instanceof Error ? err.message : 'network_error',
          },
          config: params.supabaseConfig,
          fetchFn: fetchImpl,
        },
      );
    }
    return { status: 'failed', outboxRecorded };
  }
}

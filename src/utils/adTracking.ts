/**
 * Privacy-Safe Permitted Advertising & Conversion Tracking (Part 10).
 *
 * Pushes ONLY the 5 permitted funnel events to `window.dataLayer` (GTM):
 *  1. growx_landing_page_view
 *  2. growx_join_now_click
 *  3. growx_signup_submitted
 *  4. growx_checkout_initiated
 *  5. growx_membership_verified (ONLY after verified backend confirmation)
 *
 * STRICT PRIVACY GUARDRAILS:
 * - NEVER sends disability information, medical details, children's personal data,
 *   student names/DOB/schools, phone numbers, emails, or payment credentials.
 */

export type PermittedAdEventName =
  | 'growx_landing_page_view'
  | 'growx_join_now_click'
  | 'growx_signup_submitted'
  | 'growx_checkout_initiated'
  | 'growx_membership_verified';

const ALLOWED_KEYS = new Set([
  'event',
  'page_path',
  'cta_source',
  'user_type',
  'students_bucket',
  'currency',
  'value',
  'plan_code',
  'verified',
]);

declare global {
  interface Window {
    dataLayer?: Array<Record<string, unknown>>;
  }
}

export function sanitizeAdEventPayload(
  eventName: PermittedAdEventName,
  rawParams: Record<string, unknown> = {},
): Record<string, unknown> {
  const safe: Record<string, unknown> = { event: eventName };
  for (const [key, value] of Object.entries(rawParams)) {
    if (!ALLOWED_KEYS.has(key)) continue;
    if (
      typeof value === 'string' ||
      typeof value === 'number' ||
      typeof value === 'boolean'
    ) {
      safe[key] = value;
    }
  }
  return safe;
}

export function pushPermittedAdEvent(
  eventName: PermittedAdEventName,
  params: Record<string, unknown> = {},
  targetDataLayer?: Array<Record<string, unknown>>,
): Record<string, unknown> {
  const payload = sanitizeAdEventPayload(eventName, params);
  if (targetDataLayer) {
    targetDataLayer.push(payload);
    return payload;
  }
  if (typeof window !== 'undefined') {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push(payload);
  }
  return payload;
}

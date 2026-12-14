import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Server-side Supabase PostgreSQL client & REST adapter for GrowX.
 * Uses `@supabase/supabase-js` (`createClient`) + `SUPABASE_URL` & `SUPABASE_SERVICE_ROLE_KEY`
 * strictly on the server (never exposed to browser).
 * Gracefully reports `not_configured` when Supabase credentials are not yet added to the environment.
 */

export interface SupabaseConfig {
  url?: string;
  serviceRoleKey?: string;
}

export interface SupabaseRestResponse<T = unknown> {
  ok: boolean;
  configured: boolean;
  status: number;
  data: T | null;
  error?: string;
}

export function cleanEnvValue(raw: string | undefined): string {
  if (!raw || typeof raw !== 'string') return '';
  let trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function normalizeSupabaseProjectUrl(raw: string | undefined): string {
  const cleaned = cleanEnvValue(raw).replace(/\/+$/, '');
  if (!cleaned) return '';
  if (/^https?:\/\//i.test(cleaned)) {
    return cleaned;
  }
  // Auto-prepend https:// when a user pastes bare hostname like xyz.supabase.co in hPanel
  if (/^[a-z0-9.-]+\.[a-z]{2,}(?:\/.*)?$/i.test(cleaned)) {
    return `https://${cleaned}`;
  }
  return cleaned;
}

export function getSupabaseConfigFromEnv(
  env: Record<string, string | undefined> = process.env,
): SupabaseConfig {
  const rawUrl =
    env.SUPABASE_URL ||
    env.SUPABASE_PROJECT_URL ||
    env.NEXT_PUBLIC_SUPABASE_URL ||
    env.VITE_SUPABASE_URL;

  // Strictly server-side secret / service-role key aliases (never falls back to anon/publishable key)
  const rawSecretKey =
    env.SUPABASE_SERVICE_ROLE_KEY ||
    env.SUPABASE_SECRET_KEY ||
    env.SUPABASE_SERVICE_KEY ||
    env.SUPABASE_KEY;

  const cleanedSecret = cleanEnvValue(rawSecretKey);
  const safeSecretKey = cleanedSecret.startsWith('sb_publishable_')
    ? ''
    : cleanedSecret;

  return {
    url: normalizeSupabaseProjectUrl(rawUrl),
    serviceRoleKey: safeSecretKey,
  };
}

let cachedAdminClient: SupabaseClient | null = null;
let cachedAdminKeySignature = '';

/**
 * Returns an initialized `@supabase/supabase-js` server-side admin client (`createClient`),
 * or `null` when Supabase env vars are not configured.
 */
export function createSupabaseAdminClient(
  config: SupabaseConfig = getSupabaseConfigFromEnv(),
  fetchFn?: typeof fetch,
): SupabaseClient | null {
  if (!isSupabaseConfigured(config)) return null;
  const url = normalizeSupabaseProjectUrl(config.url);
  const key = cleanEnvValue(config.serviceRoleKey);

  if (fetchFn) {
    return createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: fetchFn },
    });
  }

  const sig = `${url}|${key}`;
  if (!cachedAdminClient || cachedAdminKeySignature !== sig) {
    cachedAdminClient = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    cachedAdminKeySignature = sig;
  }
  return cachedAdminClient;
}

export function isValidSupabaseProjectUrl(rawUrl: string | undefined): boolean {
  const normalized = normalizeSupabaseProjectUrl(rawUrl);
  if (!normalized) return false;
  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    // Require genuine https Supabase domain or custom https API host (never localhost/private IP)
    if (
      host === 'localhost' ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      host === '0.0.0.0' ||
      host === '::1'
    ) {
      return false;
    }
    return Boolean(host);
  } catch {
    return false;
  }
}

export function isSupabaseConfigured(
  config: SupabaseConfig = getSupabaseConfigFromEnv(),
): boolean {
  const secretKey = cleanEnvValue(config.serviceRoleKey);
  return Boolean(
    isValidSupabaseProjectUrl(config.url) &&
      secretKey.length > 20 &&
      !secretKey.startsWith('sb_publishable_'),
  );
}

export async function supabaseRequest<T = unknown>(
  pathWithQuery: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: unknown;
    prefer?: string;
    config?: SupabaseConfig;
    fetchFn?: typeof fetch;
  } = {},
): Promise<SupabaseRestResponse<T>> {
  const config = options.config ?? getSupabaseConfigFromEnv();
  if (!isSupabaseConfigured(config)) {
    return {
      ok: false,
      configured: false,
      status: 503,
      data: null,
      error: 'Supabase is not configured in server environment variables.',
    };
  }

  const baseUrl = normalizeSupabaseProjectUrl(config.url);
  const serviceKey = cleanEnvValue(config.serviceRoleKey);
  const fetchImpl = options.fetchFn ?? fetch;

  const headers: Record<string, string> = {
    apikey: serviceKey,
    'Content-Type': 'application/json',
  };
  // Legacy Supabase JWT service_role keys require Authorization Bearer;
  // new opaque sb_secret_* keys authenticate via the apikey header directly.
  if (serviceKey.startsWith('eyJ')) {
    headers.Authorization = `Bearer ${serviceKey}`;
  }
  if (options.prefer) {
    headers.Prefer = options.prefer;
  }

  try {
    const res = await fetchImpl(`${baseUrl}/rest/v1/${pathWithQuery}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: AbortSignal.timeout(8000),
    });

    const text = await res.text();
    let parsed: T | null = null;
    if (text) {
      try {
        parsed = JSON.parse(text) as T;
      } catch {
        parsed = null;
      }
    }

    if (!res.ok) {
      return {
        ok: false,
        configured: true,
        status: res.status,
        data: parsed,
        error: text || res.statusText,
      };
    }

    return {
      ok: true,
      configured: true,
      status: res.status,
      data: parsed,
    };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      status: 0,
      data: null,
      error: err instanceof Error ? err.message : 'supabase_network_error',
    };
  }
}

export async function insertLeadToSupabase(
  leadRow: Record<string, unknown>,
  deps?: { config?: SupabaseConfig; fetchFn?: typeof fetch },
): Promise<SupabaseRestResponse<Array<{ id: string; lead_code: string }>>> {
  return supabaseRequest<Array<{ id: string; lead_code: string }>>('leads', {
    method: 'POST',
    prefer: 'return=representation',
    body: leadRow,
    config: deps?.config,
    fetchFn: deps?.fetchFn,
  });
}

export async function insertPopupFormToSupabase(
  popupRow: {
    Name: string;
    'Whatsaap No': string;
    email: string;
    'No Students in family': string;
    'student / parent': string;
  },
  deps?: { config?: SupabaseConfig; fetchFn?: typeof fetch },
): Promise<SupabaseRestResponse<Array<{ id: number }>>> {
  return supabaseRequest<Array<{ id: number }>>('popup%20form', {
    method: 'POST',
    prefer: 'return=representation',
    body: popupRow,
    config: deps?.config,
    fetchFn: deps?.fetchFn,
  });
}

export async function upsertSubscriptionToSupabase(
  subRow: Record<string, unknown>,
  deps?: { config?: SupabaseConfig; fetchFn?: typeof fetch },
): Promise<SupabaseRestResponse<Array<{ id: string; subscription_code: string }>>> {
  return supabaseRequest<Array<{ id: string; subscription_code: string }>>(
    'subscriptions?on_conflict=razorpay_subscription_id',
    {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=representation',
      body: subRow,
      config: deps?.config,
      fetchFn: deps?.fetchFn,
    },
  );
}

export async function recordWebhookEventInSupabase(
  eventRow: Record<string, unknown>,
  deps?: { config?: SupabaseConfig; fetchFn?: typeof fetch },
): Promise<SupabaseRestResponse<Array<{ id: string }>>> {
  return supabaseRequest<Array<{ id: string }>>(
    'razorpay_webhook_events?on_conflict=razorpay_event_id',
    {
      method: 'POST',
      prefer: 'resolution=ignore-duplicates,return=representation',
      body: eventRow,
      config: deps?.config,
      fetchFn: deps?.fetchFn,
    },
  );
}

export async function recordIntegrationOutboxInSupabase(
  outboxRow: Record<string, unknown>,
  deps?: { config?: SupabaseConfig; fetchFn?: typeof fetch },
): Promise<SupabaseRestResponse<Array<{ id: string }>>> {
  return supabaseRequest<Array<{ id: string }>>(
    'integration_outbox?on_conflict=idempotency_key',
    {
      method: 'POST',
      prefer: 'resolution=ignore-duplicates,return=representation',
      body: outboxRow,
      config: deps?.config,
      fetchFn: deps?.fetchFn,
    },
  );
}

export async function updateLeadStatusInSupabase(
  params: {
    leadCode?: string | null;
    email?: string | null;
    leadStatus: 'pending_payment' | 'checkout_initiated' | 'converted' | 'payment_failed' | 'cancelled';
  },
  deps?: { config?: SupabaseConfig; fetchFn?: typeof fetch },
): Promise<SupabaseRestResponse<unknown>> {
  const cleanCode = params.leadCode?.trim() || '';
  const cleanEmail = params.email?.trim().toLowerCase() || '';
  const nowIso = new Date().toISOString();

  if (cleanCode && /^GRX-LEAD-\d+$/i.test(cleanCode)) {
    return supabaseRequest(
      `leads?lead_code=eq.${encodeURIComponent(cleanCode)}`,
      {
        method: 'PATCH',
        body: { lead_status: params.leadStatus, updated_at: nowIso },
        config: deps?.config,
        fetchFn: deps?.fetchFn,
      },
    );
  }

  if (cleanEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return supabaseRequest(
      `leads?email=ilike.${encodeURIComponent(cleanEmail)}`,
      {
        method: 'PATCH',
        body: { lead_status: params.leadStatus, updated_at: nowIso },
        config: deps?.config,
        fetchFn: deps?.fetchFn,
      },
    );
  }

  return { ok: false, configured: true, status: 400, data: null, error: 'missing_lead_identifier' };
}

export async function updateFamilyWelcomeEmailStatusInSupabase(
  familyRowId: string,
  welcomeEmailStatus: 'sent' | 'failed' | 'disabled' | 'not_configured',
  deps?: { config?: SupabaseConfig; fetchFn?: typeof fetch },
): Promise<SupabaseRestResponse<unknown>> {
  const cleanId = familyRowId.trim();
  if (!cleanId) {
    return { ok: false, configured: true, status: 400, data: null, error: 'missing_family_id' };
  }
  return supabaseRequest(
    `families?id=eq.${encodeURIComponent(cleanId)}`,
    {
      method: 'PATCH',
      body: {
        welcome_email_status: welcomeEmailStatus,
        updated_at: new Date().toISOString(),
      },
      config: deps?.config,
      fetchFn: deps?.fetchFn,
    },
  );
}

/**
 * Checks the live Supabase `families` table to see whether a member has already
 * submitted the Detailed Family & Student Profile Form (matched by email or 10-digit WhatsApp).
 */
export async function findCompletedFamilyProfileInSupabase(
  params: { email?: string; whatsapp10?: string },
  deps?: { config?: SupabaseConfig; fetchFn?: typeof fetch },
): Promise<{
  completed: boolean;
  family_code?: string | null;
  registered_name?: string | null;
  payment_id?: string | null;
}> {
  const config = deps?.config ?? getSupabaseConfigFromEnv();
  if (!isSupabaseConfigured(config)) {
    return { completed: false };
  }

  const cleanEmail = params.email?.trim().toLowerCase() || '';
  const cleanPhone = (params.whatsapp10 || '').replace(/\D/g, '').slice(-10);
  if (!cleanEmail && cleanPhone.length !== 10) {
    return { completed: false };
  }

  const client = createSupabaseAdminClient(config, deps?.fetchFn);
  if (!client) return { completed: false };

  try {
    if (cleanEmail) {
      const { data } = await client
        .from('families')
        .select('family_code, registered_name, payment_id')
        .ilike('registered_email', cleanEmail)
        .limit(1);
      if (data && data.length > 0) {
        const row = data[0] as {
          family_code?: string | null;
          registered_name?: string | null;
          payment_id?: string | null;
        };
        return {
          completed: true,
          family_code: row.family_code ?? null,
          registered_name: row.registered_name ?? null,
          payment_id: row.payment_id ?? null,
        };
      }
    }

    if (cleanPhone.length === 10) {
      const { data } = await client
        .from('families')
        .select('family_code, registered_name, payment_id')
        .or(
          `registered_whatsapp.eq.${cleanPhone},registered_whatsapp.eq.+91${cleanPhone},registered_whatsapp.eq.91${cleanPhone}`,
        )
        .limit(1);
      if (data && data.length > 0) {
        const row = data[0] as {
          family_code?: string | null;
          registered_name?: string | null;
          payment_id?: string | null;
        };
        return {
          completed: true,
          family_code: row.family_code ?? null,
          registered_name: row.registered_name ?? null,
          payment_id: row.payment_id ?? null,
        };
      }
    }
  } catch {
    // Non-blocking fallback
  }

  return { completed: false };
}

/**
 * Checks the live Supabase `subscriptions` table for a verified active/paid subscription
 * (written by verified Razorpay webhooks or prior verification). Bridges multi-worker
 * Node deployments where the Razorpay webhook and browser status poll hit different workers.
 */
export async function findActiveSubscriptionInSupabase(
  params: { subscriptionId?: string },
  deps?: { config?: SupabaseConfig; fetchFn?: typeof fetch },
): Promise<{
  active: boolean;
  razorpay_subscription_id?: string | null;
  razorpay_customer_id?: string | null;
  status?: string | null;
  paid_count?: number;
}> {
  const config = deps?.config ?? getSupabaseConfigFromEnv();
  if (!isSupabaseConfigured(config)) {
    return { active: false };
  }

  const cleanSubId = params.subscriptionId?.trim() || '';
  if (!cleanSubId || !/^sub_[A-Za-z0-9]+$/.test(cleanSubId)) {
    return { active: false };
  }

  const client = createSupabaseAdminClient(config, deps?.fetchFn);
  if (!client) return { active: false };

  try {
    const { data } = await client
      .from('subscriptions')
      .select('razorpay_subscription_id, razorpay_customer_id, status, paid_count')
      .eq('razorpay_subscription_id', cleanSubId)
      .limit(1);

    if (data && data.length > 0) {
      const row = data[0] as {
        razorpay_subscription_id?: string | null;
        razorpay_customer_id?: string | null;
        status?: string | null;
        paid_count?: number | null;
      };
      const paidCount = typeof row.paid_count === 'number' ? row.paid_count : 0;
      const isActive = row.status === 'active' || paidCount >= 1;
      if (isActive) {
        return {
          active: true,
          razorpay_subscription_id: row.razorpay_subscription_id ?? cleanSubId,
          razorpay_customer_id: row.razorpay_customer_id ?? null,
          status: row.status ?? 'active',
          paid_count: paidCount,
        };
      }
    }
  } catch {
    // Non-blocking fallback to Razorpay API reconciliation
  }

  return { active: false };
}



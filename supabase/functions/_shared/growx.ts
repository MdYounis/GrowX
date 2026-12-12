// Shared utilities for GrowX Supabase Edge Functions (Deno runtime)
// Never expose SUPABASE_SERVICE_ROLE_KEY, RAZORPAY_KEY_SECRET, or RAZORPAY_WEBHOOK_SECRET to clients.

const encoder = new TextEncoder();

export function getCorsHeaders(req: Request): Record<string, string> {
  const allowedOrigin = Deno.env.get('APP_URL')?.trim() || 'https://wavorzservices.com';
  const reqOrigin = req.headers.get('origin') || '';
  const origin = reqOrigin === allowedOrigin ? reqOrigin : allowedOrigin;
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers':
      'authorization, x-client-info, apikey, content-type, x-growx-admin-secret',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  };
}

export function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

function constantTimeEqualHex(a: string, b: string): boolean {
  const normA = a.trim().toLowerCase();
  const normB = b.trim().toLowerCase();
  if (normA.length !== normB.length || normA.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < normA.length; i += 1) {
    diff |= normA.charCodeAt(i) ^ normB.charCodeAt(i);
  }
  return diff === 0;
}

export async function hmacSha256Hex(
  secret: string,
  payload: string,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret.trim()),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sigBuf = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  return Array.from(new Uint8Array(sigBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function verifyHmacHex(
  secret: string | undefined,
  payload: string,
  providedHex: string | null | undefined,
): Promise<boolean> {
  if (!secret?.trim() || !providedHex?.trim()) return false;
  if (!/^[a-f0-9]{64}$/i.test(providedHex.trim())) return false;
  const expected = await hmacSha256Hex(secret, payload);
  return constantTimeEqualHex(expected, providedHex);
}

export async function supabaseRest<T = unknown>(
  pathWithQuery: string,
  init: {
    method?: string;
    body?: unknown;
    prefer?: string;
  } = {},
): Promise<{ ok: boolean; status: number; data: T | null; error?: string }> {
  const baseUrl = Deno.env.get('SUPABASE_URL')?.trim().replace(/\/+$/, '');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim();

  if (!baseUrl || !serviceRoleKey) {
    return {
      ok: false,
      status: 503,
      data: null,
      error: 'Supabase service credentials are not configured.',
    };
  }

  const headers: Record<string, string> = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    'Content-Type': 'application/json',
  };
  if (init.prefer) {
    headers.Prefer = init.prefer;
  }

  const res = await fetch(`${baseUrl}/rest/v1/${pathWithQuery}`, {
    method: init.method || 'GET',
    headers,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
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
    return { ok: false, status: res.status, data: parsed, error: text || res.statusText };
  }
  return { ok: true, status: res.status, data: parsed };
}

export async function queueAndDispatchMakeEvent(params: {
  idempotencyKey: string;
  scenarioName: string;
  eventType: string;
  webhookEnvVar: string;
  payload: Record<string, unknown>;
}): Promise<{ outboxSaved: boolean; makeStatus: 'sent' | 'not_configured' | 'failed' }> {
  // 1. Always record in integration_outbox first for safe retries & duplicate prevention
  const outboxInsert = await supabaseRest('integration_outbox', {
    method: 'POST',
    prefer: 'resolution=ignore-duplicates,return=representation',
    body: {
      idempotency_key: params.idempotencyKey,
      target_system: 'make.com',
      scenario_name: params.scenarioName,
      event_type: params.eventType,
      payload: params.payload,
      status: 'pending',
    },
  });

  const webhookUrl =
    Deno.env.get(params.webhookEnvVar)?.trim() ||
    Deno.env.get('MAKE_WEBHOOK_URL')?.trim() ||
    '';
  const webhookSecret = Deno.env.get('MAKE_WEBHOOK_SECRET')?.trim() || '';

  if (!webhookUrl || !webhookUrl.startsWith('https://')) {
    return { outboxSaved: outboxInsert.ok, makeStatus: 'not_configured' };
  }

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-GrowX-Idempotency-Key': params.idempotencyKey,
      'X-GrowX-Event-Type': params.eventType,
    };
    if (webhookSecret) {
      headers['X-GrowX-Webhook-Secret'] = webhookSecret;
    }

    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        event_type: params.eventType,
        scenario: params.scenarioName,
        idempotency_key: params.idempotencyKey,
        timestamp: new Date().toISOString(),
        data: params.payload,
      }),
    });

    await supabaseRest(
      `integration_outbox?idempotency_key=eq.${encodeURIComponent(params.idempotencyKey)}`,
      {
        method: 'PATCH',
        body: res.ok
          ? { status: 'sent', last_http_status: res.status, sent_at: new Date().toISOString() }
          : { status: 'failed', last_http_status: res.status, last_error: `HTTP ${res.status}` },
      },
    );

    return {
      outboxSaved: outboxInsert.ok,
      makeStatus: res.ok ? 'sent' : 'failed',
    };
  } catch (err) {
    await supabaseRest(
      `integration_outbox?idempotency_key=eq.${encodeURIComponent(params.idempotencyKey)}`,
      {
        method: 'PATCH',
        body: {
          status: 'failed',
          last_error: err instanceof Error ? err.message : 'network_error',
        },
      },
    );
    return { outboxSaved: outboxInsert.ok, makeStatus: 'failed' };
  }
}

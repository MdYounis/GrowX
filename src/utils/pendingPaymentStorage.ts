export interface PendingPaymentContext {
  registration_id: string;
  subscription_id?: string | null;
  order_id?: string | null;
  full_name?: string;
  email?: string;
  contact?: string;
  created_at_ms: number;
}

export const PENDING_PAYMENT_STORAGE_KEY = 'growx_pending_payment_v1';
export const PENDING_PAYMENT_TTL_MS = 30 * 60 * 1000; // 30 minutes

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function getBrowserStorages(): StorageLike[] {
  if (typeof window === 'undefined') return [];
  const list: StorageLike[] = [];
  try {
    if (window.localStorage) list.push(window.localStorage);
  } catch {
    // Ignore storage restriction (e.g. private browsing)
  }
  try {
    if (window.sessionStorage) list.push(window.sessionStorage);
  } catch {
    // Ignore storage restriction
  }
  return list;
}

export function isPendingPaymentFresh(
  record: PendingPaymentContext | null | undefined,
  nowMs = Date.now(),
  ttlMs = PENDING_PAYMENT_TTL_MS,
): record is PendingPaymentContext {
  if (!record || typeof record !== 'object') return false;
  if (typeof record.registration_id !== 'string' || !record.registration_id.trim()) {
    return false;
  }
  if (typeof record.created_at_ms !== 'number' || !Number.isFinite(record.created_at_ms)) {
    return false;
  }
  const ageMs = nowMs - record.created_at_ms;
  return ageMs >= -60_000 && ageMs <= ttlMs;
}

export function savePendingPayment(
  input: Omit<PendingPaymentContext, 'created_at_ms'> & { created_at_ms?: number },
  storages?: StorageLike[],
): PendingPaymentContext | null {
  const regId = input.registration_id?.trim() || '';
  if (!regId) return null;

  const normalized: PendingPaymentContext = {
    registration_id: regId,
    subscription_id: input.subscription_id?.trim() || null,
    order_id: input.order_id?.trim() || null,
    full_name: input.full_name?.trim() || undefined,
    email: input.email?.trim() || undefined,
    contact: input.contact?.trim() || undefined,
    created_at_ms:
      typeof input.created_at_ms === 'number' && Number.isFinite(input.created_at_ms)
        ? input.created_at_ms
        : Date.now(),
  };

  const serialized = JSON.stringify(normalized);
  const targets = storages ?? getBrowserStorages();
  for (const store of targets) {
    try {
      store.setItem(PENDING_PAYMENT_STORAGE_KEY, serialized);
    } catch {
      // Ignore quota / security errors
    }
  }
  return normalized;
}

export function loadPendingPayment(
  nowMs = Date.now(),
  storages?: StorageLike[],
): PendingPaymentContext | null {
  const targets = storages ?? getBrowserStorages();
  for (const store of targets) {
    try {
      const raw = store.getItem(PENDING_PAYMENT_STORAGE_KEY);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as PendingPaymentContext;
      if (isPendingPaymentFresh(parsed, nowMs)) {
        return parsed;
      }
      // Clean up expired or malformed entry
      store.removeItem(PENDING_PAYMENT_STORAGE_KEY);
    } catch {
      try {
        store.removeItem(PENDING_PAYMENT_STORAGE_KEY);
      } catch {
        // Ignore cleanup failure
      }
    }
  }
  return null;
}

export function clearPendingPayment(storages?: StorageLike[]): void {
  const targets = storages ?? getBrowserStorages();
  for (const store of targets) {
    try {
      store.removeItem(PENDING_PAYMENT_STORAGE_KEY);
    } catch {
      // Ignore storage error
    }
  }
}

export function buildStatusPollUrl(
  pending: Pick<
    PendingPaymentContext,
    'registration_id' | 'subscription_id' | 'full_name' | 'email' | 'contact'
  >,
  syncWithRazorpay: boolean,
): string {
  const lookupId = (pending.registration_id || pending.subscription_id || '').trim();
  const qs = new URLSearchParams();
  if (pending.subscription_id?.trim()) {
    qs.set('subscription_id', pending.subscription_id.trim());
  }
  if (pending.full_name?.trim()) {
    qs.set('name', pending.full_name.trim());
  }
  if (pending.email?.trim()) {
    qs.set('email', pending.email.trim());
  }
  if (pending.contact?.trim()) {
    qs.set('whatsapp', pending.contact.trim());
  }
  if (syncWithRazorpay) {
    qs.set('sync', '1');
  }
  const query = qs.toString();
  const base = `/api/registrations/${encodeURIComponent(lookupId)}/status`;
  return query ? `${base}?${query}` : base;
}

export function isVerifiedThankYouRedirectUrl(url: unknown): url is string {
  return (
    typeof url === 'string' &&
    url.startsWith('/thank-you?token=') &&
    url.length > '/thank-you?token='.length + 8
  );
}

/**
 * Retries an async payment-confirmation check across progressive delays
 * to gracefully bridge Razorpay UPI Autopay 2–6s webhook/API settlement lag.
 */
export async function retryPaymentCheck<T>(
  checkFn: (attemptIndex: number) => Promise<T | null | false>,
  delaysMs: readonly number[],
  options: {
    shouldAbort?: () => boolean;
    sleepFn?: (ms: number) => Promise<void>;
  } = {},
): Promise<T | null> {
  const sleep =
    options.sleepFn ??
    ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));

  for (let i = 0; i < delaysMs.length; i += 1) {
    if (options.shouldAbort?.()) return null;
    const waitMs = delaysMs[i];
    if (waitMs > 0) {
      await sleep(waitMs);
    }
    if (options.shouldAbort?.()) return null;

    const result = await checkFn(i);
    if (result) {
      return result;
    }
  }
  return null;
}

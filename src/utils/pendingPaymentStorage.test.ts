import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PENDING_PAYMENT_TTL_MS,
  buildStatusPollUrl,
  clearPendingPayment,
  isPendingPaymentFresh,
  isVerifiedThankYouRedirectUrl,
  loadPendingPayment,
  retryPaymentCheck,
  savePendingPayment,
  type StorageLike,
} from './pendingPaymentStorage';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, val) => {
      map.set(key, val);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

test('saves, loads, and clears pending payment cleanly across storages', () => {
  const local = createMemoryStorage();
  const session = createMemoryStorage();
  const now = 1_700_000_000_000;

  const saved = savePendingPayment(
    {
      registration_id: 'GX-3EAEB67D',
      subscription_id: 'sub_UBshg1NOOobw6D',
      full_name: 'Sheikh',
      email: 'testmd93@gmail.com',
      contact: '+919858960633',
      created_at_ms: now,
    },
    [local, session],
  );

  assert.ok(saved);
  assert.equal(saved.registration_id, 'GX-3EAEB67D');
  assert.equal(saved.subscription_id, 'sub_UBshg1NOOobw6D');

  const loaded = loadPendingPayment(now + 10_000, [local, session]);
  assert.deepEqual(loaded, saved);

  // Even if localStorage is cleared/unavailable, sessionStorage still recovers it
  local.removeItem('growx_pending_payment_v1');
  const loadedFromSession = loadPendingPayment(now + 20_000, [local, session]);
  assert.equal(loadedFromSession?.subscription_id, 'sub_UBshg1NOOobw6D');

  clearPendingPayment([local, session]);
  assert.equal(loadPendingPayment(now + 25_000, [local, session]), null);
});

test('expires stale pending payment older than 30 minutes automatically', () => {
  const local = createMemoryStorage();
  const now = 1_700_000_000_000;

  savePendingPayment(
    {
      registration_id: 'GX-OLD12345',
      subscription_id: 'sub_OLD123',
      created_at_ms: now,
    },
    [local],
  );

  assert.equal(
    isPendingPaymentFresh(
      { registration_id: 'GX-OLD12345', created_at_ms: now },
      now + PENDING_PAYMENT_TTL_MS + 1,
    ),
    false,
  );
  assert.equal(loadPendingPayment(now + PENDING_PAYMENT_TTL_MS + 1, [local]), null);
});

test('builds properly encoded status poll URLs with sync flag', () => {
  const url = buildStatusPollUrl(
    {
      registration_id: 'GX-3EAEB67D',
      subscription_id: 'sub_UBshg1NOOobw6D',
      full_name: 'Sheikh Younis',
      email: 'testmd93@gmail.com',
      contact: '+919858960633',
    },
    true,
  );
  assert.equal(
    url,
    '/api/registrations/GX-3EAEB67D/status?subscription_id=sub_UBshg1NOOobw6D&name=Sheikh+Younis&email=testmd93%40gmail.com&whatsapp=%2B919858960633&sync=1',
  );
});

test('validates thank-you redirect URLs strictly', () => {
  assert.equal(isVerifiedThankYouRedirectUrl('/thank-you?token=abc1234567890.sig'), true);
  assert.equal(isVerifiedThankYouRedirectUrl('/thank-you'), false);
  assert.equal(isVerifiedThankYouRedirectUrl('https://evil.example/thank-you?token=123456789'), false);
  assert.equal(isVerifiedThankYouRedirectUrl(null), false);
});

test('retryPaymentCheck bridges UPI settlement delay and stops immediately once confirmed', async () => {
  let attempts = 0;
  const slept: number[] = [];

  const result = await retryPaymentCheck<string>(
    async (idx) => {
      attempts += 1;
      return idx === 2 ? '/thank-you?token=verified_token_123' : null;
    },
    [0, 1500, 2500, 3000],
    {
      sleepFn: async (ms) => {
        slept.push(ms);
      },
    },
  );

  assert.equal(result, '/thank-you?token=verified_token_123');
  assert.equal(attempts, 3);
  assert.deepEqual(slept, [1500, 2500]);
});

test('retryPaymentCheck aborts cleanly when cancelled', async () => {
  let attempts = 0;
  let aborted = false;

  const result = await retryPaymentCheck<string>(
    async () => {
      attempts += 1;
      aborted = true;
      return null;
    },
    [0, 1000, 2000],
    {
      shouldAbort: () => aborted,
      sleepFn: async () => {},
    },
  );

  assert.equal(result, null);
  assert.equal(attempts, 1);
});

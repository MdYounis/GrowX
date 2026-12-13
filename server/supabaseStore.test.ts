import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanEnvValue,
  getSupabaseConfigFromEnv,
  isSupabaseConfigured,
  isValidSupabaseProjectUrl,
  normalizeSupabaseProjectUrl,
} from './supabaseStore';

test('cleanEnvValue strips accidental quotes and surrounding whitespace from Hostinger env vars', () => {
  assert.equal(cleanEnvValue('  "https://abc.supabase.co"  '), 'https://abc.supabase.co');
  assert.equal(cleanEnvValue("'sb_secret_123456789012345678901234'"), 'sb_secret_123456789012345678901234');
  assert.equal(cleanEnvValue(''), '');
});

test('normalizeSupabaseProjectUrl auto-prepends https:// for bare Supabase hostnames and removes trailing slash', () => {
  assert.equal(
    normalizeSupabaseProjectUrl('hhmjeywcrvpfkukfrwlh.supabase.co/'),
    'https://hhmjeywcrvpfkukfrwlh.supabase.co',
  );
  assert.equal(
    normalizeSupabaseProjectUrl('"https://hhmjeywcrvpfkukfrwlh.supabase.co/"'),
    'https://hhmjeywcrvpfkukfrwlh.supabase.co',
  );
});

test('isValidSupabaseProjectUrl blocks localhost and private IP ranges (SSRF guard)', () => {
  assert.equal(isValidSupabaseProjectUrl('https://hhmjeywcrvpfkukfrwlh.supabase.co'), true);
  assert.equal(isValidSupabaseProjectUrl('hhmjeywcrvpfkukfrwlh.supabase.co'), true);
  assert.equal(isValidSupabaseProjectUrl('http://localhost:54321'), false);
  assert.equal(isValidSupabaseProjectUrl('https://127.0.0.1'), false);
  assert.equal(isValidSupabaseProjectUrl('https://192.168.1.5'), false);
  assert.equal(isValidSupabaseProjectUrl('https://169.254.169.254'), false);
});

test('getSupabaseConfigFromEnv resolves common Hostinger/Supabase aliases and rejects publishable key for admin writes', () => {
  const fromAliases = getSupabaseConfigFromEnv({
    NEXT_PUBLIC_SUPABASE_URL: '"hhmjeywcrvpfkukfrwlh.supabase.co"',
    SUPABASE_SECRET_KEY: '"sb_secret_mock_key_1234567890abcdef"',
  });
  assert.equal(fromAliases.url, 'https://hhmjeywcrvpfkukfrwlh.supabase.co');
  assert.equal(fromAliases.serviceRoleKey, 'sb_secret_mock_key_1234567890abcdef');
  assert.equal(isSupabaseConfigured(fromAliases), true);

  const publishableMistake = getSupabaseConfigFromEnv({
    SUPABASE_URL: 'https://hhmjeywcrvpfkukfrwlh.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'sb_publishable_7gI5jJlhClzffi89tbN8SA_PXQUy0JH',
  });
  assert.equal(publishableMistake.serviceRoleKey, '');
  assert.equal(isSupabaseConfigured(publishableMistake), false);
});

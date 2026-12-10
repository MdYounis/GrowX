import test from 'node:test';
import assert from 'node:assert/strict';
import { isSafeHttpUrl, resolveSafeUrl } from './safeLinkHelper';

test('isSafeHttpUrl accepts valid http and https URLs', () => {
  assert.equal(isSafeHttpUrl('https://rzp.io/l/growx-membership'), true);
  assert.equal(isSafeHttpUrl('https://youtu.be/example123'), true);
  assert.equal(isSafeHttpUrl('http://growx.example.in/privacy'), true);
});

test('isSafeHttpUrl rejects javascript, data, mailto, and malformed URLs', () => {
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeHttpUrl(''), false);
  assert.equal(isSafeHttpUrl('   '), false);
  assert.equal(isSafeHttpUrl('not-a-url'), false);
  assert.equal(isSafeHttpUrl(undefined), false);
});

test('resolveSafeUrl returns trimmed safe URL or empty string', () => {
  assert.equal(
    resolveSafeUrl('  https://payments.growx.in/monthly  '),
    'https://payments.growx.in/monthly',
  );
  assert.equal(resolveSafeUrl('javascript:void(0)'), '');
  assert.equal(resolveSafeUrl(''), '');
});

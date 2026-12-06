import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidFourDigitPin,
  LOCKOUT_DURATION_MS,
  MAX_FAILED_ATTEMPTS,
  PinAuthManager,
} from './pinAuth';

test('isValidFourDigitPin validates strictly 4 numeric digits', () => {
  assert.equal(isValidFourDigitPin('0429'), true);
  assert.equal(isValidFourDigitPin('123'), false);
  assert.equal(isValidFourDigitPin('12345'), false);
  assert.equal(isValidFourDigitPin('12ab'), false);
  assert.equal(isValidFourDigitPin(1234), false);
});

test('PinAuthManager starts unlocked by default when no env PIN is set', () => {
  const mgr = new PinAuthManager({ envPin: '' });
  assert.deepEqual(mgr.getStatus(undefined), {
    enabled: false,
    source: 'none',
    unlocked: true,
  });
  assert.equal(mgr.verifyBearerToken(undefined), true);
});

test('PinAuthManager enforces settings PIN, bearer tokens, lock/unlock, and disable', () => {
  const mgr = new PinAuthManager({ envPin: '' });

  // Enable PIN via settings
  const enableRes = mgr.configure({ enabled: true, newPin: '4821' });
  assert.equal(enableRes.ok, true);
  if (!enableRes.ok) return;
  assert.equal(enableRes.status.enabled, true);
  assert.equal(enableRes.status.source, 'settings');
  assert.ok(enableRes.token && enableRes.token.length > 20);

  // Without token -> locked
  assert.equal(mgr.verifyBearerToken(undefined), false);
  // With token -> unlocked
  assert.equal(mgr.verifyBearerToken(`Bearer ${enableRes.token}`), true);

  // Lock revokes token
  mgr.revokeToken(`Bearer ${enableRes.token}`);
  assert.equal(mgr.verifyBearerToken(`Bearer ${enableRes.token}`), false);

  // Unlock with wrong PIN fails
  const wrong = mgr.unlock('0000', 'client-1');
  assert.equal(wrong.ok, false);

  // Unlock with right PIN succeeds
  const right = mgr.unlock('4821', 'client-1');
  assert.equal(right.ok, true);
  if (!right.ok) return;
  assert.equal(mgr.verifyBearerToken(`Bearer ${right.token}`), true);

  // Disable PIN using valid session token
  const disableRes = mgr.configure({ enabled: false, authHeader: `Bearer ${right.token}` });
  assert.equal(disableRes.ok, true);
  assert.equal(mgr.isEnabled(), false);
});

test('PinAuthManager locks out after 5 consecutive wrong attempts and resets after cooldown', () => {
  let clock = 100_000;
  const mgr = new PinAuthManager({ envPin: '9182', now: () => clock });
  assert.equal(mgr.getSource(), 'env');

  // Cannot override env PIN via settings
  const cfg = mgr.configure({ enabled: false });
  assert.equal(cfg.ok, false);

  for (let i = 0; i < MAX_FAILED_ATTEMPTS - 1; i++) {
    const res = mgr.unlock('0000', 'ip-a');
    assert.equal(res.ok, false);
    if (!res.ok) assert.equal(res.status, 401);
  }

  // 5th failure triggers 429 lockout
  const fifth = mgr.unlock('0000', 'ip-a');
  assert.equal(fifth.ok, false);
  if (!fifth.ok) assert.equal(fifth.status, 429);

  // Even correct PIN is blocked during cooldown
  const duringLockout = mgr.unlock('9182', 'ip-a');
  assert.equal(duringLockout.ok, false);
  if (!duringLockout.ok) assert.equal(duringLockout.status, 429);

  // After cooldown passes, correct PIN unlocks
  clock += LOCKOUT_DURATION_MS + 100;
  const afterCooldown = mgr.unlock('9182', 'ip-a');
  assert.equal(afterCooldown.ok, true);
});

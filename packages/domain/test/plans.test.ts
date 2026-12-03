import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ENTITLEMENTS, FEATURES, isOn, limitOf, minPlanFor, resolveEntitlements, withinLimit, describeValue, FEATURE_BY_KEY } from '../src/index.ts';

test('every plan defines every feature', () => {
  for (const code of ['free', 'professional_plus', 'business_pro'] as const) for (const f of FEATURES) assert.ok(f.key in DEFAULT_ENTITLEMENTS[code], `${code} is missing ${f.key}`);
});
test('paid plans are never worse than free (fair progression)', () => {
  for (const f of FEATURES) {
    const a = limitOf(DEFAULT_ENTITLEMENTS.free, f.key), b = limitOf(DEFAULT_ENTITLEMENTS.professional_plus, f.key), c = limitOf(DEFAULT_ENTITLEMENTS.business_pro, f.key);
    assert.ok(a <= b && b <= c, `${f.key}: ${a} <= ${b} <= ${c}`);
  }
});
test('business creation is a paid feature', () => {
  assert.equal(isOn(DEFAULT_ENTITLEMENTS.free, 'business_create'), false);
  assert.equal(minPlanFor('business_create'), 'professional_plus');
  assert.equal(minPlanFor('multi_technician'), 'business_pro');
});
test('admin overrides apply but core features cannot be switched off', () => {
  const e = resolveEntitlements('free', { services_limit: 8, core_escrow: false, analytics_advanced: true, bogus: 1, team_members: -5 });
  assert.equal(e.services_limit, 8); assert.equal(e.core_escrow, true); assert.equal(e.analytics_advanced, true); assert.equal(e.team_members, 0); assert.equal('bogus' in e, false);
});
test('limits', () => {
  const e = resolveEntitlements('professional_plus');
  assert.equal(withinLimit(e, 'team_members', 2), true); assert.equal(withinLimit(e, 'team_members', 3), false);
  assert.equal(withinLimit(resolveEntitlements('business_pro'), 'services_limit', 9999), true);
  assert.equal(describeValue(FEATURE_BY_KEY.services_limit, -1), 'Unlimited');
});

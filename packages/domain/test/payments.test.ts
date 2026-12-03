import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeMsisdn, maskMsisdn, toShillings, roundUpToShilling, mpesaTimestamp, parseMpesaTimestamp, parseStkCallback, describeStkFailure,
  parseDarajaResult, walletGate, directCommission, addonSplit, validateAddon, validateTopup, transition, InvalidTransitionError,
  Ledger, walletAccount, PSP, REVENUE, proPayable,
} from '../src/index.ts';

test('phone numbers normalise to the Daraja format', () => {
  for (const x of ['0712345678', '+254712345678', '254712345678', '712345678', '0712 345 678', '+254-712-345-678', '0112345678', '254112345678'])
    assert.match(normalizeMsisdn(x)!, /^254[71]\d{8}$/, x);
  assert.equal(normalizeMsisdn('0712345678'), '254712345678');
  assert.equal(normalizeMsisdn('0112345678'), '254112345678');
  for (const bad of ['', null, undefined, '071234567', '07123456789', '+255712345678', 'abc', '0212345678', '2547123456']) assert.equal(normalizeMsisdn(bad as any), null, String(bad));
  assert.equal(maskMsisdn('0712345678'), '+2547 *** *** 678');
});

test('amounts always round UP to whole shillings and never below 1', () => {
  assert.equal(toShillings(250_000), 2500);
  assert.equal(toShillings(250_001), 2501);
  assert.equal(toShillings(99), 1);
  assert.equal(toShillings(0), 1);
  assert.equal(roundUpToShilling(250_050), 250_100);
});

test('Daraja timestamps are East Africa Time and round-trip', () => {
  assert.equal(mpesaTimestamp(new Date('2026-03-05T22:30:15Z')), '20260306013015');
  assert.equal(parseMpesaTimestamp('20260306013015')!.toISOString(), '2026-03-05T22:30:15.000Z');
  assert.equal(parseMpesaTimestamp('nope'), null);
});

const okCb = (extra: any = {}) => ({ Body: { stkCallback: { MerchantRequestID: 'm1', CheckoutRequestID: 'ws_CO_1', ResultCode: 0, ResultDesc: 'ok',
  CallbackMetadata: { Item: [{ Name: 'Amount', Value: 1500 }, { Name: 'MpesaReceiptNumber', Value: 'RCK7XYZ123' }, { Name: 'TransactionDate', Value: 20260306013015 }, { Name: 'PhoneNumber', Value: 254712345678 }] }, ...extra } } });

test('STK success and failure callbacks parse', () => {
  const r = parseStkCallback(okCb());
  assert.deepEqual([r.success, r.amountKes, r.receipt, r.phone], [true, 1500, 'RCK7XYZ123', '254712345678']);
  const f = parseStkCallback({ Body: { stkCallback: { MerchantRequestID: 'm', CheckoutRequestID: 'c', ResultCode: 1032, ResultDesc: 'Request cancelled by user' } } });
  assert.equal(f.success, false);
  assert.match(describeStkFailure(f.resultCode), /cancelled/);
  assert.match(describeStkFailure(1), /balance/);
  assert.match(describeStkFailure(2001), /PIN/);
  assert.throws(() => parseStkCallback({}), /Not an STK/);
  // a "success" without receipt is rejected, never trusted
  assert.throws(() => parseStkCallback({ Body: { stkCallback: { CheckoutRequestID: 'c', ResultCode: 0, CallbackMetadata: { Item: [] } } } }), /missing/);
});

test('B2C / reversal results parse', () => {
  const r = parseDarajaResult({ Result: { ResultType: 0, ResultCode: 0, ResultDesc: 'ok', OriginatorConversationID: 'o1', ConversationID: 'c1', TransactionID: 'T1',
    ResultParameters: { ResultParameter: [{ Key: 'TransactionAmount', Value: 4500 }, { Key: 'ReceiverPartyPublicName', Value: '254712345678 - JUMA' }] } } });
  assert.deepEqual([r.success, r.transactionId, r.amountKes, r.originatorConversationId], [true, 'T1', 4500, 'o1']);
  assert.equal(parseDarajaResult({ Result: { ResultCode: 2001, ResultDesc: 'bad', OriginatorConversationID: 'o2' } }).success, false);
  assert.throws(() => parseDarajaResult({}));
});

test('wallet gate protects both the customer and the professional', () => {
  assert.equal(walletGate(50_000, 25_000, 0).ok, true);
  const g = walletGate(10_000, 25_000, 5_000);
  assert.equal(g.ok, false);
  assert.equal(g.shortfall, 20_000);
  assert.equal(walletGate(30_000, 25_000, 5_000).ok, true);
});

test('direct jobs carry commission only, no customer fee', () => {
  assert.equal(directCommission(500_000, 1000), 50_000);
});

test('add-on split uses the frozen commission and balances', () => {
  // KSh 2,000 valve at 10% commission
  const s = addonSplit([{ label: 'Replacement valve', kind: 'materials', quantity: 1, unitAmount: 200_000 }], 1000);
  assert.deepEqual([s.gross, s.net, s.commission, s.revenue], [200_000, 180_000, 20_000, 20_000]);
  assert.equal(s.net + s.revenue + s.tax, s.gross);
});

test('add-on guard rails', () => {
  const l = (n: number) => [{ label: 'x', kind: 'materials' as const, quantity: 1, unitAmount: n }];
  assert.throws(() => validateAddon([], { bookingSubtotal: 100_000 }));
  assert.throws(() => validateAddon(l(500), { bookingSubtotal: 100_000 }), /too small/);
  assert.throws(() => validateAddon(l(5_000_000), { bookingSubtotal: 100_000 }), /quotation/);
  assert.equal(validateAddon(l(200_000), { bookingSubtotal: 300_000 }), 200_000);
});

test('top-up limits', () => {
  const lim = { min: 10_000, max: 25_000_000 };
  validateTopup(50_000, lim);
  assert.throws(() => validateTopup(5_000, lim), /minimum/);
  assert.throws(() => validateTopup(30_000_000, lim), /maximum/);
  assert.throws(() => validateTopup(50_050, lim), /whole shillings/);
});

test('pay-on-site bookings skip online payment, escrow bookings cannot', () => {
  assert.throws(() => transition('pending_payment', 'awaiting_acceptance', 'system'), InvalidTransitionError);
  assert.equal(transition('pending_payment', 'awaiting_acceptance', 'system', { payOnSite: true }).to, 'awaiting_acceptance');
  assert.throws(() => transition('pending_payment', 'awaiting_acceptance', 'customer', { payOnSite: true }), InvalidTransitionError); // only the system may do it
});

test('end to end ledger: wallet top-up, direct commission, escrow add-on, payout', () => {
  const l = new Ledger();
  const pro = 'p1';
  // top up KSh 1,000 via M-Pesa
  l.post({ idempotencyKey: 'topup:1', kind: 'wallet_topup', entries: [{ account: PSP, debit: 100_000, credit: 0 }, { account: walletAccount(pro), debit: 0, credit: 100_000 }] });
  // direct job KSh 5,000 at 10% => commission 500 from wallet to revenue
  const c = directCommission(500_000, 1000);
  l.post({ idempotencyKey: 'direct:1', kind: 'direct_commission', entries: [{ account: walletAccount(pro), debit: c, credit: 0 }, { account: REVENUE, debit: 0, credit: c }] });
  assert.equal(l.balance(walletAccount(pro)), 50_000);
  assert.equal(l.balance(REVENUE), 50_000);
  // escrow add-on paid
  const s = addonSplit([{ label: 'valve', kind: 'materials', quantity: 1, unitAmount: 200_000 }], 1000);
  l.post({ idempotencyKey: 'addon:1', kind: 'addon_payment', entries: [{ account: PSP, debit: s.gross, credit: 0 }, { account: proPayable(pro), debit: 0, credit: s.net }, { account: REVENUE, debit: 0, credit: s.revenue }] });
  assert.equal(l.balance(proPayable(pro)), 180_000);
  assert.equal(l.isBalanced(), true);
});

import { buildInvoice, customerBreakdown, professionalBreakdown, breakdownAddsUp } from '../src/index.ts';
test('customer and professional breakdowns differ and both add up, with and without a promo', () => {
  const lines = [{ label: 'Fix tap', kind: 'labour' as const, quantity: 1, unitAmount: 300_000 }, { label: 'Washer', kind: 'materials' as const, quantity: 2, unitAmount: 5_000 }, { label: 'Travel (7.0 km)', kind: 'transport' as const, quantity: 1, unitAmount: 20_000 }];
  const inv = buildInvoice(lines, { commissionBps: 1000, customerFeeBps: 300, taxBps: 0 });
  const discount = 15_000;
  const input = { paymentMode: 'escrow' as const, items: lines, subtotal: inv.serviceSubtotal, customerFee: inv.customerFee, tax: inv.tax, discount, couponCode: 'WELCOME', total: inv.customerTotal - discount, commission: inv.commission, commissionBps: 1000, professionalNet: inv.professionalNet, paid: true };
  const c = customerBreakdown(input), p = professionalBreakdown(input);
  assert.ok(breakdownAddsUp(c) && breakdownAddsUp(p));
  assert.equal(c.total, inv.customerTotal - discount);
  assert.equal(p.total, inv.professionalNet);                       // the promo never touches the professional's pay
  assert.ok(c.lines.some((l) => l.kind === 'fee') && !p.lines.some((l) => l.kind === 'fee'));
  assert.ok(p.lines.some((l) => l.kind === 'commission') && !c.lines.some((l) => l.kind === 'commission'));
  assert.ok(p.promo?.coveredByPlatform && p.lines.some((l) => l.kind === 'info' && !l.counted));
  const none = professionalBreakdown({ ...input, discount: 0, couponCode: null, total: inv.customerTotal });
  assert.equal(none.promo, null);
  assert.equal(none.total, p.total);
});

test('add-ons are split with the frozen rate and direct jobs show no fee to the customer', () => {
  const lines = [{ label: 'Wiring', kind: 'labour' as const, quantity: 1, unitAmount: 100_000 }];
  const inv = buildInvoice(lines, { commissionBps: 1000, customerFeeBps: 0, taxBps: 0 });
  const addons = [{ title: 'Extra socket', gross: 20_000, net: 18_000, commission: 2_000, paid: true }];
  const base = { paymentMode: 'direct' as const, items: lines, subtotal: inv.serviceSubtotal, customerFee: 0, tax: 0, discount: 0, total: inv.customerTotal, commission: inv.commission, commissionBps: 1000, professionalNet: inv.professionalNet, paid: false, addons };
  const c = customerBreakdown(base), p = professionalBreakdown(base);
  assert.ok(breakdownAddsUp(c) && breakdownAddsUp(p));
  assert.equal(c.total, 120_000); assert.equal(p.total, 90_000 + 18_000);
  assert.equal(c.status, 'collect_on_site');
});

import { planResolution, activePenalty, effectiveRating, standingFor, claimRisk, canOpenDispute } from '../src/resolution.ts';
test('resolution: major fault refunds in full and adds goodwill', () => {
  const p = planResolution({ paid: 100_000, fault: 'major' });
  assert.equal(p.customerRefund, 100_000); assert.equal(p.professionalKeeps, 0); assert.equal(p.goodwillCredit, 10_000); assert.equal(p.penaltyPoints, 6);
});
test('resolution: moderate fault keeps part of the money with the professional', () => {
  const p = planResolution({ paid: 100_000, fault: 'moderate' });
  assert.equal(p.customerRefund, 50_000); assert.equal(p.professionalKeeps, 50_000);
});
test('resolution: not upheld claim pays the professional and excludes the review', () => {
  const p = planResolution({ paid: 100_000, fault: 'customer' });
  assert.equal(p.customerRefund, 0); assert.equal(p.reviewCounts, false); assert.equal(p.customerStrike, true);
});
test('resolution: override is clamped and flagged', () => {
  const p = planResolution({ paid: 100_000, fault: 'minor', refundOverride: 900_000 });
  assert.equal(p.customerRefund, 100_000); assert.equal(p.overridden, true);
});
test('reputation: penalty decays and reversed incidents do not count', () => {
  const now = new Date('2026-12-01');
  assert.equal(activePenalty([{ points: 6, at: '2026-11-20' }], now), 6);
  assert.equal(activePenalty([{ points: 6, at: '2026-08-01' }], now), 3);
  assert.equal(activePenalty([{ points: 6, at: '2026-01-01' }], now), 0);
  assert.equal(activePenalty([{ points: 6, at: '2026-11-20', reversed: true }], now), 0);
});
test('reputation: standing ladder and effective rating', () => {
  assert.equal(standingFor(2), 'good'); assert.equal(standingFor(3), 'watch'); assert.equal(standingFor(6), 'limited'); assert.equal(standingFor(10), 'suspended');
  assert.ok(effectiveRating(4.8, 50, 6) < effectiveRating(4.8, 50, 0));
  assert.equal(effectiveRating(5, 200, 0) > 4.9, true);
  assert.ok(effectiveRating(5, 1, 0) < 4.5, 'one review cannot launch a newcomer');
});
test('claims: repeated unfounded claims raise customer risk', () => {
  assert.equal(claimRisk({ claims180: 1, notUpheld180: 0 }), 'normal');
  assert.equal(claimRisk({ claims180: 3, notUpheld180: 2 }), 'review');
  assert.equal(claimRisk({ claims180: 6, notUpheld180: 4 }), 'restricted');
  assert.equal(canOpenDispute(new Date('2026-11-25'), new Date('2026-12-01')), true);
  assert.equal(canOpenDispute(new Date('2026-10-01'), new Date('2026-12-01')), false);
});

import { detectLeak } from '../src/leak.ts';
test('leak: phone numbers, emails and payment requests are caught; ordinary text is untouched', () => {
  assert.deepEqual(detectLeak('I will arrive at 10 and bring 2 pipes, job is 4500').kinds, []);
  const a = detectLeak('call me on 0712 345 678 tomorrow'); assert.ok(a.kinds.includes('phone')); assert.ok(!/0712/.test(a.redacted));
  assert.ok(detectLeak('+254 712345678').kinds.includes('phone'));
  assert.ok(detectLeak('mail joe@example.com').kinds.includes('email'));
  assert.ok(detectLeak('pay me directly on mpesa, it is cheaper').kinds.includes('payment_request'));
  assert.equal(detectLeak('gate code is 1234').kinds.length, 0);
});

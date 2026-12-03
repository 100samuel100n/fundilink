# Trust, safety and dispute handling

How FundiLink handles things going wrong. Everything marked BUILT is in the code; RECOMMENDED needs a decision or a vendor from you.

## 1. A professional does poor or shady work (BUILT: resolution centre)
1. **Customer opens a problem** (booking page > Report a problem) within 14 days of completion. Money is frozen: the booking leaves auto-confirm and payout.
2. **Professional has 48 h** to answer, add photos and offer a fix (refund amount or redo the work). If the customer accepts, it settles by agreement with no penalty and no staff time. Silence sends it to a reviewer.
3. **Reviewer picks a fault level.** The level decides everything, and any change to the standard needs a written reason (audited):

| Fault | Customer refund | Penalty points | Platform goodwill credit |
|---|---|---|---|
| None | 0% | 0 | 0 |
| Minor | 25% | 1 | 0 |
| Moderate | 50% | 3 | 5% |
| Major | 100% | 6 | 10% |
| Fraud / serious misconduct | 100% | 12 | 10% |
| Customer claim not upheld | 0% | 0 | 0 |

   The customer is made whole in proportion to what went wrong, the professional keeps what they actually delivered, the platform returns its commission on the refunded part, and goodwill is paid by the platform, never by the professional.
4. **Money moves through the ledger.** Held money: refund goes back, the rest flows to the professional's normal payout. Already paid out: the platform refunds the customer, the professional's balance goes negative, and the debt is taken from their next payouts (capped at 70% of each payout so they are never left with nothing).
5. **Reputation.** Stars stay honest. Penalty points (full for 90 days, half to 180, then gone) lower the *recommendation* rating used by search ranking. Standing: 3+ points = watch (warned), 6+ = limited (ranked lower), 10+ = suspended (hidden from search, no new bookings, flagged for review). New professionals are pulled toward a neutral prior, so one lucky review cannot launch them and one early incident cannot hide.
6. **Fairness to the professional.** A claim that is not upheld removes that review from the rating (it stays visible with a note) and counts against the customer's claim history. Professionals can appeal once within 7 days to a *different* officer. If overturned: points reversed, the customer keeps their refund, the platform pays the professional the difference.
7. **Fairness to the platform.** Customers with repeated unfounded claims go to "review" then "restricted" (evidence required up front, no goodwill credits).

## 2. Challenges and mechanisms

| Challenge | Mechanism | Status |
|---|---|---|
| Poor work, partial refunds, rating impact | Section 1 | BUILT |
| Pro does not respond to a claim | 48 h window, then a reviewer decides; "pro_silent" is recorded | BUILT |
| Unfair or retaliatory claims / review bombing | Not-upheld claims excluded from rating; claim-risk tiers; evidence required when restricted | BUILT |
| Pro disputes a decision | One appeal, different officer, reversal paid by the platform | BUILT |
| Refund after the pro was already paid | Negative balance recovered from later payouts, capped | BUILT |
| Moving jobs off the platform (lost fees, lost protection) | Chat hides phone numbers, emails and links while a job is live, warns about paying outside the app, counts repeats, flags the account and gives professionals a quality point every 3 repeats. Calls are masked and only open while a booking is active. | BUILT |
| Payout account takeover | OTP to owner, name match, cool-down, old account used meanwhile, change cap, lock during settlement | BUILT (earlier) |
| Bank payment errors (wrong amount/reference) | Parked, never auto-credited; manual match with audit | BUILT (earlier) |
| Promo and referral abuse | Per-user limits, audience targeting, referral claim only before the first job, platform-funded promos | BUILT (basic). RECOMMENDED: device-fingerprint and same-phone-family checks |
| Fake accounts / ban evasion | One phone per account, ID verification for professionals, fraud flags | PARTLY. RECOMMENDED: liveness vendor and device fingerprinting |
| Safety incidents on site (threats, harassment, theft) | Fraud level of the fault matrix, suspension, report button, live tracking, start PIN | BUILT. RECOMMENDED: 24/7 emergency line and an SOS button wired to your security partner |
| Damage to property beyond the job value | Dispute categories "damage"; goodwill credit | PARTLY. RECOMMENDED: partner with an insurer for a damage cover (the data to claim is already collected) |
| Customer disappears / never confirms completion | Auto-confirm after the window | BUILT (earlier) |
| Pro no-shows and late cancellations | Manual incident type with points; refund path | PARTLY. RECOMMENDED: automatic points from GPS/arrival data |
| Chargebacks / M-Pesa reversals | Ledger reversal, debt recovery, account hold | BUILT |
| Pay-on-site fees unpaid | Fee charged to wallet or netted from earnings; method can be restricted | BUILT (earlier) |
| Data protection requests | Terms and Privacy (Kenya DPA 2019), versioned acceptance | BUILT. RECOMMENDED: self-service export/delete screens and a DPO inbox |
| Staff misuse of power | Every decision, override, refund, incident and appeal is audited; appeals need a different officer; override needs a reason | BUILT |
| Support load | AI assistant first, queue with position and estimated wait, callback request, agent can call from the chat | BUILT |
| Price gouging after arrival | Extra work only through approved add-ons/revisions | BUILT (earlier) |
| Tax and compliance | Tax ledger account, receipts | PARTLY. RECOMMENDED: KRA eTIMS integration and an accountant review |

## 3. Settings an admin can tune
`resolution.goodwill_cap_minor`, `resolution.max_debt_recovery_pct`, `resolution.pro_response_hours`, `resolution.open_window_days`, `resolution.auto_suspend_points`, `chat.leak_detection`, `chat.leak_block_after`, `assistant.avg_handle_minutes`. The refund percentages and points per fault are in `packages/domain/src/resolution.ts` (`DEFAULT_FAULT_MATRIX`) with tests; change them there if your policy differs.

-- 008: dispute resolution and compensation, professional quality standing, customer claim risk, profile photos, support calls,
-- off-platform contact detection. All additive; safe to re-run.

-- ---- 1. Disputes become a real workflow. `status` keeps its old enum for compatibility; `stage` carries the workflow. ----
ALTER TABLE disputes ADD COLUMN IF NOT EXISTS stage text NOT NULL DEFAULT 'under_review';
ALTER TABLE disputes ADD COLUMN IF NOT EXISTS category text;                 -- not_done | poor_quality | damage | no_show | overcharge | unsafe | conduct | other
ALTER TABLE disputes ADD COLUMN IF NOT EXISTS description text;
ALTER TABLE disputes ADD COLUMN IF NOT EXISTS desired_outcome text;          -- refund | partial_refund | rework | other
ALTER TABLE disputes ADD COLUMN IF NOT EXISTS requested_amount bigint;
ALTER TABLE disputes ADD COLUMN IF NOT EXISTS paid_amount bigint;
ALTER TABLE disputes ADD COLUMN IF NOT EXISTS funds_state text;              -- held | paid_out (money already sent to the professional when the claim was opened)
ALTER TABLE disputes ADD COLUMN IF NOT EXISTS booking_status_before text;
ALTER TABLE disputes ADD COLUMN IF NOT EXISTS response_due_at timestamptz;
ALTER TABLE disputes ADD COLUMN IF NOT EXISTS responded_at timestamptz;
ALTER TABLE disputes ADD COLUMN IF NOT EXISTS pro_statement text;
ALTER TABLE disputes ADD COLUMN IF NOT EXISTS pro_offer jsonb;               -- { kind: 'refund'|'rework', amount?: cents, note }
ALTER TABLE disputes ADD COLUMN IF NOT EXISTS fault text;
ALTER TABLE disputes ADD COLUMN IF NOT EXISTS customer_refund bigint;
ALTER TABLE disputes ADD COLUMN IF NOT EXISTS goodwill_credit bigint;
ALTER TABLE disputes ADD COLUMN IF NOT EXISTS penalty_points numeric(5,2);
ALTER TABLE disputes ADD COLUMN IF NOT EXISTS override_reason text;
ALTER TABLE disputes ADD COLUMN IF NOT EXISTS agreed_by_both boolean NOT NULL DEFAULT false;
ALTER TABLE disputes ADD COLUMN IF NOT EXISTS appeal_status text;            -- null | requested | upheld | overturned
ALTER TABLE disputes ADD COLUMN IF NOT EXISTS appeal_reason text;
ALTER TABLE disputes ADD COLUMN IF NOT EXISTS appeal_at timestamptz;
ALTER TABLE disputes ADD COLUMN IF NOT EXISTS appeal_decided_by uuid REFERENCES users(id);
ALTER TABLE disputes ADD COLUMN IF NOT EXISTS appeal_note text;
ALTER TABLE disputes ADD COLUMN IF NOT EXISTS risk_note text;
CREATE INDEX IF NOT EXISTS disputes_booking ON disputes (booking_id);
CREATE UNIQUE INDEX IF NOT EXISTS disputes_one_open_per_booking ON disputes (booking_id) WHERE booking_id IS NOT NULL AND stage NOT IN ('resolved','closed');

CREATE TABLE IF NOT EXISTS dispute_events (
  id bigserial PRIMARY KEY, dispute_id uuid NOT NULL REFERENCES disputes(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES users(id), actor_role text NOT NULL, kind text NOT NULL, note text, data jsonb, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS dispute_events_d ON dispute_events (dispute_id, id);
ALTER TABLE refunds ADD COLUMN IF NOT EXISTS dispute_id uuid REFERENCES disputes(id);

-- ---- 2. Professional quality standing. Stars stay honest; incidents feed a separate, decaying penalty used for recommendation. ----
CREATE TABLE IF NOT EXISTS professional_incidents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  professional_id uuid NOT NULL REFERENCES professional_profiles(id),
  dispute_id uuid REFERENCES disputes(id), booking_id uuid REFERENCES bookings(id),
  kind text NOT NULL,                      -- dispute_upheld | no_show | late_cancel | safety | off_platform | fraud | manual
  points numeric(5,2) NOT NULL CHECK (points >= 0), note text,
  created_by uuid REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(),
  reversed_at timestamptz, reversed_reason text
);
CREATE INDEX IF NOT EXISTS professional_incidents_pro ON professional_incidents (professional_id, created_at DESC);
ALTER TABLE professional_profiles ADD COLUMN IF NOT EXISTS quality_penalty numeric(5,2) NOT NULL DEFAULT 0;
ALTER TABLE professional_profiles ADD COLUMN IF NOT EXISTS standing text NOT NULL DEFAULT 'good';   -- good | watch | limited | suspended
ALTER TABLE professional_profiles ADD COLUMN IF NOT EXISTS effective_rating numeric(3,2);
ALTER TABLE reviews ADD COLUMN IF NOT EXISTS counts_in_rating boolean NOT NULL DEFAULT true;         -- false when the claim behind a low review was not upheld
ALTER TABLE reviews ADD COLUMN IF NOT EXISTS dispute_note text;

-- ---- 3. Customer claim risk (repeated unfounded claims) ----
ALTER TABLE users ADD COLUMN IF NOT EXISTS claim_risk text NOT NULL DEFAULT 'normal';                -- normal | review | restricted

-- ---- 4. Profile photos: stored as a storage key; the API signs it for display ----
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_key text;

-- ---- 5. Support calls: the assistant's staff can ring a user from a conversation (no booking needed) ----
ALTER TABLE call_sessions ALTER COLUMN booking_id DROP NOT NULL;
ALTER TABLE call_sessions ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'booking';             -- booking | support
ALTER TABLE call_sessions ADD COLUMN IF NOT EXISTS conversation_id uuid;
ALTER TABLE call_sessions ADD COLUMN IF NOT EXISTS staff_id uuid REFERENCES users(id);
ALTER TABLE assistant_conversations ADD COLUMN IF NOT EXISTS call_requested_at timestamptz;
ALTER TABLE assistant_conversations ADD COLUMN IF NOT EXISTS call_window text;

-- ---- 6. Off-platform contact detection in chat ----
ALTER TABLE messages ADD COLUMN IF NOT EXISTS leak_flag text;                                         -- phone | email | link | payment_request
CREATE TABLE IF NOT EXISTS contact_leak_events (
  id bigserial PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id), booking_id uuid, conversation_id uuid, kind text NOT NULL,
  action text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS contact_leak_user ON contact_leak_events (user_id, created_at DESC);

-- ---- 7. Permissions ----
INSERT INTO permissions (code, description) VALUES
  ('disputes.appeal.decide', 'Decide professional appeals against a dispute outcome (a different officer from the original)'),
  ('trust.view', 'See professional quality standing, incidents and customer claim risk'),
  ('trust.adjust', 'Add or reverse a professional incident and change standing with a written reason')
ON CONFLICT DO NOTHING;
WITH m(role, perm) AS (VALUES
  ('dispute_officer','disputes.appeal.decide'),('platform_admin','disputes.appeal.decide'),
  ('dispute_officer','trust.view'),('platform_admin','trust.view'),('support_agent','trust.view'),('analyst','trust.view'),
  ('dispute_officer','trust.adjust'),('platform_admin','trust.adjust'))
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM m JOIN roles r ON r.code = m.role JOIN permissions p ON p.code = m.perm
ON CONFLICT DO NOTHING;

-- ---- 8. Settings (admin-editable) ----
INSERT INTO platform_settings (key, value) VALUES
  ('resolution.goodwill_cap_minor', '100000'),
  ('resolution.max_debt_recovery_pct', '70'),
  ('resolution.pro_response_hours', '48'),
  ('resolution.open_window_days', '14'),
  ('resolution.auto_suspend_points', '10'),
  ('chat.leak_detection', 'true'),
  ('chat.leak_block_after', '3')
ON CONFLICT (key) DO NOTHING;

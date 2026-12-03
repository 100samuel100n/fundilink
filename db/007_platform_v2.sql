-- =========================================================================
-- 007: platform v2
--   payment-method registry (M-Pesa primary, PesaLink bank transfer), safer payout-account lifecycle, referrals by link or code,
--   targeted promotions, in-app calling, AI assistant with human hand-off, platform-balance permissions, terms acceptance.
-- Safe to re-run.
-- =========================================================================

-- ---- 1. Payment methods the admin can switch on/off. Keys match payment_intents.method ('mpesa' | 'bank' | 'card'). ----
CREATE TABLE IF NOT EXISTS payment_methods (
  key text PRIMARY KEY,
  label text NOT NULL,
  description text,
  kind text NOT NULL CHECK (kind IN ('mobile_money','bank_transfer','card')),
  provider_key text NOT NULL,                       -- which provider adapter serves it: mpesa | pesalink | card
  collect boolean NOT NULL DEFAULT true,            -- can customers/professionals PAY with it
  payout boolean NOT NULL DEFAULT false,            -- can professionals be PAID OUT through it
  enabled boolean NOT NULL DEFAULT true,
  is_primary boolean NOT NULL DEFAULT false,
  sort int NOT NULL DEFAULT 100,
  min_minor bigint NOT NULL DEFAULT 1000,
  max_minor bigint NOT NULL DEFAULT 25000000,
  disabled_reason text,
  updated_by uuid REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO payment_methods (key, label, description, kind, provider_key, collect, payout, enabled, is_primary, sort, min_minor, max_minor) VALUES
  ('mpesa', 'M-Pesa', 'Pay with an STK prompt on your phone', 'mobile_money', 'mpesa', true, true, true, true, 1, 1000, 25000000),
  ('bank',  'Bank transfer (PesaLink)', 'Instant bank-to-bank transfer', 'bank_transfer', 'pesalink', true, true, true, false, 2, 10000, 100000000),
  ('card',  'Card', 'Visa / Mastercard', 'card', 'card', true, false, false, false, 3, 1000, 100000000)
ON CONFLICT (key) DO NOTHING;
CREATE UNIQUE INDEX IF NOT EXISTS payment_methods_one_primary ON payment_methods (is_primary) WHERE is_primary;

-- bank-transfer intents carry payment instructions (account, reference) instead of a phone prompt
ALTER TABLE payment_intents ADD COLUMN IF NOT EXISTS instructions jsonb;
ALTER TABLE payment_intents ADD COLUMN IF NOT EXISTS confirmed_by uuid REFERENCES users(id);   -- finance, when a bank deposit was matched by hand
CREATE INDEX IF NOT EXISTS payment_intents_method_pending ON payment_intents (method, status) WHERE status = 'pending';

-- ---- 2. Payout accounts: status, masked display, cool-down for changes ----
ALTER TABLE payout_accounts ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active';
ALTER TABLE payout_accounts DROP CONSTRAINT IF EXISTS payout_accounts_status_check;
ALTER TABLE payout_accounts ADD CONSTRAINT payout_accounts_status_check CHECK (status IN ('active','pending','superseded','cancelled','rejected'));
ALTER TABLE payout_accounts ADD COLUMN IF NOT EXISTS bank_code text;
ALTER TABLE payout_accounts ADD COLUMN IF NOT EXISTS masked text;
ALTER TABLE payout_accounts ADD COLUMN IF NOT EXISTS effective_at timestamptz;                -- when a pending change takes over
ALTER TABLE payout_accounts ADD COLUMN IF NOT EXISTS ended_at timestamptz;
ALTER TABLE payout_accounts ADD COLUMN IF NOT EXISTS ended_reason text;
ALTER TABLE payout_accounts ADD COLUMN IF NOT EXISTS requested_ip text;
ALTER TABLE payout_accounts ADD COLUMN IF NOT EXISTS otp_verified_at timestamptz;
UPDATE payout_accounts SET masked = '••••' || right(convert_from(account_ref_encrypted,'UTF8'), 4) WHERE masked IS NULL;
UPDATE payout_accounts SET status = 'superseded' WHERE NOT active AND status = 'active';
-- at most one live account per professional, at most one pending change
CREATE UNIQUE INDEX IF NOT EXISTS payout_one_active ON payout_accounts (professional_id) WHERE active;
CREATE UNIQUE INDEX IF NOT EXISTS payout_one_pending ON payout_accounts (professional_id) WHERE status = 'pending';

-- ---- 3. Referrals: by shared link or typed code; works for customers AND professionals ----
CREATE TABLE IF NOT EXISTS referral_codes (
  code text PRIMARY KEY,
  user_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE referrals ADD COLUMN IF NOT EXISTS code text;
ALTER TABLE referrals ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'code';
ALTER TABLE referrals ADD COLUMN IF NOT EXISTS referred_role text NOT NULL DEFAULT 'customer';
ALTER TABLE referrals ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
CREATE INDEX IF NOT EXISTS referrals_referrer ON referrals (referrer_id);

-- ---- 4. Promotions: who can see / use them, and the notification that tells them ----
ALTER TABLE promotional_campaigns ADD COLUMN IF NOT EXISTS title text;
ALTER TABLE promotional_campaigns ADD COLUMN IF NOT EXISTS description text;
ALTER TABLE promotional_campaigns ADD COLUMN IF NOT EXISTS audience text NOT NULL DEFAULT 'code';   -- code (hidden) | public (shown to everyone) | targeted (chosen people only)
ALTER TABLE promotional_campaigns DROP CONSTRAINT IF EXISTS promotional_campaigns_audience_check;
ALTER TABLE promotional_campaigns ADD CONSTRAINT promotional_campaigns_audience_check CHECK (audience IN ('code','public','targeted'));
ALTER TABLE promotional_campaigns ADD COLUMN IF NOT EXISTS min_subtotal bigint NOT NULL DEFAULT 0;
ALTER TABLE promotional_campaigns ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES users(id);
ALTER TABLE promotional_campaigns ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
UPDATE promotional_campaigns SET audience = 'public' WHERE code LIKE 'PUB-%' AND audience = 'code';
CREATE TABLE IF NOT EXISTS promotion_audience (
  campaign_id uuid NOT NULL REFERENCES promotional_campaigns(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  notified_at timestamptz,
  seen_at timestamptz,
  PRIMARY KEY (campaign_id, user_id)
);
CREATE INDEX IF NOT EXISTS promotion_audience_user ON promotion_audience (user_id);

-- ---- 5. In-app calling. Real phone numbers are never stored on a session or returned by the API. ----
-- call_sessions already exists (003): extend it. Old rows are phone-bridge calls.
ALTER TABLE call_sessions ADD COLUMN IF NOT EXISTS transport text NOT NULL DEFAULT 'phone_bridge';
ALTER TABLE call_sessions ADD COLUMN IF NOT EXISTS room text;
ALTER TABLE call_sessions ADD COLUMN IF NOT EXISTS fail_reason text;
ALTER TABLE call_sessions ADD COLUMN IF NOT EXISTS fallback_from text;
ALTER TABLE call_sessions ADD COLUMN IF NOT EXISTS answered_at timestamptz;
ALTER TABLE call_sessions ADD COLUMN IF NOT EXISTS duration_seconds int;
ALTER TABLE call_sessions ALTER COLUMN status SET DEFAULT 'ringing';
ALTER TABLE call_sessions DROP CONSTRAINT IF EXISTS call_sessions_status_check;
UPDATE call_sessions SET status='ended' WHERE status NOT IN ('ringing','active','ended','missed','declined','failed');
ALTER TABLE call_sessions ADD CONSTRAINT call_sessions_status_check CHECK (status IN ('ringing','active','ended','missed','declined','failed'));
ALTER TABLE call_sessions DROP CONSTRAINT IF EXISTS call_sessions_transport_check;
ALTER TABLE call_sessions ADD CONSTRAINT call_sessions_transport_check CHECK (transport IN ('livekit','phone_bridge'));
CREATE INDEX IF NOT EXISTS call_sessions_callee ON call_sessions (callee_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS call_sessions_booking ON call_sessions (booking_id, created_at DESC);

-- ---- 6. AI assistant conversations, human hand-off, staff presence ----
CREATE TABLE IF NOT EXISTS assistant_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'ai' CHECK (status IN ('ai','waiting_human','human','closed')),
  topic text,                                       -- payments | booking | dispute | verification | safety | account | other
  urgency text NOT NULL DEFAULT 'normal' CHECK (urgency IN ('low','normal','high','urgent')),
  booking_id uuid REFERENCES bookings(id),
  assigned_agent uuid REFERENCES users(id),
  ticket_id uuid REFERENCES support_tickets(id),
  summary text,
  rating int CHECK (rating BETWEEN 1 AND 5),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  handed_off_at timestamptz,
  closed_at timestamptz
);
CREATE INDEX IF NOT EXISTS assistant_conv_user ON assistant_conversations (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS assistant_conv_queue ON assistant_conversations (status, urgency, handed_off_at);
CREATE TABLE IF NOT EXISTS assistant_messages (
  id bigserial PRIMARY KEY,
  conversation_id uuid NOT NULL REFERENCES assistant_conversations(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user','assistant','agent','system')),
  author_id uuid REFERENCES users(id),
  body text NOT NULL,
  meta jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS assistant_msg_conv ON assistant_messages (conversation_id, id);
CREATE TABLE IF NOT EXISTS staff_presence (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'offline' CHECK (status IN ('online','away','offline')),
  topics text[] NOT NULL DEFAULT '{}',              -- empty = takes anything
  max_active int NOT NULL DEFAULT 5,
  last_seen timestamptz NOT NULL DEFAULT now()
);

-- ---- 7. Terms / privacy acceptance (versioned) ----
CREATE TABLE IF NOT EXISTS terms_acceptances (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  doc text NOT NULL CHECK (doc IN ('terms','privacy')),
  version text NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  ip text,
  UNIQUE (user_id, doc, version)
);

-- ---- 8. Permissions: who can see the platform balance, switch payment methods, target promotions, work the assistant queue ----
INSERT INTO permissions (code, description) VALUES
  ('finance.platform_balance', 'See the platform account balance and income by category'),
  ('finance.platform_balance.detail', 'Drill into who each platform income item came from'),
  ('payments.methods.write', 'Enable / disable payment methods'),
  ('promotions.target', 'Send promotions to chosen people'),
  ('assistant.handle', 'Receive live hand-offs from the AI assistant')
ON CONFLICT DO NOTHING;
WITH m(role, perm) AS (VALUES
  ('finance_officer','finance.platform_balance'),('finance_officer','finance.platform_balance.detail'),('finance_officer','payments.methods.write'),
  ('platform_admin','finance.platform_balance'),('platform_admin','payments.methods.write'),
  ('analyst','finance.platform_balance'),
  ('marketing_manager','promotions.target'),('platform_admin','promotions.target'),
  ('support_agent','assistant.handle'),('dispute_officer','assistant.handle'),('finance_officer','assistant.handle'),('verification_officer','assistant.handle'))
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM m JOIN roles r ON r.code = m.role JOIN permissions p ON p.code = m.perm
ON CONFLICT DO NOTHING;

-- ---- 9. Settings (admin-editable; env vars are only the fallback) ----
INSERT INTO platform_settings (key, value) VALUES
  ('places.session_tokens', 'true'),            -- group a user's keystrokes into one billable search session
  ('places.min_chars', '3'),
  ('payout.change_cooldown_hours', '24'),       -- a changed payout account takes over after this long (first account is instant)
  ('payout.max_changes_30d', '3'),
  ('referral.reward_points', '200'),
  ('referral.welcome_points', '200'),
  ('calls.enabled', 'true'),
  ('calls.livekit_enabled', 'true'),
  ('calls.bridge_enabled', 'true'),
  ('calls.ring_seconds', '45'),
  ('assistant.ai_enabled', 'true'),
  ('legal.terms_version', '"2026-12-01"'),
  ('legal.privacy_version', '"2026-12-01"')
ON CONFLICT (key) DO NOTHING;

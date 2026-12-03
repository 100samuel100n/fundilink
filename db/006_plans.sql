-- =========================================================================
-- 006: plans & entitlements
--   * plans are priced and described in the DB so an admin can change anything without a deploy
--   * subscriptions belong to a USER (professionals and customers/business owners alike), with a source: paid | trial | admin_grant
--   * what each plan includes lives in subscription_plans.features (see packages/domain/src/plans.ts for keys and defaults)
-- Safe to re-run.
-- =========================================================================
ALTER TABLE subscription_plans ADD COLUMN IF NOT EXISTS tagline text;
ALTER TABLE subscription_plans ADD COLUMN IF NOT EXISTS highlight boolean NOT NULL DEFAULT false;
ALTER TABLE subscription_plans ADD COLUMN IF NOT EXISTS sort_order int NOT NULL DEFAULT 0;
ALTER TABLE subscription_plans ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;
ALTER TABLE subscription_plans ADD COLUMN IF NOT EXISTS trial_days int NOT NULL DEFAULT 0;

ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES users(id);
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'paid';
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS granted_by uuid REFERENCES users(id);
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS note text;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS cancel_requested_at timestamptz;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE subscriptions DROP CONSTRAINT IF EXISTS subscriptions_source_check;
ALTER TABLE subscriptions ADD CONSTRAINT subscriptions_source_check CHECK (source IN ('paid','trial','admin_grant'));
UPDATE subscriptions s SET user_id = p.user_id FROM professional_profiles p WHERE s.professional_id = p.id AND s.user_id IS NULL;
CREATE INDEX IF NOT EXISTS subscriptions_user ON subscriptions (user_id, status, current_period_end);

-- launch prices (minor units): KSh 999 and KSh 2,499 a month. Only fills in plans an admin has not priced yet.
UPDATE subscription_plans SET monthly_amount = 99900 WHERE code = 'professional_plus' AND monthly_amount = 0;
UPDATE subscription_plans SET monthly_amount = 249900 WHERE code = 'business_pro' AND monthly_amount = 0;
UPDATE subscription_plans SET tagline = 'Everything to get hired and paid safely', sort_order = 0 WHERE code = 'free' AND tagline IS NULL;
UPDATE subscription_plans SET tagline = 'For independent fundis who are growing', sort_order = 1, highlight = true, trial_days = 7 WHERE code = 'professional_plus' AND tagline IS NULL;
UPDATE subscription_plans SET tagline = 'For teams, businesses and property managers', sort_order = 2, trial_days = 7 WHERE code = 'business_pro' AND tagline IS NULL;
-- old placeholder feature blobs are replaced by the new catalogue (admin overrides are stored as { key: value } and merged over defaults)
UPDATE subscription_plans SET features = '{}'::jsonb WHERE features ? 'team' OR features ? 'crm' OR features ? 'multi_technician';

-- admin switch: when 'false', no plan limit is enforced anywhere (emergency kill switch, every action is audited)
INSERT INTO platform_settings (key, value) VALUES ('plans.enforce', 'true') ON CONFLICT DO NOTHING;

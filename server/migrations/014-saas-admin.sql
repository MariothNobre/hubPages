-- DEV-only SuperAdmin customer management. Additive: no existing row is rewritten.
-- Audit stays append-only: a new nullable column does not fire the UPDATE trigger.
ALTER TABLE hubpages_saas_audit ADD COLUMN IF NOT EXISTS detail text CHECK (detail IS NULL OR length(detail)<=300);
CREATE INDEX IF NOT EXISTS hubpages_saas_audit_target ON hubpages_saas_audit(target,created_at DESC);
CREATE INDEX IF NOT EXISTS hubpages_saas_audit_action ON hubpages_saas_audit(action,created_at DESC);
-- Courtesy access granted by a SuperAdmin, optionally until a date.
ALTER TABLE hubpages_gold_grants ADD COLUMN IF NOT EXISTS expires_at timestamptz;
ALTER TABLE hubpages_gold_grants ADD COLUMN IF NOT EXISTS granted_by text;
ALTER TABLE hubpages_gold_grants ADD COLUMN IF NOT EXISTS note text CHECK (note IS NULL OR length(note)<=300);
ALTER TABLE hubpages_gold_grants DROP CONSTRAINT IF EXISTS hubpages_gold_grants_reason_check;
ALTER TABLE hubpages_gold_grants ADD CONSTRAINT hubpages_gold_grants_reason_check CHECK (reason IN ('existing_account','email_exempt','admin_courtesy'));
ALTER TABLE hubpages_accounts ADD COLUMN IF NOT EXISTS suspended_at timestamptz;
INSERT INTO hubpages_schema_migrations(version) VALUES(14);

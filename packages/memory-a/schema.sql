-- Apply after schema.sql + i0.sql in the A database.
ALTER TABLE memory_bindings ADD COLUMN IF NOT EXISTS deletion_generation integer NOT NULL DEFAULT 0;
ALTER TABLE memory_bindings ADD COLUMN IF NOT EXISTS cleanup_pending boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS single_store_owner ON memory_bindings(active_store_id);
-- No implied consent for legacy agent_sessions.
ALTER TABLE agent_sessions ADD COLUMN IF NOT EXISTS review_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE agent_sessions ADD COLUMN IF NOT EXISTS revoked_at timestamptz;
ALTER TABLE agent_sessions ADD COLUMN IF NOT EXISTS store_generation integer;
CREATE TABLE IF NOT EXISTS memory_reviews (
 id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 manifest jsonb NOT NULL, state text NOT NULL, proof jsonb,
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE dream_jobs ADD COLUMN IF NOT EXISTS review_id uuid REFERENCES memory_reviews(id) ON DELETE CASCADE;
ALTER TABLE dream_jobs ADD COLUMN IF NOT EXISTS batch_index integer;
ALTER TABLE dream_jobs ADD COLUMN IF NOT EXISTS input_digest text;
ALTER TABLE dream_jobs ADD COLUMN IF NOT EXISTS proof jsonb;
ALTER TABLE dream_jobs ADD COLUMN IF NOT EXISTS output_unverified boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS dream_batch_number ON dream_jobs(review_id,batch_index);
CREATE UNIQUE INDEX IF NOT EXISTS single_provider_dream ON dream_jobs(provider_id) WHERE provider_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS style_artifacts (
 owner_id uuid REFERENCES users(id) ON DELETE CASCADE, id uuid NOT NULL,
 kind text NOT NULL, payload jsonb NOT NULL, PRIMARY KEY(owner_id,id)
);
CREATE TABLE IF NOT EXISTS style_rules (
 owner_id uuid REFERENCES users(id) ON DELETE CASCADE, id uuid NOT NULL,
 rule_key text NOT NULL, statement text NOT NULL, excludes text[], confirmed_at timestamptz DEFAULT now(),
 PRIMARY KEY(owner_id,id), UNIQUE(owner_id,rule_key)
);
CREATE TABLE IF NOT EXISTS style_schedules (
 id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 spec jsonb NOT NULL, revision integer NOT NULL DEFAULT 1, next_at timestamptz,
 paused boolean NOT NULL DEFAULT false, revoked_at timestamptz, consent boolean NOT NULL,
 UNIQUE(owner_id,id)
);
CREATE INDEX IF NOT EXISTS due_styles ON style_schedules(next_at) WHERE NOT paused AND revoked_at IS NULL;
CREATE TABLE IF NOT EXISTS schedule_runs (
 id uuid PRIMARY KEY, owner_id uuid NOT NULL, schedule_id uuid NOT NULL,
 due_at timestamptz NOT NULL, local_date date NOT NULL, rule_slot text NOT NULL,
 revision integer NOT NULL, status text NOT NULL, started_at timestamptz NOT NULL,
 result jsonb, FOREIGN KEY(owner_id,schedule_id) REFERENCES style_schedules(owner_id,id) ON DELETE CASCADE,
 UNIQUE(schedule_id,due_at), UNIQUE(schedule_id,local_date,rule_slot)
);
ALTER TABLE schedule_runs ADD COLUMN IF NOT EXISTS dst_adjustment text;
CREATE TABLE IF NOT EXISTS style_outbox (
 run_id uuid REFERENCES schedule_runs(id) ON DELETE CASCADE, channel text NOT NULL,
 state text NOT NULL, sent_at timestamptz, PRIMARY KEY(run_id,channel)
);
CREATE TABLE IF NOT EXISTS lifecycle_notices (
 owner_id uuid REFERENCES users(id) ON DELETE CASCADE, record_id text, due_date date,
 PRIMARY KEY(owner_id,record_id,due_date)
);
CREATE OR REPLACE FUNCTION invalidate_style(account uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 UPDATE memory_bindings SET generation=generation+1, deletion_generation=deletion_generation+1,cleanup_pending=true WHERE owner_id=account;
 UPDATE memory_reviews SET state='withdrawn', proof=NULL WHERE owner_id=account;
 UPDATE dream_jobs SET status='failed' WHERE owner_id=account AND status IN ('queued','checked','promoted');
 DELETE FROM style_artifacts WHERE owner_id=account;
 UPDATE style_schedules SET revision=revision+1 WHERE owner_id=account;
 UPDATE schedule_runs SET result=NULL,status=CASE WHEN status IN ('pending','generating') THEN 'withdrawn' ELSE status END WHERE owner_id=account;
 UPDATE idempotency_records SET response='{"status":"withdrawn"}',status_code=410 WHERE owner_id=account AND (route LIKE '%/reports%' OR route LIKE '%/profile%' OR route LIKE '%/wear-feedback%' OR route LIKE '%/memory-reviews%');
 UPDATE style_outbox o SET state='withdrawn' FROM schedule_runs r WHERE r.id=o.run_id AND r.owner_id=account AND o.state='pending';
END $$;
CREATE OR REPLACE FUNCTION withdraw_style() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM invalidate_style(OLD.owner_id);
 RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER feedback_revocation AFTER UPDATE ON wear_feedback FOR EACH ROW
 WHEN ((OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL) OR (OLD.consent_to_memory AND NOT NEW.consent_to_memory)) EXECUTE FUNCTION withdraw_style();
CREATE OR REPLACE TRIGGER session_revocation AFTER UPDATE ON agent_sessions FOR EACH ROW
 WHEN ((OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL) OR (OLD.review_allowed AND NOT NEW.review_allowed)) EXECUTE FUNCTION withdraw_style();
CREATE TABLE IF NOT EXISTS muse_arch_identity (
 arch_id text PRIMARY KEY CHECK(arch_id='arch-a'),
 task_namespace text NOT NULL CHECK(task_namespace='muse-arch-a')
);
INSERT INTO muse_arch_identity VALUES ('arch-a','muse-arch-a') ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS users (
 id uuid PRIMARY KEY, identity_subject text NOT NULL UNIQUE, display_name text NOT NULL DEFAULT '开发用户', timezone text NOT NULL DEFAULT 'Asia/Shanghai', deleting boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS auth_sessions (
 id text PRIMARY KEY, owner_id uuid NOT NULL REFERENCES users(id), csrf_token text NOT NULL, expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS media_assets (
 id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES users(id), kind text NOT NULL CHECK(kind IN ('garment','person','tryon_result')), object_key text NOT NULL UNIQUE, mime text NOT NULL, bytes bigint NOT NULL, sha256 text, upload_sha256 text, status text NOT NULL CHECK(status IN ('uploading','ready','deleting','deleted')), expires_at timestamptz, retained boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS media_owner_idx ON media_assets(owner_id,status);
CREATE TABLE IF NOT EXISTS garments (
 id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES users(id), name text NOT NULL, category text NOT NULL CHECK(category IN ('coat','top','bottom','shoes','bag')), color text, material text, garment_kind text, image_asset_id uuid NOT NULL REFERENCES media_assets(id), measurements jsonb NOT NULL DEFAULT '{}', source text NOT NULL, revision integer NOT NULL DEFAULT 0, deleted_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS garments_owner_idx ON garments(owner_id,id) WHERE deleted_at IS NULL;
ALTER TABLE garments ADD COLUMN IF NOT EXISTS availability text NOT NULL DEFAULT 'available'
 CHECK(availability IN ('available','laundry','loaned','resale','unavailable'));

-- Phase 1. I0 creates look_versions and turn_replies in the same migration.
CREATE TABLE IF NOT EXISTS a_conversations (
 id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES users(id), sample boolean NOT NULL,
 context jsonb NOT NULL DEFAULT '{}', seq integer NOT NULL DEFAULT 0,
 UNIQUE(owner_id,sample), UNIQUE(owner_id,id)
);
CREATE TABLE IF NOT EXISTS a_snapshots (
 owner_id uuid NOT NULL REFERENCES users(id), id text NOT NULL, data jsonb NOT NULL,
 PRIMARY KEY(owner_id,id)
);
CREATE TABLE IF NOT EXISTS a_turn_inputs (
 owner_id uuid NOT NULL, conversation_id uuid NOT NULL, turn_id uuid NOT NULL,
 prompt text NOT NULL, visual_index_map jsonb NOT NULL, PRIMARY KEY(owner_id,turn_id),
 FOREIGN KEY(owner_id,conversation_id) REFERENCES a_conversations(owner_id,id)
);
CREATE TABLE IF NOT EXISTS a_plans (
 owner_id uuid NOT NULL REFERENCES users(id), day date NOT NULL, version_id uuid NOT NULL, sample boolean NOT NULL,
 PRIMARY KEY(owner_id,day,sample)
);
CREATE TABLE IF NOT EXISTS a_documents (
 kind text NOT NULL, id uuid NOT NULL, owner_id uuid NOT NULL REFERENCES users(id),
 data jsonb NOT NULL, PRIMARY KEY(kind,id)
);
CREATE TABLE IF NOT EXISTS a_ledger (
 id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES users(id), kind text NOT NULL,
 ref uuid NOT NULL, amount_minor integer NOT NULL DEFAULT 0, units integer NOT NULL DEFAULT 0,
 occurred_at timestamptz NOT NULL DEFAULT now(), UNIQUE(owner_id,kind,ref)
);
CREATE TABLE IF NOT EXISTS outfit_drafts (
 id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES users(id), scene text NOT NULL CHECK(scene IN ('daily','weekend','meeting')), revision integer NOT NULL DEFAULT 0, slots jsonb NOT NULL DEFAULT '{}', canvas_layout jsonb NOT NULL DEFAULT '{}', updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(owner_id,scene)
);
CREATE TABLE IF NOT EXISTS outfit_versions (
 id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES users(id), draft_id uuid NOT NULL, source_revision integer NOT NULL, snapshot jsonb NOT NULL, worn_date date, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS tasks (
 id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES users(id), type text NOT NULL, status text NOT NULL DEFAULT 'queued', stage text, progress integer, input_snapshot jsonb NOT NULL, result jsonb, candidate jsonb, error jsonb, question text, cancel_requested_at timestamptz, last_event_seq integer NOT NULL DEFAULT 0, lease_until timestamptz, lease_token uuid, attempt integer NOT NULL DEFAULT 0, next_run_at timestamptz NOT NULL DEFAULT now(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS task_queue_idx ON tasks(next_run_at,created_at) WHERE status IN ('queued','running','waiting_tools');
CREATE INDEX IF NOT EXISTS task_owner_idx ON tasks(owner_id,id);
CREATE TABLE IF NOT EXISTS task_events (task_id uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE, seq integer NOT NULL, type text NOT NULL, payload jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(task_id,seq));
CREATE TABLE IF NOT EXISTS idempotency_records (owner_id uuid NOT NULL REFERENCES users(id), route text NOT NULL, key text NOT NULL, request_hash text NOT NULL, response jsonb NOT NULL, status_code integer NOT NULL, expires_at timestamptz NOT NULL DEFAULT now()+interval '24 hours', PRIMARY KEY(owner_id,route,key));
CREATE TABLE IF NOT EXISTS agent_sessions (task_id uuid PRIMARY KEY REFERENCES tasks(id), owner_id uuid NOT NULL REFERENCES users(id), qoder_session_id text NOT NULL UNIQUE, agent_version integer NOT NULL, memory_store_id text, cursor text, turn integer NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS agent_events (session_id text NOT NULL, event_id text NOT NULL, payload jsonb NOT NULL, processed_at timestamptz, received_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(session_id,event_id));
CREATE TABLE IF NOT EXISTS tool_calls (session_id text NOT NULL, call_event_id text NOT NULL, owner_id uuid NOT NULL, name text NOT NULL, input jsonb NOT NULL, result jsonb, is_error boolean NOT NULL DEFAULT false, state text NOT NULL DEFAULT 'claimed', lease_token uuid, PRIMARY KEY(session_id,call_event_id));
CREATE TABLE IF NOT EXISTS provider_operations (id uuid PRIMARY KEY, task_id uuid REFERENCES tasks(id), owner_id uuid NOT NULL REFERENCES users(id), provider text NOT NULL, operation_key text NOT NULL UNIQUE, kind text NOT NULL, state text NOT NULL DEFAULT 'pending', input jsonb NOT NULL DEFAULT '{}', output jsonb, error jsonb, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS usage_ledger (operation_id text PRIMARY KEY, owner_id uuid NOT NULL, task_id uuid NOT NULL, provider text NOT NULL, reserved numeric NOT NULL DEFAULT 1, settled numeric, unit text NOT NULL, state text NOT NULL DEFAULT 'reserved');
CREATE TABLE IF NOT EXISTS preferences (owner_id uuid PRIMARY KEY REFERENCES users(id), revision integer NOT NULL DEFAULT 0, data jsonb NOT NULL DEFAULT '{"preferred_styles":[],"fit_preference":"unspecified","disliked_colors":[],"notes":""}', updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS wear_feedback (id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES users(id), outfit_version_id uuid NOT NULL, actually_worn boolean NOT NULL, fit_by_part jsonb NOT NULL DEFAULT '{}', comment text, consent_to_memory boolean NOT NULL, seq bigserial UNIQUE, deleted_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS memory_bindings (owner_id uuid PRIMARY KEY REFERENCES users(id), workspace_key text NOT NULL DEFAULT 'default', active_store_id text NOT NULL, generation integer NOT NULL DEFAULT 0, last_feedback_seq bigint NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS memory_sync_jobs (id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES users(id), resource_key text NOT NULL, generation integer NOT NULL, state text NOT NULL DEFAULT 'queued', error jsonb, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(owner_id,resource_key,generation));
CREATE TABLE IF NOT EXISTS dream_jobs (id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES users(id), input_store_id text NOT NULL, input_generation integer NOT NULL, feedback_watermark bigint NOT NULL, session_ids jsonb NOT NULL, provider_id text, status text NOT NULL DEFAULT 'queued', output_store_id text, error jsonb, created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE garments ADD COLUMN IF NOT EXISTS garment_kind text;
ALTER TABLE tool_calls ADD COLUMN IF NOT EXISTS saved_at timestamptz NOT NULL DEFAULT clock_timestamp();
ALTER TABLE tool_calls ADD COLUMN IF NOT EXISTS source_task_id uuid REFERENCES tasks(id);

CREATE TABLE IF NOT EXISTS inspiration_cache (
 cache_key text PRIMARY KEY, data jsonb, expires_at timestamptz, pending_task_id uuid,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS inspiration_usage (
 month text PRIMARY KEY, search_count integer NOT NULL DEFAULT 0, note_count integer NOT NULL DEFAULT 0
);
ALTER TABLE inspiration_usage ADD COLUMN IF NOT EXISTS taobao_search_count integer NOT NULL DEFAULT 0;

-- WO-08 P: shared JustOneAPI ledger uses provider_operations, usage_ledger and inspiration_cache.
CREATE TABLE IF NOT EXISTS discovery_stories (id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, media_id uuid NOT NULL REFERENCES media_assets(id) ON DELETE CASCADE, grant_data jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS discovery_saves (owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, section text NOT NULL, ref text NOT NULL, story_id uuid REFERENCES discovery_stories(id) ON DELETE CASCADE, snapshot jsonb NOT NULL, PRIMARY KEY(owner_id,section,ref));
ALTER TABLE discovery_saves ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
-- WO-08 T: only private owner data, never camera frames or live credentials.
CREATE TABLE IF NOT EXISTS a_fit_profiles (
 owner_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, data jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS a_visits (
 owner_id uuid REFERENCES users(id) ON DELETE CASCADE, snapshot_id text NOT NULL, data jsonb NOT NULL, PRIMARY KEY(owner_id,snapshot_id)
);
CREATE TABLE IF NOT EXISTS a_circulation (
 owner_id uuid REFERENCES users(id) ON DELETE CASCADE, garment_id uuid REFERENCES garments(id) ON DELETE CASCADE,
 data jsonb NOT NULL, PRIMARY KEY(owner_id,garment_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS a_loan_id ON a_circulation(owner_id,(data->>'loanId'));
CREATE TABLE IF NOT EXISTS a_ownership (
 owner_id uuid REFERENCES users(id) ON DELETE CASCADE, snapshot_id text NOT NULL, garment_id uuid REFERENCES garments(id) ON DELETE CASCADE,
 PRIMARY KEY(owner_id,snapshot_id)
);
-- WO-08 R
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
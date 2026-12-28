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
ALTER TABLE tool_calls ADD COLUMN IF NOT EXISTS source_task_id uuid REFERENCES tasks(id);

CREATE TABLE IF NOT EXISTS inspiration_cache (
 cache_key text PRIMARY KEY, data jsonb, expires_at timestamptz, pending_task_id uuid,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS inspiration_usage (
 month text PRIMARY KEY, search_count integer NOT NULL DEFAULT 0, note_count integer NOT NULL DEFAULT 0
);
ALTER TABLE inspiration_usage ADD COLUMN IF NOT EXISTS taobao_search_count integer NOT NULL DEFAULT 0;

-- MUSE 2.0. Keep existing rows, drafts and queue leases intact.
ALTER TABLE garments
 ADD COLUMN IF NOT EXISTS lifecycle_state text NOT NULL DEFAULT 'active',
 ADD COLUMN IF NOT EXISTS wear_count integer NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS last_worn_at timestamptz,
 ADD COLUMN IF NOT EXISTS brand text,
 ADD COLUMN IF NOT EXISTS style_code text,
 ADD COLUMN IF NOT EXISTS label_size text,
 ADD COLUMN IF NOT EXISTS fit_notes text,
 ADD COLUMN IF NOT EXISTS wash_notes text,
 ADD COLUMN IF NOT EXISTS purchase_price_fen integer,
 ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'CNY',
 ADD COLUMN IF NOT EXISTS care_alert text,
 ADD COLUMN IF NOT EXISTS care_progress jsonb,
 ADD COLUMN IF NOT EXISTS tags jsonb NOT NULL DEFAULT '[]',
 ADD COLUMN IF NOT EXISTS is_reference_garment boolean NOT NULL DEFAULT false;
ALTER TABLE tasks
 ADD COLUMN IF NOT EXISTS confirmation_required boolean NOT NULL DEFAULT false,
 ADD COLUMN IF NOT EXISTS confirmed_at timestamptz,
 ADD COLUMN IF NOT EXISTS schedule_id uuid,
 ADD COLUMN IF NOT EXISTS cost_ledger jsonb,
 ADD COLUMN IF NOT EXISTS reply_envelope jsonb;
DO $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='media_assets'::regclass
   AND conname='media_assets_kind_check' AND pg_get_constraintdef(oid) LIKE '%size_chart%') THEN
   ALTER TABLE media_assets DROP CONSTRAINT IF EXISTS media_assets_kind_check;
   ALTER TABLE media_assets ADD CONSTRAINT media_assets_kind_check
     CHECK (kind IN ('garment','person','tryon_result','selfie','screenshot','size_chart','schedule'));
 END IF;
END $$;

CREATE TABLE IF NOT EXISTS saved_items (
 id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 bucket text NOT NULL, ref_id text NOT NULL, snapshot jsonb NOT NULL DEFAULT '{}',
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(owner_id,bucket,ref_id)
);
CREATE TABLE IF NOT EXISTS product_snapshots (
 id text PRIMARY KEY, owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 platform text NOT NULL, external_id text NOT NULL, data jsonb NOT NULL,
 queried_at timestamptz NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(owner_id,platform,external_id)
);
CREATE TABLE IF NOT EXISTS conversations (
 id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 title text NOT NULL, seq integer NOT NULL DEFAULT 0,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(owner_id,id)
);
CREATE TABLE IF NOT EXISTS conversation_turns (
 id uuid PRIMARY KEY, conversation_id uuid NOT NULL, owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 seq integer NOT NULL, role text NOT NULL, request jsonb, reply_envelope jsonb, task_id uuid,
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(conversation_id,seq),
 FOREIGN KEY(owner_id,conversation_id) REFERENCES conversations(owner_id,id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS looks (
 id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 scene text NOT NULL, tier text NOT NULL, title text NOT NULL, current_revision integer NOT NULL DEFAULT 1,
 data jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(owner_id,id)
);
CREATE TABLE IF NOT EXISTS look_versions (
 id uuid PRIMARY KEY, look_id uuid NOT NULL, owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 revision integer NOT NULL, parent_revision integer, data jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(look_id,revision), FOREIGN KEY(owner_id,look_id) REFERENCES looks(owner_id,id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS tryon_sessions (
 id text PRIMARY KEY, owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 provider text NOT NULL, capability text NOT NULL, execution_mode text NOT NULL, status text NOT NULL,
 data jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(), released_at timestamptz
);
CREATE TABLE IF NOT EXISTS fit_profiles (
 id uuid PRIMARY KEY, owner_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
 revision integer NOT NULL DEFAULT 0, body_measurements jsonb NOT NULL DEFAULT '{}',
 fit_preference text NOT NULL DEFAULT 'unspecified', reference_garments jsonb NOT NULL DEFAULT '[]',
 fit_feedback jsonb NOT NULL DEFAULT '[]', updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS style_profiles (
 id uuid PRIMARY KEY, owner_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
 revision integer NOT NULL DEFAULT 0, base_profile jsonb NOT NULL DEFAULT '{}',
 style_dna jsonb NOT NULL DEFAULT '[]', representative_palette jsonb NOT NULL DEFAULT '[]',
 signature_garments jsonb NOT NULL DEFAULT '[]', common_formulas jsonb NOT NULL DEFAULT '[]',
 growth_plan jsonb, last_dream_at timestamptz, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS memory_entries (
 id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 layer text NOT NULL, kind text NOT NULL, scope text NOT NULL, status text NOT NULL, statement text NOT NULL,
 evidence_refs jsonb NOT NULL DEFAULT '[]', confidence numeric, observed_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz, revoked_at timestamptz, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS memory_owner_idx ON memory_entries(owner_id,observed_at);
CREATE TABLE IF NOT EXISTS dream_reviews (
 id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 task_id uuid NOT NULL, scope text NOT NULL, status text NOT NULL, result jsonb,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS schedules (
 id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 kind text NOT NULL, title text NOT NULL, goal text NOT NULL, cadence_label text, cron_or_rule text NOT NULL,
 timezone text NOT NULL, budget_cap_fen integer, constraints jsonb NOT NULL DEFAULT '[]',
 channel text NOT NULL DEFAULT 'in_app', paused boolean NOT NULL DEFAULT false, revision integer NOT NULL DEFAULT 0,
 next_run_at timestamptz, last_run_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(owner_id,id)
);
CREATE INDEX IF NOT EXISTS schedules_due_idx ON schedules(next_run_at) WHERE NOT paused;
CREATE TABLE IF NOT EXISTS schedule_runs (
 id uuid PRIMARY KEY, schedule_id uuid NOT NULL, owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 task_id uuid, status text NOT NULL, summary text NOT NULL, result jsonb, created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(owner_id,schedule_id) REFERENCES schedules(owner_id,id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS schedule_history_idx ON schedule_runs(owner_id,schedule_id,created_at);

-- Provider cache keys include scope. The monthly quota bucket spans owners.
CREATE TABLE IF NOT EXISTS justoneapi_cache (
 key text PRIMARY KEY, payload jsonb NOT NULL, expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS justoneapi_usage (bucket text PRIMARY KEY, used bigint NOT NULL);

ALTER TABLE schedules ADD COLUMN IF NOT EXISTS confirmed_at timestamptz;
ALTER TABLE schedules ADD COLUMN IF NOT EXISTS ends_at timestamptz;
ALTER TABLE schedule_runs ADD COLUMN IF NOT EXISTS scheduled_for timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS schedule_runs_due_once ON schedule_runs(schedule_id,scheduled_for);

CREATE TABLE IF NOT EXISTS style_adoptions (
 id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 look_id uuid NOT NULL, look_revision integer NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS style_adoptions_window ON style_adoptions(owner_id,created_at);

ALTER TABLE dream_reviews ADD COLUMN IF NOT EXISTS history_state jsonb;
ALTER TABLE dream_jobs ADD COLUMN IF NOT EXISTS review_id uuid REFERENCES dream_reviews(id) ON DELETE SET NULL;
CREATE TABLE IF NOT EXISTS dream_history_coverage (
 owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 session_id text NOT NULL, event_watermark text, status text NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(owner_id,session_id)
);
CREATE TABLE IF NOT EXISTS dream_review_sessions (
 review_id uuid NOT NULL REFERENCES dream_reviews(id) ON DELETE CASCADE,
 session_id text NOT NULL, status text NOT NULL, event_watermark text,
 PRIMARY KEY(review_id,session_id)
);
CREATE INDEX IF NOT EXISTS agent_sessions_owner_task ON agent_sessions(owner_id,task_id);

ALTER TABLE schedules ADD COLUMN IF NOT EXISTS run_limit integer CHECK (run_limit BETWEEN 1 AND 366);
CREATE TABLE IF NOT EXISTS forward_schedule_links (
 schedule_id uuid PRIMARY KEY, owner_id uuid NOT NULL, remote_id text UNIQUE,
 identity_id text NOT NULL, template_id text NOT NULL, environment_id text NOT NULL,
 revision integer NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(owner_id,schedule_id) REFERENCES schedules(owner_id,id) ON DELETE CASCADE
);
ALTER TABLE fit_profiles ADD COLUMN IF NOT EXISTS previous_body_measurements jsonb;
ALTER TABLE outfit_drafts ADD COLUMN IF NOT EXISTS automatic_swaps jsonb NOT NULL DEFAULT '{}';

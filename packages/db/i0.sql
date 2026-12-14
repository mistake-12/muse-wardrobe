-- Additive, replay-safe. No provider credentials or video frames.
CREATE TABLE IF NOT EXISTS look_versions (
 id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES users(id), look_id uuid NOT NULL,
 revision integer NOT NULL CHECK (revision > 0), parent_id uuid, scene text NOT NULL,
 constraints jsonb NOT NULL, locked_slots text[] NOT NULL, slots jsonb NOT NULL,
 evidence_refs text[] NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(owner_id,look_id,revision), UNIQUE(owner_id,id), UNIQUE(owner_id,look_id,id),
 FOREIGN KEY(owner_id,look_id,parent_id) REFERENCES look_versions(owner_id,look_id,id),
 CHECK(jsonb_typeof(slots)='object' AND slots ?& locked_slots)
);
CREATE TABLE IF NOT EXISTS turn_replies (
 id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES users(id), conversation_id uuid NOT NULL,
 turn_id uuid NOT NULL, seq bigint NOT NULL CHECK(seq>=0), reply jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(owner_id,conversation_id,seq),
 UNIQUE(owner_id,turn_id), CHECK((reply->>'schemaVersion') IS NOT DISTINCT FROM '1')
);
CREATE TABLE IF NOT EXISTS realtime_mock_sessions (
 id uuid PRIMARY KEY, owner_id uuid NOT NULL, look_version_id uuid NOT NULL,
 expires_at timestamptz NOT NULL, closed_at timestamptz,
 FOREIGN KEY(owner_id,look_version_id) REFERENCES look_versions(owner_id,id)
);

CREATE TABLE IF NOT EXISTS accounts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 subject text NOT NULL UNIQUE,
 email text NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
 digest bytea PRIMARY KEY,
 owner uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires_at);

-- An immutable history. The composite key makes matching a revision atomic.
CREATE TABLE IF NOT EXISTS project_versions (
 owner uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 project_id text NOT NULL,
 revision bigint NOT NULL CHECK (revision > 0),
 mutation text NOT NULL,
 document jsonb NOT NULL,
 saved_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(owner,project_id,revision),
 UNIQUE(owner,project_id,mutation)
);

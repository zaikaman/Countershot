-- Countershot foundation schema (version 1)

CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS owners (
  id TEXT PRIMARY KEY,
  role TEXT NOT NULL CHECK (role IN ('a', 'b')),
  username TEXT UNIQUE NOT NULL,
  display_label TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  kdf_params TEXT NOT NULL,
  credential_version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  rotated_at TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
  origin TEXT NOT NULL,
  csrf_token TEXT NOT NULL,
  issued_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  idle_expires_at TEXT NOT NULL,
  absolute_expires_at TEXT NOT NULL,
  credential_version INTEGER NOT NULL,
  revoked_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_sessions_owner ON sessions(owner_id);

CREATE TABLE IF NOT EXISTS audit_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  occurred_at TEXT NOT NULL,
  actor_class TEXT NOT NULL,
  resource_alias TEXT,
  action TEXT NOT NULL,
  trigger_kind TEXT NOT NULL,
  outcome TEXT NOT NULL,
  safe_reason TEXT,
  terminal INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_audit_terminal_time ON audit_history(terminal, occurred_at);

CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  op_key TEXT UNIQUE NOT NULL,
  kind TEXT NOT NULL,
  scope_alias TEXT,
  priority INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('queued', 'leased', 'completed', 'paused', 'failed_permanent', 'cancelled')),
  attempt INTEGER NOT NULL DEFAULT 0,
  max_retries INTEGER NOT NULL DEFAULT 2,
  lease_owner TEXT,
  lease_expires_at TEXT,
  next_run_at TEXT NOT NULL,
  last_safe_error TEXT,
  resume_state_json TEXT,
  terminal_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_jobs_claim ON jobs(status, priority DESC, next_run_at);
CREATE INDEX IF NOT EXISTS idx_jobs_scope ON jobs(scope_alias);

CREATE TABLE IF NOT EXISTS event_sequences (
  stream_key TEXT PRIMARY KEY,
  next_seq INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS outbox_events (
  event_id TEXT PRIMARY KEY,
  operation_id TEXT NOT NULL,
  sender TEXT NOT NULL,
  audience TEXT NOT NULL,
  pair_alias TEXT,
  pair_revision INTEGER,
  wish_alias TEXT,
  wish_revision INTEGER,
  resource_revision INTEGER NOT NULL,
  sequence INTEGER NOT NULL,
  kind TEXT NOT NULL,
  expiry TEXT,
  payload_json TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('pending', 'acked', 'superseded', 'failed')),
  created_at TEXT NOT NULL,
  acked_at TEXT,
  UNIQUE (sender, audience, pair_alias, sequence)
);

CREATE INDEX IF NOT EXISTS idx_outbox_state ON outbox_events(state, created_at);

CREATE TABLE IF NOT EXISTS event_receipts (
  sender TEXT NOT NULL,
  event_id TEXT NOT NULL,
  audience TEXT NOT NULL,
  stream_key TEXT NOT NULL,
  sequence INTEGER NOT NULL,
  resource_revision INTEGER NOT NULL,
  kind TEXT NOT NULL,
  applied_status TEXT NOT NULL,
  applied_at TEXT NOT NULL,
  PRIMARY KEY (sender, event_id)
);

CREATE INDEX IF NOT EXISTS idx_receipts_stream ON event_receipts(stream_key, sequence);

CREATE TABLE IF NOT EXISTS terminal_scopes (
  scope_key TEXT PRIMARY KEY,
  terminal_kind TEXT NOT NULL,
  resource_revision INTEGER NOT NULL,
  closed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cleanup_obligations (
  id TEXT PRIMARY KEY,
  cause TEXT NOT NULL,
  scope_key TEXT NOT NULL,
  target_service TEXT NOT NULL,
  target_ref TEXT NOT NULL,
  trigger_at TEXT NOT NULL,
  due_at TEXT NOT NULL,
  attempt INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('pending', 'overdue', 'verified')),
  last_error TEXT,
  verified_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_cleanup_status ON cleanup_obligations(status, due_at);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  actor TEXT NOT NULL,
  route TEXT NOT NULL,
  idem_key TEXT NOT NULL,
  body_hash TEXT NOT NULL,
  status_code INTEGER,
  response_json TEXT,
  resource_ref TEXT,
  created_at TEXT NOT NULL,
  completed_at TEXT,
  PRIMARY KEY (actor, route, idem_key)
);

CREATE TABLE IF NOT EXISTS operations (
  operation_id TEXT PRIMARY KEY,
  owner_id TEXT,
  session_hash TEXT,
  resource_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  state TEXT NOT NULL,
  retry_after_ms INTEGER NOT NULL DEFAULT 250,
  result_json TEXT,
  error_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_operations_owner ON operations(owner_id, session_hash);

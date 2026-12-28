-- Countershot schema (version 4)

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
  content_digest TEXT,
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

-- US1 records (T058-T060)

CREATE TABLE IF NOT EXISTS invitations (
  invitation_hash TEXT PRIMARY KEY,
  intended_role TEXT NOT NULL CHECK (intended_role IN ('a', 'b')),
  pair_alias TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  consumed_at TEXT
);

CREATE TABLE IF NOT EXISTS pairs (
  pair_alias TEXT PRIMARY KEY,
  scope_revision INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL CHECK (status IN ('pending', 'active', 'withdrawn', 'expired')),
  purpose TEXT NOT NULL DEFAULT 'moment_match',
  disclosure_version TEXT NOT NULL,
  a_collection_alias TEXT,
  b_collection_alias TEXT,
  a_consented_at TEXT,
  b_consented_at TEXT,
  a_accepted_rev INTEGER,
  b_accepted_rev INTEGER,
  feature_processing_consent INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  withdrawn_at TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS collections (
  collection_alias TEXT PRIMARY KEY,
  owner_role TEXT NOT NULL CHECK (owner_role IN ('a', 'b')),
  pair_alias TEXT,
  disclosure_version TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'withdrawn')),
  opted_in_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS recording_versions (
  version_id TEXT PRIMARY KEY,
  recording_id TEXT NOT NULL,
  collection_alias TEXT NOT NULL,
  owner_role TEXT NOT NULL CHECK (owner_role IN ('a', 'b')),
  perspective_label TEXT NOT NULL,
  original_name_redacted TEXT NOT NULL,
  byte_size INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  duration_ms INTEGER NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  display_width INTEGER NOT NULL,
  display_height INTEGER NOT NULL,
  rotation_deg INTEGER NOT NULL,
  video_start_ms INTEGER NOT NULL,
  audio_start_ms INTEGER NOT NULL,
  private_path TEXT NOT NULL,
  is_current INTEGER NOT NULL DEFAULT 1,
  superseded_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_recordings_current ON recording_versions(owner_role, collection_alias, is_current);
CREATE INDEX IF NOT EXISTS idx_recordings_logical ON recording_versions(recording_id, is_current);

CREATE TABLE IF NOT EXISTS caption_tracks (
  version_id TEXT PRIMARY KEY REFERENCES recording_versions(version_id) ON DELETE CASCADE,
  cue_revision INTEGER NOT NULL DEFAULT 0,
  cues_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS wishes (
  wish_id TEXT PRIMARY KEY,
  pair_alias TEXT NOT NULL,
  pair_revision INTEGER NOT NULL,
  source_version_id TEXT NOT NULL,
  start_ms INTEGER NOT NULL,
  selected_ms INTEGER NOT NULL,
  end_ms INTEGER NOT NULL,
  confirmed_question TEXT NOT NULL,
  recipient_label TEXT NOT NULL,
  keep_looking INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL CHECK (state IN ('draft', 'searching', 'review', 'miss', 'needs_input', 'incomplete', 'waiting', 'ready', 'closed')),
  status_message TEXT NOT NULL,
  safe_action TEXT,
  scope_revision INTEGER NOT NULL DEFAULT 1,
  progress_revision INTEGER NOT NULL DEFAULT 1,
  attempts_used INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  deadline_at TEXT NOT NULL,
  next_check_at TEXT,
  query_alias TEXT,
  closed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS wish_instructions (
  wish_alias TEXT PRIMARY KEY,
  pair_alias TEXT NOT NULL,
  pair_revision INTEGER NOT NULL,
  wish_revision INTEGER NOT NULL,
  a_version_ref TEXT NOT NULL,
  length_ms INTEGER NOT NULL,
  instant_rel_ms INTEGER NOT NULL,
  confirmed_question TEXT NOT NULL,
  recipient_label TEXT NOT NULL,
  saved INTEGER NOT NULL DEFAULT 0,
  query_alias TEXT NOT NULL,
  attempt INTEGER NOT NULL DEFAULT 1,
  state TEXT NOT NULL CHECK (state IN ('searching', 'review', 'miss', 'needs_input', 'incomplete', 'closed')),
  deadline_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS candidates (
  candidate_id TEXT PRIMARY KEY,
  wish_alias TEXT NOT NULL,
  version_id TEXT NOT NULL,
  attempt INTEGER NOT NULL,
  shift_ms INTEGER NOT NULL,
  proposed_start_ms INTEGER NOT NULL,
  proposed_end_ms INTEGER NOT NULL,
  support_count INTEGER NOT NULL,
  weighted_score REAL NOT NULL,
  competing_score REAL NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ranked', 'pending_review', 'dismissed', 'expired')),
  dismissal_category TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (wish_alias, version_id)
);

CREATE TABLE IF NOT EXISTS reviews (
  review_id TEXT PRIMARY KEY,
  wish_alias TEXT NOT NULL,
  candidate_id TEXT NOT NULL REFERENCES candidates(candidate_id) ON DELETE CASCADE,
  version_id TEXT NOT NULL,
  recipient_label TEXT NOT NULL,
  question TEXT NOT NULL,
  perspective_label TEXT NOT NULL,
  proposed_start_ms INTEGER NOT NULL,
  proposed_end_ms INTEGER NOT NULL,
  instant_on_b_ms INTEGER NOT NULL,
  shift_ms INTEGER NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  state TEXT NOT NULL CHECK (state IN ('pending', 'approved', 'dismissed', 'declined', 'expired', 'invalidated')),
  deadline_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- At most one pending private review per wish across all retries.
CREATE UNIQUE INDEX IF NOT EXISTS idx_reviews_one_pending_per_wish
  ON reviews(wish_alias) WHERE state = 'pending';

CREATE TABLE IF NOT EXISTS local_queries (
  query_alias TEXT PRIMARY KEY,
  wish_id TEXT NOT NULL,
  attempt INTEGER NOT NULL,
  extractor_version TEXT NOT NULL,
  length_ms INTEGER NOT NULL,
  instant_rel_ms INTEGER NOT NULL,
  landmarks_json TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS local_feature_index (
  version_id TEXT PRIMARY KEY,
  collection_alias TEXT NOT NULL,
  extractor_version TEXT NOT NULL,
  landmarks_json TEXT NOT NULL,
  duration_ms INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS matcher_queries (
  query_alias TEXT PRIMARY KEY,
  pair_alias TEXT NOT NULL,
  pair_revision INTEGER NOT NULL,
  wish_alias TEXT NOT NULL,
  wish_revision INTEGER NOT NULL,
  saved INTEGER NOT NULL DEFAULT 0,
  attempt INTEGER NOT NULL,
  length_ms INTEGER NOT NULL,
  instant_rel_ms INTEGER NOT NULL,
  extractor_version TEXT NOT NULL,
  landmarks_json TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- Only a content digest and coordinates survive a comparison. Deleting the query removes its receipts.
CREATE TABLE IF NOT EXISTS matcher_pages (
  query_alias TEXT NOT NULL REFERENCES matcher_queries(query_alias) ON DELETE CASCADE,
  batch_index INTEGER NOT NULL,
  batch_total INTEGER NOT NULL,
  digest TEXT NOT NULL,
  PRIMARY KEY (query_alias, batch_index)
);

-- The proposal remains fixed. Every preview has its own terms, bytes and acknowledgment.
CREATE TABLE IF NOT EXISTS review_revisions (
  review_id TEXT NOT NULL REFERENCES reviews(review_id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  terms TEXT NOT NULL,
  file_path TEXT UNIQUE,
  state TEXT NOT NULL CHECK(state IN ('rendering','ready','failed','superseded')),
  digest TEXT,
  byte_count INTEGER,
  previewed_at TEXT,
  preview_session TEXT,
  decision TEXT,
  decided_at TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY(review_id, revision)
);

CREATE TABLE IF NOT EXISTS grants (
  alias TEXT PRIMARY KEY,
  wish_alias TEXT NOT NULL UNIQUE,
  review_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  review_revision INTEGER NOT NULL,
  terms TEXT,
  file_path TEXT,
  digest TEXT,
  byte_count INTEGER,
  approved_at TEXT NOT NULL,
  expiry TEXT NOT NULL,
  revoked_at TEXT,
  delivered_at TEXT
);

CREATE TABLE IF NOT EXISTS releases (
  wish_id TEXT PRIMARY KEY,
  alias TEXT NOT NULL UNIQUE,
  placement TEXT NOT NULL,
  expiry TEXT NOT NULL
);

-- Each new play ID starts at sequence one. Order competing starts separately.
CREATE TABLE IF NOT EXISTS play_start_orders (
  alias TEXT NOT NULL,
  session_ref TEXT NOT NULL,
  generation INTEGER NOT NULL,
  PRIMARY KEY(alias, session_ref)
);

-- Retire previous play IDs instead of allowing a replayed start to take over.
CREATE TABLE IF NOT EXISTS play_sessions (
  alias TEXT NOT NULL,
  session_ref TEXT NOT NULL,
  play_id TEXT PRIMARY KEY,
  revision INTEGER NOT NULL,
  sequence INTEGER NOT NULL,
  valid_until INTEGER NOT NULL,
  retired INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS one_play ON play_sessions(alias, session_ref) WHERE retired=0;

CREATE TABLE IF NOT EXISTS cleanup_breaches (
  obligation_id TEXT PRIMARY KEY,
  due_at TEXT NOT NULL,
  detected_at TEXT NOT NULL
);

-- Re-ranking after a dismissal uses a separate page set on the same live query.
CREATE TABLE IF NOT EXISTS rerank_pages (
  query_alias TEXT NOT NULL REFERENCES matcher_queries(query_alias) ON DELETE CASCADE,
  generation INTEGER NOT NULL,
  batch_index INTEGER NOT NULL,
  batch_total INTEGER NOT NULL,
  digest TEXT NOT NULL,
  PRIMARY KEY(query_alias,generation,batch_index)
);

CREATE TABLE IF NOT EXISTS preview_reads (
  review_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  session_hash TEXT NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE,
  digest TEXT NOT NULL,
  received INTEGER NOT NULL,
  PRIMARY KEY(review_id,revision,session_hash),
  FOREIGN KEY(review_id,revision) REFERENCES review_revisions(review_id,revision) ON DELETE CASCADE
);

-- Follow-up uses scope revisions for permission and separate counters for progress.
CREATE TABLE IF NOT EXISTS enrollment (
 wish TEXT PRIMARY KEY, revision INTEGER NOT NULL, stage TEXT NOT NULL,
 original_deadline TEXT NOT NULL, deadline TEXT NOT NULL, operation TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS check_history (
 id TEXT PRIMARY KEY, wish TEXT NOT NULL, trigger TEXT NOT NULL, outcome TEXT NOT NULL, at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS wish_checks ON check_history(wish,at);
CREATE TABLE IF NOT EXISTS box_bindings (
 pair TEXT PRIMARY KEY, account TEXT NOT NULL, folder TEXT NOT NULL, gateway TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS scans (
 id TEXT PRIMARY KEY REFERENCES jobs(id), pair TEXT NOT NULL, revision INTEGER NOT NULL,
 trigger TEXT NOT NULL, due TEXT NOT NULL, started TEXT, finished TEXT,
 marker TEXT, listed INTEGER NOT NULL DEFAULT 0, corpus INTEGER,
 requested_wish TEXT
);
CREATE TABLE IF NOT EXISTS scan_markers (
 scan TEXT NOT NULL, marker TEXT NOT NULL, PRIMARY KEY(scan,marker)
);
CREATE UNIQUE INDEX IF NOT EXISTS one_running_scan ON scans(pair) WHERE finished IS NULL;
CREATE TABLE IF NOT EXISTS observations (
 id TEXT PRIMARY KEY, pair TEXT NOT NULL, account TEXT NOT NULL, folder TEXT NOT NULL,
 item TEXT NOT NULL, version TEXT NOT NULL, extractor TEXT NOT NULL, size INTEGER NOT NULL,
 seen TEXT NOT NULL, outcome TEXT NOT NULL, local_version TEXT UNIQUE, failure TEXT,
 UNIQUE(pair,account,folder,item,version,extractor)
);
CREATE INDEX IF NOT EXISTS active_inventory ON observations(pair,outcome);
CREATE TABLE IF NOT EXISTS corpora (
 revision INTEGER PRIMARY KEY, pair TEXT NOT NULL, snapshot TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS search_effects (
 wish TEXT NOT NULL, revision INTEGER NOT NULL, attempt INTEGER NOT NULL, corpus INTEGER NOT NULL,
 outcome TEXT NOT NULL, PRIMARY KEY(wish,revision,attempt,corpus)
);
CREATE TABLE IF NOT EXISTS manual_checks (operation TEXT PRIMARY KEY,wish TEXT NOT NULL,revision INTEGER NOT NULL,scan TEXT);


CREATE TABLE IF NOT EXISTS model_decisions (
 id TEXT PRIMARY KEY,wish TEXT NOT NULL,revision INTEGER NOT NULL,decision TEXT NOT NULL,
 outcome TEXT NOT NULL,action TEXT,created_at TEXT NOT NULL,evidence_digest TEXT,
 UNIQUE(wish,revision,decision)
);
CREATE TABLE IF NOT EXISTS scan_results (
 scan TEXT NOT NULL,wish TEXT NOT NULL,corpus INTEGER NOT NULL,PRIMARY KEY(scan,wish,corpus)
);

-- Only B resolves a random search namespace or document ID to local recordings.
CREATE TABLE IF NOT EXISTS search_generations (
 id TEXT PRIMARY KEY, pair TEXT NOT NULL, revision INTEGER NOT NULL, collection TEXT NOT NULL,
 binding TEXT NOT NULL, projection TEXT NOT NULL, corpus INTEGER NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('preparing','searchable','retired')),
 verified_at TEXT, retired_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS one_search_scope ON search_generations(pair) WHERE retired_at IS NULL;
CREATE TABLE IF NOT EXISTS search_windows (
 id TEXT PRIMARY KEY, generation TEXT NOT NULL REFERENCES search_generations(id),
 version TEXT NOT NULL, start_ms INTEGER NOT NULL, end_ms INTEGER NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('pending','sent','visible','insufficient','retired','deleted')),
 lsn TEXT, writing TEXT, removal TEXT,
 UNIQUE(generation,version,start_ms,end_ms)
);
CREATE INDEX IF NOT EXISTS active_windows ON search_windows(generation,state);
CREATE TABLE IF NOT EXISTS retrieval_attempts (
 id INTEGER PRIMARY KEY, wish TEXT NOT NULL, revision INTEGER NOT NULL, attempt INTEGER NOT NULL,
 corpus INTEGER NOT NULL, generation TEXT NOT NULL, ranking TEXT NOT NULL,
 first_hits TEXT NOT NULL, expanded INTEGER NOT NULL, expanded_hits TEXT,
 evidence TEXT NOT NULL, outcome TEXT NOT NULL, at TEXT NOT NULL
);
CREATE TRIGGER IF NOT EXISTS immutable_retrieval_attempt BEFORE UPDATE ON retrieval_attempts
BEGIN
 SELECT RAISE(ABORT,'Retrieval attempts are immutable');
END;
-- Evaluation reads this local projection of ranks and bounds. No query vectors.
CREATE VIEW IF NOT EXISTS retrieval_evaluation AS
 SELECT a.id,a.wish,a.revision,a.attempt,a.corpus,a.ranking,a.outcome,a.evidence,
   h.key+1 rank,w.version,w.start_ms,w.end_ms,'initial' pass
 FROM retrieval_attempts a JOIN json_each(a.first_hits) h
 JOIN search_windows w ON w.generation=a.generation AND w.id=h.value
 UNION ALL
 SELECT a.id,a.wish,a.revision,a.attempt,a.corpus,a.ranking,a.outcome,a.evidence,
   h.key+1,w.version,w.start_ms,w.end_ms,'expanded'
 FROM retrieval_attempts a JOIN json_each(a.expanded_hits) h
 JOIN search_windows w ON w.generation=a.generation AND w.id=h.value;

-- One immutable offer per save. Receiving a film fixes its digest exactly once.
CREATE TABLE IF NOT EXISTS saves (
 id TEXT PRIMARY KEY, wish TEXT NOT NULL, terms TEXT NOT NULL, destination TEXT,
 state TEXT NOT NULL, expiry INTEGER NOT NULL, digest TEXT, bytes INTEGER,
 preview_session TEXT, acknowledged TEXT, decision TEXT, decided_at TEXT, actor TEXT,
 transfer_id TEXT UNIQUE, transfer_at TEXT, dispatch_at INTEGER, receipt TEXT,
 closed_at INTEGER, notified TEXT, retries INTEGER NOT NULL DEFAULT 0, retry_at INTEGER,
 CHECK ((digest IS NULL) = (bytes IS NULL))
);
CREATE INDEX IF NOT EXISTS saves_wish ON saves(wish);
CREATE UNIQUE INDEX IF NOT EXISTS one_offer ON saves(wish) WHERE closed_at IS NULL AND dispatch_at IS NULL;
CREATE TRIGGER IF NOT EXISTS fixed_save BEFORE UPDATE ON saves
 WHEN NEW.terms != OLD.terms OR NEW.id != OLD.id OR NEW.wish != OLD.wish OR NEW.expiry != OLD.expiry
 OR NEW.destination IS NOT OLD.destination OR (OLD.digest IS NOT NULL AND (NEW.digest IS NOT OLD.digest OR NEW.bytes IS NOT OLD.bytes))
 OR (OLD.dispatch_at IS NOT NULL AND NEW.dispatch_at IS NOT OLD.dispatch_at)
 OR (OLD.decision IS NOT NULL AND NEW.decision IS NOT OLD.decision)
 BEGIN SELECT RAISE(ABORT,'Immutable save'); END;

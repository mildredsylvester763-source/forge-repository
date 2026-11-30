import type { Migration } from '../../kernel/migration-types.ts';

export const pgIncidentMigrations: readonly Migration[] = [{
  version: 1,
  name: 'incident_declaration_and_event_stream',
  sql: `
    CREATE TABLE incidents (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      origin TEXT NOT NULL CHECK (origin IN ('manual','automatic')),
      status TEXT NOT NULL CHECK (status IN ('open')),
      source TEXT,
      dedupe_key TEXT,
      created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at BIGINT NOT NULL CHECK (created_at >= 0),
      updated_at BIGINT NOT NULL CHECK (updated_at >= created_at),
      CHECK (
        (origin = 'manual' AND source IS NULL AND dedupe_key IS NULL) OR
        (origin = 'automatic' AND source IS NOT NULL)
      )
    );
    CREATE INDEX incidents_owner_created_idx ON incidents(owner_id, created_at DESC, id);
    CREATE UNIQUE INDEX incidents_auto_dedupe_open_idx
      ON incidents(owner_id, source, dedupe_key)
      WHERE origin = 'automatic' AND status = 'open' AND dedupe_key IS NOT NULL;

    CREATE TABLE incident_events (
      id TEXT PRIMARY KEY,
      incident_id TEXT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
      owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL,
      actor_kind TEXT NOT NULL CHECK (actor_kind IN ('user','system')),
      actor_id TEXT NOT NULL,
      source TEXT,
      external_event_id TEXT,
      payload_json TEXT NOT NULL,
      occurred_at BIGINT NOT NULL CHECK (occurred_at >= 0),
      created_at BIGINT NOT NULL CHECK (created_at >= occurred_at)
    );
    CREATE INDEX incident_events_owner_created_idx ON incident_events(owner_id, created_at, id);
    CREATE INDEX incident_events_incident_time_idx ON incident_events(incident_id, occurred_at, created_at, id);
    CREATE UNIQUE INDEX incident_events_source_event_idx
      ON incident_events(owner_id, source, external_event_id)
      WHERE source IS NOT NULL AND external_event_id IS NOT NULL;
    CREATE FUNCTION incident_events_block_update() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'incident events are append-only'; END;
    $$;
    CREATE TRIGGER incident_events_no_update BEFORE UPDATE ON incident_events
      FOR EACH ROW EXECUTE FUNCTION incident_events_block_update();
  `

}, {
  version: 2,
  name: 'incident_action_items_tracked_to_completion',
  sql: `
    CREATE UNIQUE INDEX incidents_id_owner_unique ON incidents(id, owner_id);
    CREATE TABLE incident_action_items (
      id TEXT PRIMARY KEY,
      incident_id TEXT NOT NULL,
      owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 2 AND 160),
      description TEXT NOT NULL CHECK (length(description) <= 2000),
      status TEXT NOT NULL CHECK (status IN ('open','completed')),
      created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at BIGINT NOT NULL CHECK (created_at >= 0),
      updated_at BIGINT NOT NULL CHECK (updated_at >= created_at),
      completed_by TEXT REFERENCES users(id) ON DELETE CASCADE,
      completed_at BIGINT,
      FOREIGN KEY (incident_id, owner_id) REFERENCES incidents(id, owner_id) ON DELETE CASCADE,
      CHECK (
        (status = 'open' AND completed_by IS NULL AND completed_at IS NULL) OR
        (status = 'completed' AND completed_by IS NOT NULL AND completed_at IS NOT NULL AND completed_at >= created_at)
      )
    );
    CREATE INDEX incident_action_items_incident_created_idx
      ON incident_action_items(owner_id, incident_id, created_at, id);
    CREATE INDEX incident_action_items_owner_status_idx
      ON incident_action_items(owner_id, status, created_at, id);
  `
},
  {
  version: 3,
  name: 'incident_learning_loop_drafts',
  sql: `
    CREATE TABLE incident_learning_loops (
      id TEXT PRIMARY KEY,
      incident_id TEXT NOT NULL,
      owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      revision BIGINT NOT NULL CHECK (revision > 0),
      fingerprint TEXT NOT NULL CHECK (fingerprint ~ '^[0-9a-f]{64}$'),
      evidence_event_ids_json TEXT NOT NULL,
      tests_json TEXT NOT NULL,
      alerts_json TEXT NOT NULL,
      runbook_updates_json TEXT NOT NULL,
      generated_at BIGINT NOT NULL CHECK (generated_at >= 0),
      FOREIGN KEY (incident_id, owner_id) REFERENCES incidents(id, owner_id) ON DELETE CASCADE
    );
    CREATE UNIQUE INDEX incident_learning_loop_revision_idx
      ON incident_learning_loops(owner_id, incident_id, revision);
    CREATE UNIQUE INDEX incident_learning_loop_fingerprint_idx
      ON incident_learning_loops(owner_id, incident_id, fingerprint);
    CREATE INDEX incident_learning_loop_owner_created_idx
      ON incident_learning_loops(owner_id, generated_at, id);
    CREATE FUNCTION incident_learning_loops_block_update() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'incident learning loops are append-only'; END;
    $$;
    CREATE TRIGGER incident_learning_loops_no_update BEFORE UPDATE ON incident_learning_loops
      FOR EACH ROW EXECUTE FUNCTION incident_learning_loops_block_update();
  `
}
, {
  version: 4,
  name: 'incident_runbook_library_and_executions',
  sql: `
    CREATE TABLE runbooks (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 2 AND 160),
      description TEXT NOT NULL CHECK (length(description) <= 2000),
      status TEXT NOT NULL CHECK (status IN ('draft','published')),
      revision BIGINT NOT NULL CHECK (revision > 0),
      steps_json TEXT NOT NULL,
      source_incident_id TEXT,
      source_learning_loop_id TEXT,
      source_learning_update_id TEXT,
      created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at BIGINT NOT NULL CHECK (created_at >= 0),
      updated_at BIGINT NOT NULL CHECK (updated_at >= created_at),
      published_at BIGINT,
      UNIQUE (id, owner_id),
      FOREIGN KEY (source_incident_id, owner_id) REFERENCES incidents(id, owner_id) ON DELETE CASCADE,
      CHECK ((status = 'draft' AND published_at IS NULL) OR (status = 'published' AND published_at IS NOT NULL))
    );
    CREATE INDEX runbooks_owner_updated_idx ON runbooks(owner_id, updated_at DESC, id);

    CREATE TABLE runbook_executions (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      runbook_id TEXT NOT NULL,
      runbook_revision BIGINT NOT NULL CHECK (runbook_revision > 0),
      runbook_title TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('in_progress','completed')),
      steps_json TEXT NOT NULL,
      started_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      started_at BIGINT NOT NULL CHECK (started_at >= 0),
      updated_at BIGINT NOT NULL CHECK (updated_at >= started_at),
      completed_at BIGINT,
      UNIQUE (id, owner_id),
      FOREIGN KEY (runbook_id, owner_id) REFERENCES runbooks(id, owner_id) ON DELETE CASCADE,
      CHECK ((status = 'in_progress' AND completed_at IS NULL) OR (status = 'completed' AND completed_at IS NOT NULL AND completed_at >= started_at))
    );
    CREATE INDEX runbook_executions_owner_started_idx ON runbook_executions(owner_id, started_at DESC, id);
    CREATE INDEX runbook_executions_runbook_idx ON runbook_executions(owner_id, runbook_id, started_at DESC);

    CREATE TABLE runbook_audit_events (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      runbook_id TEXT NOT NULL,
      execution_id TEXT,
      event_type TEXT NOT NULL,
      actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      payload_json TEXT NOT NULL,
      occurred_at BIGINT NOT NULL CHECK (occurred_at >= 0),
      FOREIGN KEY (runbook_id, owner_id) REFERENCES runbooks(id, owner_id) ON DELETE CASCADE,
      FOREIGN KEY (execution_id, owner_id) REFERENCES runbook_executions(id, owner_id) ON DELETE CASCADE
    );
    CREATE INDEX runbook_audit_events_owner_time_idx ON runbook_audit_events(owner_id, occurred_at, id);
    CREATE FUNCTION runbook_audit_events_block_mutation() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN RAISE EXCEPTION ''runbook audit events are append-only''; END;';
    CREATE TRIGGER runbook_audit_events_no_update BEFORE UPDATE ON runbook_audit_events
      FOR EACH ROW EXECUTE FUNCTION runbook_audit_events_block_mutation();
    CREATE TRIGGER runbook_audit_events_no_delete BEFORE DELETE ON runbook_audit_events
      FOR EACH ROW EXECUTE FUNCTION runbook_audit_events_block_mutation();
  `
},
  {
    version: 5,
    name: 'runbook_audit_event_append_order',
    sql: `
      ALTER TABLE runbook_audit_events
        ADD COLUMN event_sequence BIGINT GENERATED ALWAYS AS IDENTITY;
      CREATE UNIQUE INDEX runbook_audit_events_event_sequence_unique
        ON runbook_audit_events(event_sequence);
      CREATE INDEX runbook_audit_events_owner_sequence_idx
        ON runbook_audit_events(owner_id, event_sequence);
    `
  }
  ,{version:6,name:'incident_lifecycle_state_for_acknowledgement_and_resolution',sql:`ALTER TABLE incidents ADD COLUMN lifecycle_status TEXT NOT NULL DEFAULT 'open' CHECK (lifecycle_status IN ('open','acknowledged','resolved')); CREATE INDEX incidents_owner_lifecycle_created_idx ON incidents(owner_id,lifecycle_status,created_at DESC,id);`}
  ,{version:7,name:'incident_alert_quiet_hours_and_fatigue_controls',sql:`
    CREATE TABLE incident_alert_preferences (
      owner_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      quiet_hours_json TEXT,
      minimum_repeat_interval_minutes INTEGER NOT NULL DEFAULT 0 CHECK (minimum_repeat_interval_minutes BETWEEN 0 AND 1440),
      updated_at BIGINT NOT NULL CHECK (updated_at >= 0)
    );
    CREATE TABLE incident_alerts (
      id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      incident_id TEXT NOT NULL, source TEXT NOT NULL CHECK (length(source) BETWEEN 1 AND 128),
      signal TEXT NOT NULL CHECK (length(signal) BETWEEN 1 AND 128),
      occurrence_count BIGINT NOT NULL CHECK (occurrence_count > 0),
      first_event_id TEXT NOT NULL, last_event_id TEXT NOT NULL,
      first_occurred_at BIGINT NOT NULL CHECK (first_occurred_at >= 0),
      last_occurred_at BIGINT NOT NULL CHECK (last_occurred_at >= first_occurred_at),
      available_at BIGINT NOT NULL CHECK (available_at >= 0),
      status TEXT NOT NULL CHECK (status IN ('pending','read')),
      created_at BIGINT NOT NULL CHECK (created_at >= 0), read_at BIGINT,
      FOREIGN KEY (incident_id,owner_id) REFERENCES incidents(id,owner_id) ON DELETE CASCADE,
      CHECK ((status='pending' AND read_at IS NULL) OR (status='read' AND read_at IS NOT NULL AND read_at >= created_at))
    );
    CREATE UNIQUE INDEX incident_alerts_pending_signal_idx ON incident_alerts(owner_id,source,signal) WHERE status='pending';
    CREATE INDEX incident_alerts_owner_status_idx ON incident_alerts(owner_id,status,available_at,created_at DESC);
    CREATE INDEX incident_alerts_owner_signal_created_idx ON incident_alerts(owner_id,source,signal,created_at DESC);
  `},
  {
    version: 8,
    name: 'security_incident_mode_sealed_evidence',
    sql: `
      CREATE UNIQUE INDEX incident_security_mode_once_idx
        ON incident_events(owner_id, incident_id)
        WHERE event_type = 'incident.security_mode.enabled';
      CREATE FUNCTION incident_security_mode_event_block_delete() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN IF OLD.event_type = ''incident.security_mode.enabled'' THEN RAISE EXCEPTION ''security incident evidence is preserved''; END IF; RETURN OLD; END;';
      CREATE TRIGGER incident_security_mode_event_no_delete BEFORE DELETE ON incident_events
        FOR EACH ROW EXECUTE FUNCTION incident_security_mode_event_block_delete();
    `
  }
  ,{
    version:9,
    name:'owner_approved_public_postmortem_publication_and_revocation',
    sql:`
      CREATE TABLE incident_public_postmortems (
        id TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        incident_id TEXT NOT NULL,
        token_hash TEXT NOT NULL UNIQUE CHECK (length(token_hash) = 64),
        title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 2 AND 160),
        summary TEXT NOT NULL CHECK (length(trim(summary)) BETWEEN 5 AND 2000),
        root_cause TEXT NOT NULL CHECK (length(trim(root_cause)) BETWEEN 5 AND 5000),
        impact TEXT NOT NULL CHECK (length(trim(impact)) BETWEEN 5 AND 5000),
        published_at BIGINT NOT NULL CHECK (published_at >= 0),
        revoked_at BIGINT,
        FOREIGN KEY (incident_id,owner_id) REFERENCES incidents(id,owner_id) ON DELETE CASCADE,
        CHECK (revoked_at IS NULL OR revoked_at >= published_at),
        UNIQUE (id,owner_id)
      );
      CREATE UNIQUE INDEX incident_public_postmortem_one_active_idx
        ON incident_public_postmortems(owner_id,incident_id) WHERE revoked_at IS NULL;
      CREATE INDEX incident_public_postmortem_token_lookup_idx
        ON incident_public_postmortems(token_hash,revoked_at);
      CREATE FUNCTION incident_public_postmortem_guard_update() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN IF NEW.id IS DISTINCT FROM OLD.id OR NEW.owner_id IS DISTINCT FROM OLD.owner_id OR NEW.incident_id IS DISTINCT FROM OLD.incident_id OR NEW.token_hash IS DISTINCT FROM OLD.token_hash OR NEW.title IS DISTINCT FROM OLD.title OR NEW.summary IS DISTINCT FROM OLD.summary OR NEW.root_cause IS DISTINCT FROM OLD.root_cause OR NEW.impact IS DISTINCT FROM OLD.impact OR NEW.published_at IS DISTINCT FROM OLD.published_at THEN RAISE EXCEPTION ''published postmortem content is immutable''; END IF; IF OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL OR NEW.revoked_at < OLD.published_at THEN RAISE EXCEPTION ''public postmortem revocation is one-way''; END IF; RETURN NEW; END;';
      CREATE TRIGGER incident_public_postmortem_guard_update_trigger
        BEFORE UPDATE ON incident_public_postmortems
        FOR EACH ROW EXECUTE FUNCTION incident_public_postmortem_guard_update();
    `
  }

  ,{
    version: 10,
    name: 'configurable_sla_credit_policy_disabled_until_approval',
    sql: \`
      CREATE TABLE incident_sla_credit_policies (
        id TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        service_key TEXT NOT NULL CHECK (length(trim(service_key)) BETWEEN 1 AND 128),
        enabled BOOLEAN NOT NULL DEFAULT FALSE,
        approval_status TEXT NOT NULL DEFAULT 'pending' CHECK (approval_status IN ('pending','approved')),
        uptime_target_json TEXT, downtime_source TEXT, maintenance_exclusions_json TEXT, formula_json TEXT,
        credit_cap_minor BIGINT CHECK (credit_cap_minor IS NULL OR credit_cap_minor >= 0),
        currency_code TEXT CHECK (currency_code IS NULL OR currency_code ~ '^[A-Z]{3}$'),
        credit_destination TEXT, revision BIGINT NOT NULL DEFAULT 1 CHECK (revision > 0),
        created_at BIGINT NOT NULL CHECK (created_at >= 0),
        updated_at BIGINT NOT NULL CHECK (updated_at >= created_at),
        approved_by TEXT, approved_at BIGINT,
        UNIQUE(owner_id, service_key),
        CHECK (
          (enabled = FALSE AND approval_status = 'pending' AND approved_by IS NULL AND approved_at IS NULL) OR
          (enabled = TRUE AND approval_status = 'approved' AND approved_by IS NOT NULL AND approved_at IS NOT NULL)
        )
      );
      CREATE INDEX incident_sla_credit_policies_owner_idx ON incident_sla_credit_policies(owner_id, enabled, service_key);
      CREATE TABLE incident_sla_credit_policy_events (
        event_sequence BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, id TEXT NOT NULL UNIQUE,
        policy_id TEXT NOT NULL REFERENCES incident_sla_credit_policies(id) ON DELETE CASCADE,
        owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, service_key TEXT NOT NULL,
        event_type TEXT NOT NULL CHECK (event_type IN ('configured','approved')),
        actor_id TEXT NOT NULL, reason TEXT NOT NULL, payload_json TEXT NOT NULL,
        occurred_at BIGINT NOT NULL CHECK (occurred_at >= 0)
      );
      CREATE INDEX incident_sla_credit_policy_events_owner_idx ON incident_sla_credit_policy_events(owner_id, service_key, event_sequence);
      CREATE FUNCTION incident_sla_credit_policy_events_block_update() RETURNS trigger LANGUAGE plpgsql AS
        'BEGIN RAISE EXCEPTION ''SLA credit policy events are append-only''; END;';
      CREATE TRIGGER incident_sla_credit_policy_events_block_update_trigger BEFORE UPDATE ON incident_sla_credit_policy_events
        FOR EACH ROW EXECUTE FUNCTION incident_sla_credit_policy_events_block_update();
    \`
  }

];
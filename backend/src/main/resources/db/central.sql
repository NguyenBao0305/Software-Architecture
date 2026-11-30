CREATE TABLE IF NOT EXISTS employee (
    employee_ref text PRIMARY KEY,
    display_name text NOT NULL,
    active boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS employee_access (
    employee_ref text NOT NULL REFERENCES employee,
    factory_id text NOT NULL CHECK (factory_id IN ('BD','LA')),
    PRIMARY KEY (employee_ref, factory_id)
);
CREATE TABLE IF NOT EXISTS portal_user (
    username text PRIMARY KEY,
    password_hash text NOT NULL,
    employee_ref text REFERENCES employee,
    role text NOT NULL,
    enabled boolean NOT NULL DEFAULT true
);
ALTER TABLE employee ADD COLUMN IF NOT EXISTS department text NOT NULL DEFAULT 'PRODUCTION';
CREATE TABLE IF NOT EXISTS portal_scope (
    username text NOT NULL REFERENCES portal_user,
    factory_id text NOT NULL CHECK (factory_id IN ('BD','LA')),
    department text NOT NULL DEFAULT '',
    PRIMARY KEY (username, factory_id, department)
);
CREATE TABLE IF NOT EXISTS portal_session (
    token_hash text PRIMARY KEY,
    username text NOT NULL REFERENCES portal_user,
    expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS portal_session_expiry ON portal_session(expires_at);
CREATE TABLE IF NOT EXISTS agent_registry (
    agent_id text PRIMARY KEY,
    factory_id text NOT NULL UNIQUE CHECK (factory_id IN ('BD','LA')),
    epoch integer NOT NULL CHECK (epoch > 0),
    secret_digest text NOT NULL,
    last_seq bigint NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS policy_snapshot (
    factory_id text PRIMARY KEY,
    version bigint NOT NULL,
    content_hash text NOT NULL,
    expires_at timestamptz NOT NULL,
    signed_body text NOT NULL
);
CREATE TABLE IF NOT EXISTS attendance (
    event_id uuid PRIMARY KEY,
    employee_ref text NOT NULL REFERENCES employee,
    station_id text NOT NULL,
    factory_id text NOT NULL,
    agent_id text NOT NULL,
    epoch integer NOT NULL,
    direction text NOT NULL CHECK (direction IN ('IN','OUT')),
    occurred_at timestamptz NOT NULL,
    received_at timestamptz NOT NULL DEFAULT now(),
    source text NOT NULL CHECK (source = 'SCAN_ACCEPTED'),
    command_id uuid UNIQUE,
    gate_status text NOT NULL
);
CREATE INDEX IF NOT EXISTS attendance_employee_time ON attendance (employee_ref, occurred_at DESC, event_id DESC);
CREATE TABLE IF NOT EXISTS inbox (
    message_id uuid PRIMARY KEY,
    agent_id text NOT NULL,
    epoch integer NOT NULL,
    seq bigint NOT NULL CHECK (seq > 0),
    hash text NOT NULL,
    received_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (agent_id, epoch, seq)
);
CREATE TABLE IF NOT EXISTS audit_entry (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    actor text NOT NULL,
    action text NOT NULL,
    outcome text NOT NULL,
    reference text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE audit_entry ADD COLUMN IF NOT EXISTS factory_id text;
CREATE INDEX IF NOT EXISTS audit_factory_id ON audit_entry(factory_id, id DESC);
CREATE UNIQUE INDEX IF NOT EXISTS audit_scoped_event ON audit_entry(factory_id, actor, action, outcome, reference);
CREATE INDEX IF NOT EXISTS attendance_factory_time ON attendance(factory_id, occurred_at DESC, event_id DESC);

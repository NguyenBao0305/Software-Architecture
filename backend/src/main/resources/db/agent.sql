CREATE TABLE IF NOT EXISTS station (
    station_id text PRIMARY KEY,
    factory_id text NOT NULL CHECK (factory_id IN ('BD','LA')),
    direction text NOT NULL CHECK (direction IN ('IN','OUT')),
    secret_digest text NOT NULL,
    enabled boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS local_policy (
    factory_id text PRIMARY KEY,
    version bigint NOT NULL,
    signed_body text NOT NULL
);
CREATE TABLE IF NOT EXISTS employee_scan_state (
    employee_ref text PRIMARY KEY,
    direction text,
    last_at timestamptz
);
CREATE TABLE IF NOT EXISTS qr_redemption (
    issuer text NOT NULL,
    jti uuid NOT NULL,
    expires_at timestamptz NOT NULL,
    PRIMARY KEY (issuer, jti)
);
CREATE TABLE IF NOT EXISTS scan_attempt (
    station_id text NOT NULL REFERENCES station,
    request_id uuid NOT NULL,
    request_hash text NOT NULL,
    attendance_status text NOT NULL,
    reason text NOT NULL,
    event_id uuid,
    PRIMARY KEY (station_id, request_id)
);
ALTER TABLE scan_attempt ADD COLUMN IF NOT EXISTS blocking_command_id uuid;
CREATE TABLE IF NOT EXISTS local_attendance (
    event_id uuid PRIMARY KEY,
    employee_ref text NOT NULL,
    station_id text NOT NULL REFERENCES station,
    direction text NOT NULL CHECK (direction IN ('IN','OUT')),
    occurred_at timestamptz NOT NULL,
    gate_status text NOT NULL,
    recorded_seq bigint NOT NULL
);
CREATE TABLE IF NOT EXISTS gate_command (
    command_id uuid PRIMARY KEY,
    event_id uuid NOT NULL UNIQUE REFERENCES local_attendance,
    status text NOT NULL,
    expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS gate_simulator_effect (
    command_id uuid PRIMARY KEY REFERENCES gate_command,
    executed_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sync_counter (
    agent_id text NOT NULL,
    epoch integer NOT NULL,
    last_seq bigint NOT NULL DEFAULT 0,
    PRIMARY KEY (agent_id, epoch)
);
CREATE TABLE IF NOT EXISTS outbox (
    message_id uuid PRIMARY KEY,
    agent_id text NOT NULL,
    epoch integer NOT NULL,
    seq bigint NOT NULL CHECK (seq > 0),
    envelope text NOT NULL,
    hash text NOT NULL,
    acknowledged_at timestamptz,
    UNIQUE (agent_id, epoch, seq)
);
CREATE INDEX IF NOT EXISTS outbox_pending ON outbox(agent_id, epoch, seq) WHERE acknowledged_at IS NULL;
CREATE INDEX IF NOT EXISTS local_attendance_employee_station ON local_attendance(employee_ref, station_id);
CREATE TABLE IF NOT EXISTS audit_entry (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    actor text NOT NULL,
    action text NOT NULL,
    outcome text NOT NULL,
    reference text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

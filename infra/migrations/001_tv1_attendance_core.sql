-- Migration 001: TV1 Attendance Core Schema (PostgreSQL 16)
-- Note: Baseline schema for fresh M2 databases. If upgrading an existing DB, add explicit ALTER TABLE migrations and seed factory_sequences from MAX(local_seq) + 1.
-- Owner: TV1 (with coordinated stub/shared tables for TV2 sync_outbox, TV3 audit_entries, TV4 qr_redemptions)

CREATE TABLE IF NOT EXISTS factories (
    factory_id VARCHAR(32) PRIMARY KEY,
    name VARCHAR(128) NOT NULL,
    timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS factory_sequences (
    factory_id VARCHAR(32) PRIMARY KEY REFERENCES factories(factory_id),
    next_seq BIGINT NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS gate_stations (
    station_id VARCHAR(64) PRIMARY KEY,
    factory_id VARCHAR(32) NOT NULL REFERENCES factories(factory_id),
    direction VARCHAR(8) NOT NULL CHECK (direction IN ('IN', 'OUT')),
    controller_id VARCHAR(64) NOT NULL,
    agent_id VARCHAR(64) NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'DISABLED', 'MAINTENANCE')),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_gate_stations_factory ON gate_stations(factory_id);

CREATE TABLE IF NOT EXISTS employee_refs (
    employee_id VARCHAR(64) PRIMARY KEY,
    display_name VARCHAR(128) NOT NULL,
    department_id VARCHAR(64) NOT NULL,
    home_factory_id VARCHAR(32) NOT NULL REFERENCES factories(factory_id),
    employment_status VARCHAR(16) NOT NULL CHECK (employment_status IN ('ACTIVE', 'INACTIVE', 'TERMINATED')),
    source_version BIGINT NOT NULL DEFAULT 1,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS access_attempts (
    attempt_id VARCHAR(64) PRIMARY KEY,
    station_id VARCHAR(64) NOT NULL REFERENCES gate_stations(station_id),
    request_id VARCHAR(128) NOT NULL,
    payload_hash VARCHAR(64) NOT NULL,
    factory_id VARCHAR(32) NOT NULL REFERENCES factories(factory_id),
    direction VARCHAR(8) NOT NULL CHECK (direction IN ('IN', 'OUT')),
    employee_id VARCHAR(64),
    qr_issuer VARCHAR(128),
    qr_jti VARCHAR(128),
    decision VARCHAR(32) NOT NULL CHECK (decision IN ('RECORDED', 'DUPLICATE_IGNORED', 'REJECTED', 'SUPPORT_REQUIRED')),
    reason_code VARCHAR(64) NOT NULL,
    occurred_at TIMESTAMPTZ NOT NULL,
    response_snapshot JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_access_attempts_station_request UNIQUE (station_id, request_id)
);

CREATE INDEX IF NOT EXISTS idx_access_attempts_emp_time ON access_attempts(employee_id, occurred_at DESC);

CREATE TABLE IF NOT EXISTS attendance_events (
    event_id VARCHAR(64) PRIMARY KEY,
    attempt_id VARCHAR(64) NOT NULL UNIQUE REFERENCES access_attempts(attempt_id),
    employee_id VARCHAR(64) NOT NULL,
    factory_id VARCHAR(32) NOT NULL REFERENCES factories(factory_id),
    station_id VARCHAR(64) NOT NULL REFERENCES gate_stations(station_id),
    direction VARCHAR(8) NOT NULL CHECK (direction IN ('IN', 'OUT')),
    occurred_at TIMESTAMPTZ NOT NULL,
    vn_period CHAR(7) NOT NULL, -- YYYY-MM in Asia/Ho_Chi_Minh (UTC+07:00)
    source VARCHAR(32) NOT NULL DEFAULT 'SCAN_ACCEPTED' CHECK (source IN ('SCAN_ACCEPTED', 'MANUAL_APPROVED')),
    local_seq BIGINT NOT NULL,
    mode VARCHAR(16) NOT NULL CHECK (mode IN ('ONLINE', 'OFFLINE')),
    policy_version VARCHAR(64) NOT NULL,
    sync_status VARCHAR(16) NOT NULL DEFAULT 'PENDING' CHECK (sync_status IN ('PENDING', 'SYNCED')),
    exception_flags JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_attendance_events_factory_seq UNIQUE (factory_id, local_seq)
);

CREATE INDEX IF NOT EXISTS idx_attendance_events_emp_period ON attendance_events(employee_id, vn_period, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_attendance_events_factory_period ON attendance_events(factory_id, vn_period, occurred_at DESC);

CREATE TABLE IF NOT EXISTS employee_scan_states (
    employee_id VARCHAR(64) NOT NULL,
    factory_id VARCHAR(32) NOT NULL REFERENCES factories(factory_id),
    last_direction VARCHAR(8) CHECK (last_direction IN ('IN', 'OUT')),
    last_occurred_at TIMESTAMPTZ,
    last_event_id VARCHAR(64),
    last_command_id VARCHAR(64),
    last_command_status VARCHAR(16) CHECK (last_command_status IN ('PENDING', 'DISPATCHING', 'ACCEPTED', 'EXECUTED', 'REJECTED', 'FAILED', 'UNKNOWN', 'NOT_APPLICABLE')),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (employee_id, factory_id)
);

CREATE TABLE IF NOT EXISTS gate_commands (
    command_id VARCHAR(64) PRIMARY KEY,
    attempt_id VARCHAR(64) NOT NULL REFERENCES access_attempts(attempt_id),
    event_id VARCHAR(64) NOT NULL UNIQUE REFERENCES attendance_events(event_id),
    station_id VARCHAR(64) NOT NULL REFERENCES gate_stations(station_id),
    controller_id VARCHAR(64) NOT NULL,
    direction VARCHAR(8) NOT NULL CHECK (direction IN ('IN', 'OUT')),
    status VARCHAR(16) NOT NULL CHECK (status IN ('PENDING', 'DISPATCHING', 'ACCEPTED', 'EXECUTED', 'REJECTED', 'FAILED', 'UNKNOWN')),
    expires_at TIMESTAMPTZ NOT NULL,
    dispatched_at TIMESTAMPTZ,
    resolved_at TIMESTAMPTZ,
    error_code VARCHAR(64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_gate_commands_station_status ON gate_commands(station_id, status);

-- Coordinated Table (TV4): Single-use QR redemption ledger
CREATE TABLE IF NOT EXISTS qr_redemptions (
    issuer VARCHAR(128) NOT NULL,
    jti VARCHAR(128) NOT NULL,
    employee_id VARCHAR(64) NOT NULL,
    factory_id VARCHAR(32) NOT NULL,
    attempt_id VARCHAR(64) NOT NULL REFERENCES access_attempts(attempt_id) DEFERRABLE INITIALLY DEFERRED,
    outcome VARCHAR(32) NOT NULL CHECK (outcome IN ('RECORDED', 'DUPLICATE_IGNORED', 'SUPPORT_REQUIRED')),
    redeemed_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (issuer, jti)
);

-- Coordinated Table (TV2): Transactional Outbox
CREATE TABLE IF NOT EXISTS sync_outbox (
    message_id VARCHAR(64) PRIMARY KEY,
    agent_id VARCHAR(64) NOT NULL,
    epoch BIGINT NOT NULL DEFAULT 1,
    schema_version VARCHAR(16) NOT NULL DEFAULT '1.0',
    aggregate_type VARCHAR(32) NOT NULL,
    aggregate_id VARCHAR(64) NOT NULL,
    payload_hash VARCHAR(64) NOT NULL,
    payload JSONB NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACKED', 'CONFLICT')),
    retry_count INT NOT NULL DEFAULT 0,
    next_retry_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    acked_at TIMESTAMPTZ
);

-- Coordinated Table (TV3): Audit Log (never stores raw QR token)
CREATE TABLE IF NOT EXISTS audit_entries (
    audit_id VARCHAR(64) PRIMARY KEY,
    actor_id VARCHAR(64) NOT NULL,
    device_id VARCHAR(64),
    action VARCHAR(64) NOT NULL,
    target_type VARCHAR(64) NOT NULL,
    target_id VARCHAR(64) NOT NULL,
    result VARCHAR(32) NOT NULL,
    reason_code VARCHAR(64),
    correlation_id VARCHAR(64) NOT NULL,
    occurred_at TIMESTAMPTZ NOT NULL
);

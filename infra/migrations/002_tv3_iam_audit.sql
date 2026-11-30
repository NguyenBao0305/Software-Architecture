-- Migration 002 của TV3.
-- Không tạo lại audit_entries. Bảng đó thuộc migration 001 của TV1.
-- Không tạo lại qr_redemptions (TV1) hay qr_redemption (TV4).

CREATE TABLE IF NOT EXISTS iam_sessions (
    token_hash CHAR(64) PRIMARY KEY,
    actor_id VARCHAR(64) NOT NULL,
    employee_id VARCHAR(64) NOT NULL,
    role VARCHAR(32) NOT NULL,
    allowed_factories TEXT NOT NULL,
    allowed_departments TEXT,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_iam_sessions_expires_at ON iam_sessions (expires_at);

CREATE TABLE IF NOT EXISTS device_credentials (
    device_id VARCHAR(64) PRIMARY KEY,
    device_kind VARCHAR(16) NOT NULL CHECK (device_kind IN ('KIOSK', 'AGENT')),
    station_id VARCHAR(64),
    factory_id VARCHAR(32) NOT NULL,
    agent_id VARCHAR(64),
    secret_hash CHAR(64) NOT NULL,
    status VARCHAR(16) NOT NULL CHECK (status IN ('ACTIVE', 'DISABLED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT device_credentials_kiosk_has_station CHECK (
        device_kind <> 'KIOSK' OR station_id IS NOT NULL
    )
);

CREATE INDEX IF NOT EXISTS idx_device_credentials_factory ON device_credentials (factory_id, device_kind);

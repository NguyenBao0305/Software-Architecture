-- Apply to each factory Agent database through the group's migration runner.
CREATE TABLE qr_redemption (
    issuer varchar(160) NOT NULL,
    jti uuid NOT NULL,
    attempt_id text NOT NULL,
    redeemed_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL,
    outcome text NOT NULL CHECK (outcome IN ('ACCEPTED', 'DUPLICATE_IGNORED')),
    PRIMARY KEY (issuer, jti),
    CONSTRAINT qr_redemption_before_expiry CHECK (redeemed_at < expires_at)
);

CREATE INDEX qr_redemption_expiry_idx ON qr_redemption (expires_at);

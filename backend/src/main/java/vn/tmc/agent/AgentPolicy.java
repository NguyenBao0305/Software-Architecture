package vn.tmc.agent;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.Files;
import java.security.PublicKey;
import java.time.Clock;
import java.time.Instant;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import vn.tmc.TmcApplication.Settings;
import vn.tmc.shared.ApiError;
import vn.tmc.shared.SignedDocuments;

@Component
@Profile("agent")
class AgentPolicy {
    private record Active(long version, Instant expiresAt, Set<String> employees, PublicKey qrKey) {}
    private final JdbcTemplate db;
    private final Settings config;
    private final Clock clock;
    private final SignedDocuments signed;
    private final PublicKey trust;
    private final Instant baseline;
    private final long baselineNanos = System.nanoTime();
    private volatile Active active;

    AgentPolicy(JdbcTemplate db, Settings config, Clock clock, ObjectMapper json) throws Exception {
        this.db = db;
        this.config = config;
        this.clock = clock;
        this.signed = new SignedDocuments(json);
        trust = SignedDocuments.publicKey(Files.readString(config.verificationKey()).strip());
        baseline = clock.instant();
    }

    void load() {
        var stored = db.queryForList("SELECT signed_body FROM local_policy WHERE factory_id=?", String.class, config.factory());
        if (!stored.isEmpty()) {
            try { active = decode(stored.getFirst()); }
            catch (IllegalArgumentException ignored) { active = null; }
        }
    }

    void apply(String compact) {
        Active candidate = decode(compact);
        int changed = db.update("""
            INSERT INTO local_policy(factory_id,version,signed_body) VALUES (?,?,?)
            ON CONFLICT (factory_id) DO UPDATE SET version=excluded.version,signed_body=excluded.signed_body
            WHERE local_policy.version < excluded.version
            """, config.factory(), candidate.version(), compact);
        if (changed == 0 && !compact.equals(db.queryForObject("SELECT signed_body FROM local_policy WHERE factory_id=?", String.class,
            config.factory()))) throw new IllegalArgumentException("Policy version regression or conflict");
        active = candidate;
    }

    long storedVersion() {
        return db.queryForObject("SELECT coalesce(max(version),0) FROM local_policy WHERE factory_id=?", Long.class, config.factory());
    }

    boolean ready(Instant now) {
        return ready(active, now);
    }

    private boolean ready(Active value, Instant now) {
        Instant expected = baseline.plusNanos(System.nanoTime() - baselineNanos);
        return value != null && now.isBefore(value.expiresAt()) && !now.isBefore(expected.minusSeconds(5))
            && !now.isAfter(expected.plusSeconds(5));
    }

    Instant expiresAt() { return active == null ? null : active.expiresAt(); }

    SignedDocuments.Qr verifyQr(String token, Instant now) {
        Active value = active;
        if (!ready(value, now)) throw new ApiError(503, "POLICY_UNAVAILABLE");
        SignedDocuments.Qr qr = signed.verify(token, SignedDocuments.QR, value.qrKey(), SignedDocuments.Qr.class);
        if (qr.v() != 1 || !SignedDocuments.ISSUER.equals(qr.iss()) || !config.factory().equals(qr.aud())
            || qr.sub() == null || !qr.sub().matches("[A-Za-z0-9_-]{1,80}") || qr.jti() == null
            || qr.iat() < 0 || qr.nbf() != qr.iat() || qr.exp() <= qr.iat()
            || qr.exp() - qr.iat() != config.qrTtlSeconds()) throw new IllegalArgumentException("Invalid QR");
        var tokenId = UUID.fromString(qr.jti());
        if (tokenId.version() != 4 || tokenId.variant() != 2 || !tokenId.toString().equals(qr.jti())) {
            throw new IllegalArgumentException("Invalid QR identifier");
        }
        if (now.getEpochSecond() >= qr.exp() || now.getEpochSecond() < qr.nbf()) throw new ApiError(422, "QR_EXPIRED_OR_EARLY");
        if (!value.employees().contains(qr.sub())) throw new ApiError(403, "EMPLOYEE_FORBIDDEN");
        return qr;
    }

    private Active decode(String token) {
        try {
            var p = signed.verify(token, SignedDocuments.POLICY, trust, SignedDocuments.Policy.class);
            long now = clock.instant().getEpochSecond();
            if (p.schema_version() != 1 || p.version() < 1 || !SignedDocuments.ISSUER.equals(p.iss())
                || !config.factory().equals(p.factory_id()) || p.issued_at() < 1 || p.issued_at() > now
                || p.expires_at() <= now || p.expires_at() <= p.issued_at() || p.expires_at() - p.issued_at() > 14400) {
                throw new IllegalArgumentException();
            }
            return new Active(p.version(), Instant.ofEpochSecond(p.expires_at()), Set.copyOf(p.employees()),
                SignedDocuments.publicKey(p.qr_key()));
        } catch (Exception e) { throw new IllegalArgumentException("Invalid policy"); }
    }
}

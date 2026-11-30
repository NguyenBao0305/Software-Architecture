package vn.tmc.shared;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import org.springframework.jdbc.core.JdbcTemplate;

public final class SqlSupport {
    private SqlSupport() {}
    public static OffsetDateTime utc(Instant instant) { return instant.atOffset(ZoneOffset.UTC); }

    public static void audit(JdbcTemplate db, String actor, String action, String outcome, String reference) {
        db.update("INSERT INTO audit_entry(actor, action, outcome, reference) VALUES (?,?,?,?)",
            actor, action, outcome, reference);
    }

    public static void scopedAudit(JdbcTemplate db, String actor, String action, String outcome, String reference, String factory) {
        db.update("INSERT INTO audit_entry(actor, action, outcome, reference, factory_id) VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING",
            actor, action, outcome, reference, factory);
    }
}

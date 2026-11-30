package vn.tmc.agent;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import vn.tmc.TmcApplication.Settings;
import vn.tmc.shared.ApiError;
import vn.tmc.shared.SignedDocuments;
import vn.tmc.shared.SqlSupport;
import vn.tmc.shared.Wire;

@Service
@Profile("agent")
class ScanStore {
    record Station(String id, String direction, String secretDigest, boolean enabled) {}
    record Attempt(UUID request_id, String attendance, String gate, String sync, UUID event_id, String reason_code,
                   Instant occurred_at, UUID command_id) {}
    record Decision(UUID dispatch) {}
    private record Entry(String hash) {}
    private record Previous(String direction, Instant when) {}
    private final JdbcTemplate db;
    private final AgentPolicy policy;
    private final Outbox outbox;
    private final Settings config;
    private final Clock clock;
    private final ObjectMapper json;

    ScanStore(JdbcTemplate db, AgentPolicy policy, Outbox outbox, Settings config, Clock clock, ObjectMapper json) {
        this.db = db;
        this.policy = policy;
        this.outbox = outbox;
        this.config = config;
        this.clock = clock;
        this.json = json;
    }

    Station station(String id, String secret, boolean lock) {
        Station station = db.query("SELECT * FROM station WHERE station_id=? AND factory_id=?" + (lock ? " FOR UPDATE" : ""),
            (rs, row) -> new Station(rs.getString("station_id"), rs.getString("direction"), rs.getString("secret_digest"),
            rs.getBoolean("enabled")), id, config.factory()).stream().findFirst().orElse(null);
        if (station == null || !Wire.matchesSecret(secret, station.secretDigest())) throw new ApiError(401, "STATION_UNAUTHENTICATED");
        if (!station.enabled()) throw new ApiError(403, "STATION_DISABLED");
        return station;
    }

    @Transactional
    public Decision accept(String stationId, String stationSecret, UUID requestId, String token) {
        db.execute("SET LOCAL lock_timeout = '500ms'");
        Station station = station(stationId, stationSecret, true);
        String hash = Wire.sha256(token);
        var existing = db.query("SELECT request_hash FROM scan_attempt WHERE station_id=? AND request_id=?",
            (rs, row) -> new Entry(rs.getString(1)), station.id(), requestId);
        if (!existing.isEmpty()) {
            if (!existing.getFirst().hash().equals(hash)) throw new ApiError(409, "REQUEST_CONFLICT");
            return new Decision(null);
        }
        Instant now = clock.instant();
        SignedDocuments.Qr qr;
        try { qr = policy.verifyQr(token, now); }
        catch (IllegalArgumentException rejected) { return reject(station, requestId, hash, "QR_INVALID"); }
        catch (ApiError rejected) {
            if ("POLICY_UNAVAILABLE".equals(rejected.getMessage())) throw rejected;
            return reject(station, requestId, hash, rejected.getMessage());
        }
        db.update("INSERT INTO employee_scan_state(employee_ref) VALUES (?) ON CONFLICT DO NOTHING", qr.sub());
        Previous previous = db.queryForObject("SELECT direction,last_at FROM employee_scan_state WHERE employee_ref=? FOR UPDATE",
            (rs, row) -> new Previous(rs.getString(1), instant(rs.getObject(2, OffsetDateTime.class))), qr.sub());
        now = clock.instant();
        try { qr = policy.verifyQr(token, now); }
        catch (IllegalArgumentException rejected) { return reject(station, requestId, hash, "QR_INVALID"); }
        catch (ApiError rejected) {
            if ("POLICY_UNAVAILABLE".equals(rejected.getMessage())) throw rejected;
            return reject(station, requestId, hash, rejected.getMessage());
        }
        int redemption = db.update("INSERT INTO qr_redemption(issuer,jti,expires_at) VALUES (?,?,?) ON CONFLICT DO NOTHING",
            qr.iss(), UUID.fromString(qr.jti()), SqlSupport.utc(Instant.ofEpochSecond(qr.exp())));
        if (redemption == 0) return reject(station, requestId, hash, "REPLAY_DETECTED");
        var blocking = db.queryForList("""
            SELECT g.command_id FROM local_attendance a JOIN gate_command g USING(event_id)
            WHERE a.employee_ref=? AND g.status IN ('UNKNOWN','ACCEPTED','DISPATCHING','PENDING')
            ORDER BY a.recorded_seq DESC LIMIT 1
            """, UUID.class, qr.sub());
        if (!blocking.isEmpty()) {
            saveAttempt(station, requestId, hash, "SUPPORT_REQUIRED", "GATE_NEEDS_ASSISTANCE", null, blocking.getFirst());
            return new Decision(null);
        }
        if (station.direction().equals(previous.direction()) && now.isBefore(previous.when().plusSeconds(10))) {
            saveAttempt(station, requestId, hash, "DUPLICATE_IGNORED", "REPEATED_DIRECTION", null, null);
            return new Decision(null);
        }

        UUID event = UUID.randomUUID();
        UUID command = UUID.randomUUID();
        var body = json.createObjectNode().put("event_id", event.toString()).put("station_id", station.id())
            .put("employee_ref", qr.sub()).put("direction", station.direction()).put("occurred_at", now.toString())
            .put("source", "SCAN_ACCEPTED");
        body.put("command_id", command.toString());
        long seq = outbox.append("attendance.recorded", body);
        db.update("""
            INSERT INTO local_attendance(event_id,employee_ref,station_id,direction,occurred_at,gate_status,recorded_seq)
            VALUES (?,?,?,?,?,?,?)
            """, event, qr.sub(), station.id(), station.direction(), SqlSupport.utc(now), "PENDING", seq);
        db.update("INSERT INTO gate_command(command_id,event_id,status,expires_at) VALUES (?,?,'PENDING',?)",
            command, event, SqlSupport.utc(now.plusMillis(1200)));
        db.update("UPDATE employee_scan_state SET direction=?,last_at=? WHERE employee_ref=?", station.direction(), SqlSupport.utc(now), qr.sub());
        String reason = station.direction().equals(previous.direction()) ? "REPEATED_DIRECTION" : "OK";
        saveAttempt(station, requestId, hash, "RECORDED", reason, event, null);
        return new Decision(command);
    }

    Attempt lookup(String stationId, String secret, UUID requestId) {
        Station station = station(stationId, secret, false);
        return db.query("""
            SELECT s.*,coalesce(a.gate_status,blocked.status) AS gate_status,a.occurred_at,o.acknowledged_at,
                coalesce(g.command_id,s.blocking_command_id) AS command_id FROM scan_attempt s
            LEFT JOIN local_attendance a ON a.event_id=s.event_id
            LEFT JOIN gate_command g ON g.event_id=s.event_id
            LEFT JOIN gate_command blocked ON blocked.command_id=s.blocking_command_id
            LEFT JOIN outbox o ON o.agent_id=? AND o.epoch=? AND o.seq=a.recorded_seq
            WHERE s.station_id=? AND s.request_id=?
            """, (rs, row) -> new Attempt(requestId, rs.getString("attendance_status"),
            rs.getString("gate_status") == null ? "NONE" : rs.getString("gate_status"),
            rs.getObject("event_id") == null ? "NONE" : rs.getObject("acknowledged_at") == null ? "PENDING" : "SYNCED",
            rs.getObject("event_id", UUID.class), rs.getString("reason"), instant(rs.getObject("occurred_at", OffsetDateTime.class)),
            rs.getObject("command_id", UUID.class)),
            config.agentId(), config.epoch(), station.id(), requestId).stream().findFirst()
            .orElseThrow(() -> new ApiError(404, "REQUEST_NOT_FOUND"));
    }

    private Decision reject(Station station, UUID id, String hash, String reason) {
        saveAttempt(station, id, hash, "REJECTED", reason, null, null);
        return new Decision(null);
    }

    private void saveAttempt(Station station, UUID id, String hash, String status, String reason, UUID event, UUID blockingCommand) {
        db.update("""
            INSERT INTO scan_attempt(station_id,request_id,request_hash,attendance_status,reason,event_id,blocking_command_id)
            VALUES (?,?,?,?,?,?,?)
            """, station.id(), id, hash, status, reason, event, blockingCommand);
        SqlSupport.audit(db, station.id(), "SCAN", status + ":" + reason, id.toString());
        outbox.append("scan.audited", json.createObjectNode().put("station_id", station.id()).put("request_id", id.toString())
            .put("outcome", status).put("reason", reason));
    }

    private static Instant instant(OffsetDateTime value) { return value == null ? null : value.toInstant(); }
}

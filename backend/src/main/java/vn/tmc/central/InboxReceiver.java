package vn.tmc.central;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import vn.tmc.shared.ApiError;
import vn.tmc.shared.SqlSupport;
import vn.tmc.shared.Wire;

@Service
@Profile("central")
class InboxReceiver {
    private record Entry(UUID id, String agentId, int epoch, long seq, String hash) {
        boolean matches(Wire.Envelope e) {
            return id.equals(e.messageId()) && agentId.equals(e.agentId()) && epoch == e.epoch()
                && seq == e.seq() && hash.equals(e.hash());
        }
    }
    private final JdbcTemplate db;
    private final ObjectMapper json;
    private final CentralStore central;

    InboxReceiver(JdbcTemplate db, ObjectMapper json, CentralStore central) {
        this.db = db;
        this.json = json;
        this.central = central;
    }

    @Transactional(readOnly = true)
    public Wire.Checkpoint checkpoint(CentralStore.Agent identity) {
        AgentProgress current = db.query("""
            SELECT a.epoch,a.last_seq,i.hash FROM agent_registry a
            LEFT JOIN inbox i ON i.agent_id=a.agent_id AND i.epoch=a.epoch AND i.seq=a.last_seq
            WHERE a.agent_id=?
            """, (rs, row) -> new AgentProgress(rs.getInt(1), rs.getLong(2), rs.getString(3)), identity.id())
            .stream().findFirst().orElseThrow(() -> new ApiError(403, "STALE_AGENT"));
        if (current.epoch() != identity.epoch()) throw new ApiError(403, "STALE_AGENT");
        return new Wire.Checkpoint(current.epoch(), current.lastSeq(), current.hash());
    }
    private record AgentProgress(int epoch, long lastSeq, String hash) {}

    @Transactional
    public Wire.Receipt accept(CentralStore.Agent identity, Wire.Envelope e) {
        if (e.version() != 1 || e.messageId() == null || e.seq() < 1 || e.seq() > Wire.MAX_SAFE_INTEGER
            || e.payload() == null || !e.payload().isObject() || e.type() == null
            || !e.digest(json).equals(e.hash())) throw new ApiError(422, "INVALID_ENVELOPE");
        var agent = central.getAgent(identity.id(), true);
        if (agent == null || !agent.id().equals(e.agentId()) || !agent.factory().equals(e.factory())
            || agent.epoch() != e.epoch() || agent.epoch() != identity.epoch() || !agent.digest().equals(identity.digest())) {
            throw new ApiError(403, "DEVICE_SCOPE_FORBIDDEN");
        }
        var seen = db.query("""
            SELECT * FROM inbox WHERE message_id=? OR (agent_id=? AND epoch=? AND seq=?)
            """, (rs, row) -> new Entry(rs.getObject("message_id", UUID.class), rs.getString("agent_id"),
                rs.getInt("epoch"), rs.getLong("seq"), rs.getString("hash")), e.messageId(), e.agentId(), e.epoch(), e.seq());
        if (!seen.isEmpty()) {
            if (seen.size() == 1 && seen.getFirst().matches(e)) return Wire.Receipt.from("DUPLICATE", e);
            throw new ApiError(409, "SYNC_CONFLICT");
        }
        if (e.seq() != agent.lastSeq() + 1) throw new ApiError(409, "SYNC_GAP");
        var body = e.payload();
        try {
            switch (e.type()) {
                case "attendance.recorded" -> {
                    UUID event = UUID.fromString(required(body, "event_id"));
                    String staff = required(body, "employee_ref");
                    String station = required(body, "station_id");
                    String direction = required(body, "direction");
                    if (!station.equals(e.factory() + "-" + direction + "-01") || !Set.of("IN", "OUT").contains(direction)
                        || !required(body, "source").equals("SCAN_ACCEPTED")) throw new ApiError(422, "INVALID_ATTENDANCE");
                    if (!Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS(SELECT 1 FROM employee WHERE employee_ref=?)",
                        Boolean.class, staff))) throw new ApiError(409, "DEPENDENCY_PENDING");
                    var command = body.path("command_id").isNull() ? null : UUID.fromString(required(body, "command_id"));
                    db.update("""
                        INSERT INTO attendance(event_id,employee_ref,station_id,factory_id,agent_id,epoch,direction,
                          occurred_at,source,command_id,gate_status) VALUES (?,?,?,?,?,?,?,?,?,?,?)
                        """, event, staff, station, e.factory(), e.agentId(), e.epoch(), direction,
                        SqlSupport.utc(Instant.parse(required(body, "occurred_at"))), "SCAN_ACCEPTED", command,
                        command == null ? "NEEDS_ASSISTANCE" : "PENDING");
                }
                case "gate.result.updated" -> {
                    UUID event = UUID.fromString(required(body, "event_id"));
                    String status = required(body, "status");
                    if (!Set.of("ACCEPTED", "EXECUTED", "REJECTED", "UNKNOWN", "EXPIRED_UNSENT", "EXPIRED").contains(status)) {
                        throw new ApiError(422, "INVALID_GATE_STATUS");
                    }
                    Instant.parse(required(body, "updated_at"));
                    var command = UUID.fromString(required(body, "command_id"));
                    int changed = db.update("UPDATE attendance SET gate_status=? WHERE event_id=? AND agent_id=? AND epoch=? AND command_id=?",
                        status, event, e.agentId(), e.epoch(), command);
                    if (changed == 0) throw new ApiError(409, "DEPENDENCY_PENDING");
                    SqlSupport.scopedAudit(db, agent.id(), "GATE_RESULT", status, command.toString(), agent.factory());
                }
                case "scan.audited" -> {
                    String station = required(body, "station_id");
                    String outcome = required(body, "outcome");
                    String reason = required(body, "reason");
                    if ((!station.equals(agent.factory() + "-IN-01") && !station.equals(agent.factory() + "-OUT-01"))
                        || !Set.of("RECORDED", "REJECTED", "SUPPORT_REQUIRED", "DUPLICATE_IGNORED").contains(outcome)
                        || !Set.of("OK", "QR_INVALID", "QR_EXPIRED_OR_EARLY", "REPLAY_DETECTED", "REPEATED_DIRECTION",
                            "GATE_NEEDS_ASSISTANCE", "EMPLOYEE_FORBIDDEN").contains(reason)) throw new ApiError(422, "INVALID_AUDIT");
                    UUID request = UUID.fromString(required(body, "request_id"));
                    SqlSupport.scopedAudit(db, station, "SCAN", outcome + ":" + reason, request.toString(), agent.factory());
                }
                default -> throw new ApiError(422, "UNSUPPORTED_EVENT_TYPE");
            }
            db.update("INSERT INTO inbox(message_id,agent_id,epoch,seq,hash) VALUES (?,?,?,?,?)",
                e.messageId(), e.agentId(), e.epoch(), e.seq(), e.hash());
        } catch (DuplicateKeyException conflict) {
            throw new ApiError(409, "SYNC_CONFLICT");
        } catch (java.time.DateTimeException badDate) {
            throw new ApiError(422, "INVALID_EVENT_TIME");
        } catch (IllegalArgumentException invalid) {
            throw new ApiError(422, "INVALID_PAYLOAD");
        }
        db.update("UPDATE agent_registry SET last_seq=? WHERE agent_id=?", e.seq(), agent.id());
        SqlSupport.scopedAudit(db, agent.id(), "SYNC_EVENT", "COMMITTED", e.messageId().toString(), agent.factory());
        return Wire.Receipt.from("COMMITTED", e);
    }

    private static String required(com.fasterxml.jackson.databind.JsonNode node, String field) {
        var value = node.path(field);
        if (!value.isTextual() || value.textValue().isBlank() || value.textValue().length() > 120) {
            throw new ApiError(422, "INVALID_PAYLOAD");
        }
        return value.textValue();
    }
}

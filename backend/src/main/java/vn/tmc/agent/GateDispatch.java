package vn.tmc.agent;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import vn.tmc.shared.SqlSupport;

interface GatePort {
    enum Result { ACCEPTED, EXECUTED, REJECTED, UNKNOWN, EXPIRED_UNSENT }
    Result open(UUID command);
}

@Component
@Profile("agent")
class GateSimulator implements GatePort {
    enum Mode { EXECUTED, ACCEPTED, REJECTED, LOST_RESPONSE }
    private final JdbcTemplate db;
    private volatile Mode mode = Mode.EXECUTED;
    GateSimulator(JdbcTemplate db) { this.db = db; }
    void mode(Mode value) { mode = value; }

    @Override
    public Result open(UUID command) {
        Mode outcome = mode;
        if (outcome == Mode.EXECUTED || outcome == Mode.LOST_RESPONSE) {
            db.update("INSERT INTO gate_simulator_effect(command_id) VALUES (?) ON CONFLICT DO NOTHING", command);
        }
        return switch (outcome) {
            case EXECUTED -> Result.EXECUTED;
            case LOST_RESPONSE -> Result.UNKNOWN;
            case ACCEPTED -> Result.ACCEPTED;
            case REJECTED -> Result.REJECTED;
        };
    }
}

@Service
@Profile("agent")
class GateTransactions {
    private final JdbcTemplate db;
    private final Outbox outbox;
    private final Clock clock;
    private final ObjectMapper json;
    GateTransactions(JdbcTemplate db, Outbox outbox, Clock clock, ObjectMapper json) {
        this.db = db;
        this.outbox = outbox;
        this.clock = clock;
        this.json = json;
    }

    @Transactional
    public OffsetDateTime start(UUID command) {
        return db.query("""
            UPDATE gate_command SET status='DISPATCHING' WHERE command_id=? AND status='PENDING' AND expires_at>clock_timestamp()
            RETURNING expires_at
            """, (rs, row) -> rs.getObject(1, OffsetDateTime.class), command).stream().findFirst().orElse(null);
    }

    @Transactional
    public void finish(UUID command, String expected, GatePort.Result result) { finishLocked(command, expected, result); }

    @Transactional
    public void recover() {
        var pending = db.queryForList("SELECT command_id FROM gate_command WHERE status='PENDING'", UUID.class);
        for (var id : pending) finishLocked(id, "PENDING", GatePort.Result.EXPIRED_UNSENT);
        var uncertain = db.queryForList("SELECT command_id FROM gate_command WHERE status='DISPATCHING'", UUID.class);
        for (var id : uncertain) finishLocked(id, "DISPATCHING", GatePort.Result.UNKNOWN);
    }

    private void finishLocked(UUID command, String expected, GatePort.Result result) {
        var updated = db.query("UPDATE gate_command SET status=? WHERE command_id=? AND status=? RETURNING event_id",
            (rs, row) -> rs.getObject(1, UUID.class), result.name(), command, expected);
        if (updated.isEmpty()) return;
        var event = updated.getFirst();
        db.update("UPDATE local_attendance SET gate_status=? WHERE event_id=?", result.name(), event);
        outbox.append("gate.result.updated", json.createObjectNode().put("event_id", event.toString()).put("command_id", command.toString())
            .put("status", result.name()).put("updated_at", clock.instant().toString()));
        SqlSupport.audit(db, "GATE_AGENT", "GATE_RESULT", result.name(), command.toString());
    }
}

@Service
@Profile("agent")
class GateDispatch {
    private final GateTransactions transactions;
    private final GatePort gate;
    private final Clock clock;
    GateDispatch(GateTransactions transactions, GatePort gate, Clock clock) {
        this.transactions = transactions;
        this.gate = gate;
        this.clock = clock;
    }

    void dispatch(UUID command) {
        if (command == null) return;
        OffsetDateTime expires = transactions.start(command);
        if (expires == null) {
            transactions.finish(command, "PENDING", GatePort.Result.EXPIRED_UNSENT);
            return;
        }
        GatePort.Result result;
        if (!clock.instant().isBefore(expires.toInstant())) result = GatePort.Result.EXPIRED_UNSENT;
        else {
            try { result = gate.open(command); }
            catch (RuntimeException uncertain) { result = GatePort.Result.UNKNOWN; }
        }
        transactions.finish(command, "DISPATCHING", result);
    }
}

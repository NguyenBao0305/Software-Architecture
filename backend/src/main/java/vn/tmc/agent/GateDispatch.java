package vn.tmc.agent;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import vn.tmc.shared.SqlSupport;

interface GatePort {
    enum Result { ACCEPTED, EXECUTED, REJECTED, UNKNOWN, EXPIRED_UNSENT, EXPIRED }
    record Command(UUID id, String station, String direction, OffsetDateTime expiresAt) {}
    Result open(Command command);
    Result query(UUID command);
}

@Component
@Profile("agent")
@ConditionalOnProperty(name = "tmc.gate-adapter", havingValue = "local", matchIfMissing = true)
class GateSimulator implements GatePort {
    enum Mode { EXECUTED, ACCEPTED, REJECTED, LOST_RESPONSE }
    private final JdbcTemplate db;
    private volatile Mode mode = Mode.EXECUTED;
    GateSimulator(JdbcTemplate db) { this.db = db; }
    void mode(Mode value) { mode = value; }

    @Override
    @Transactional
    public Result open(Command command) {
        db.execute("SET LOCAL statement_timeout = '250ms'");
        Mode outcome = mode;
        if (outcome == Mode.EXECUTED || outcome == Mode.LOST_RESPONSE) {
            db.execute("LOCK TABLE gate_simulator_effect IN ROW EXCLUSIVE MODE");
            int inserted = db.update("""
                INSERT INTO gate_simulator_effect(command_id,executed_at)
                SELECT ?,when_open FROM (SELECT clock_timestamp() AS when_open) t WHERE when_open < ?
                ON CONFLICT DO NOTHING
                """, command.id(), command.expiresAt());
            if (inserted == 0) return query(command.id());
        }
        return switch (outcome) {
            case EXECUTED -> Result.EXECUTED;
            case LOST_RESPONSE -> Result.UNKNOWN;
            case ACCEPTED -> Result.ACCEPTED;
            case REJECTED -> Result.REJECTED;
        };
    }

    @Override
    public Result query(UUID command) {
        return Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS(SELECT 1 FROM gate_simulator_effect WHERE command_id=?)",
            Boolean.class, command)) ? Result.EXECUTED : Result.UNKNOWN;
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
    public GatePort.Command start(UUID command) {
        return db.query("""
            UPDATE gate_command g SET status='DISPATCHING' FROM local_attendance a
            WHERE g.event_id=a.event_id AND command_id=? AND status='PENDING' AND expires_at>clock_timestamp()
            RETURNING a.station_id,a.direction,g.expires_at
            """, (rs, row) -> new GatePort.Command(command, rs.getString(1), rs.getString(2),
                rs.getObject(3, OffsetDateTime.class)), command).stream().findFirst().orElse(null);
    }

    String status(UUID command) {
        return db.queryForList("SELECT status FROM gate_command WHERE command_id=?", String.class, command)
            .stream().findFirst().orElseThrow(() -> new vn.tmc.shared.ApiError(404, "COMMAND_NOT_FOUND"));
    }

    @Transactional
    public void finish(UUID command, String expected, GatePort.Result result) {
        db.execute("SET LOCAL lock_timeout = '250ms'");
        finishLocked(command, expected, result);
    }

    @Transactional
    public boolean markStalled(UUID command) {
        db.execute("SET LOCAL lock_timeout = '250ms'");
        var expired = db.queryForList("""
            SELECT command_id FROM gate_command WHERE command_id=? AND status='DISPATCHING'
            AND expires_at<=clock_timestamp() FOR UPDATE
            """, UUID.class, command);
        if (expired.isEmpty()) return false;
        finishLocked(command, "DISPATCHING", GatePort.Result.UNKNOWN);
        return true;
    }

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
        var message = transactions.start(command);
        if (message == null) {
            transactions.finish(command, "PENDING", GatePort.Result.EXPIRED_UNSENT);
            return;
        }
        GatePort.Result result;
        if (!clock.instant().isBefore(message.expiresAt().toInstant())) result = GatePort.Result.EXPIRED_UNSENT;
        else {
            try { result = gate.open(message); }
            catch (RuntimeException uncertain) { result = GatePort.Result.UNKNOWN; }
        }
        transactions.finish(command, "DISPATCHING", result);
    }

    String reconcile(UUID command) {
        String previous = transactions.status(command);
        if (previous.equals("DISPATCHING") && transactions.markStalled(command)) previous = "UNKNOWN";
        if (!previous.equals("UNKNOWN") && !previous.equals("ACCEPTED")) return previous;
        var result = gate.query(command);
        if (result == GatePort.Result.EXECUTED || result == GatePort.Result.REJECTED || result == GatePort.Result.EXPIRED) {
            transactions.finish(command, previous, result);
        }
        return transactions.status(command);
    }
}

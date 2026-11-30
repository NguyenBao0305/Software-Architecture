package vn.tmc.agent;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import vn.tmc.TmcApplication.Settings;
import vn.tmc.shared.Wire;

@Component
@Profile("agent")
class Outbox {
    private final JdbcTemplate db;
    private final ObjectMapper json;
    private final Settings config;
    Outbox(JdbcTemplate db, ObjectMapper json, Settings config) { this.db = db; this.json = json; this.config = config; }

    long append(String type, JsonNode payload) {
        if (!TransactionSynchronizationManager.isActualTransactionActive()) throw new IllegalStateException("Outbox needs a transaction");
        long seq = db.queryForObject("UPDATE sync_counter SET last_seq=last_seq+1 WHERE agent_id=? AND epoch=? RETURNING last_seq",
            Long.class, config.agentId(), config.epoch());
        var message = new Wire.Envelope(1, type, UUID.randomUUID(), config.agentId(), config.factory(), config.epoch(), seq, payload, null);
        String hash = message.digest(json);
        var sealed = new Wire.Envelope(1, type, message.messageId(), message.agentId(), message.factory(), message.epoch(), seq, payload, hash);
        db.update("INSERT INTO outbox(message_id,agent_id,epoch,seq,envelope,hash) VALUES (?,?,?,?,?,?)", sealed.messageId(),
            sealed.agentId(), sealed.epoch(), seq, Wire.canonical(json.valueToTree(sealed)), hash);
        return seq;
    }
}

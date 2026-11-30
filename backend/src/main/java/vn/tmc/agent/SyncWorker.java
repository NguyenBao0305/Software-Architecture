package vn.tmc.agent;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.ThreadLocalRandom;
import java.util.concurrent.atomic.AtomicBoolean;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import vn.tmc.TmcApplication.Settings;
import vn.tmc.shared.Wire;

@Component
@Profile("agent")
class SyncWorker {
    private static final Duration HTTP_TIMEOUT = Duration.ofMillis(1200);
    private final JdbcTemplate db;
    private final ObjectMapper json;
    private final Settings config;
    private final AgentPolicy policy;
    private final HttpClient client = HttpClient.newBuilder().connectTimeout(HTTP_TIMEOUT).build();
    private final AtomicBoolean discardAck = new AtomicBoolean();
    private volatile boolean started;
    private volatile boolean paused;
    private volatile boolean remote;
    private volatile String error;
    private long retryAtNanos;
    private int consecutiveFailures;

    SyncWorker(JdbcTemplate db, ObjectMapper json, Settings config, AgentPolicy policy) {
        this.db = db;
        this.json = json;
        this.config = config;
        this.policy = policy;
    }

    void start() { started = true; }
    boolean online() { return started && !paused && remote; }
    String error() { return error; }
    void pause(boolean paused) { this.paused = paused; }
    void dropNextAck() { discardAck.set(true); }

    @Scheduled(fixedDelayString = "${tmc.poll-ms}")
    void tick() {
        if (!started || paused || (consecutiveFailures > 0 && System.nanoTime() < retryAtNanos)) return;
        try {
            HttpResponse<String> response = get("/sync/v1/policy?since_version=" + policy.storedVersion());
            if (response.statusCode() == 200) policy.apply(json.readTree(response.body()).path("snapshot").asText());
            else if (response.statusCode() != 204) throw responseError(response);
            var checkpointResponse = get("/sync/v1/checkpoint");
            if (checkpointResponse.statusCode() != 200) throw responseError(checkpointResponse);
            reconcile(json.readValue(checkpointResponse.body(), Wire.Checkpoint.class));
            for (String pending : pending()) {
                if (paused) return;
                send(pending);
            }
            consecutiveFailures = 0;
            error = null;
            remote = true;
        } catch (IOException offline) {
            remote = false;
            retry("CENTRAL_UNAVAILABLE");
        } catch (InterruptedException stopped) {
            Thread.currentThread().interrupt();
            remote = false;
        } catch (SyncFailure failure) {
            remote = false;
            retry(failure.getMessage());
        } catch (RuntimeException invalid) {
            remote = false;
            retry("LOCAL_SYNC_ERROR");
        }
    }

    void reconcile(Wire.Checkpoint checkpoint) {
        if (checkpoint.epoch() != config.epoch() || checkpoint.seq() < 0) throw new SyncFailure("CHECKPOINT_EPOCH_MISMATCH");
        if (checkpoint.seq() > 0) {
            var hashes = db.queryForList("SELECT hash FROM outbox WHERE agent_id=? AND epoch=? AND seq=?", String.class,
                config.agentId(), config.epoch(), checkpoint.seq());
            if (hashes.isEmpty() || !hashes.getFirst().equals(checkpoint.hash())) throw new SyncFailure("CHECKPOINT_CONFLICT");
        }
        db.update("UPDATE outbox SET acknowledged_at=NULL WHERE agent_id=? AND epoch=? AND seq>? AND acknowledged_at IS NOT NULL",
            config.agentId(), config.epoch(), checkpoint.seq());
    }

    private List<String> pending() {
        return db.queryForList("""
            SELECT envelope FROM outbox WHERE agent_id=? AND epoch=? AND acknowledged_at IS NULL ORDER BY seq LIMIT 32
            """, String.class, config.agentId(), config.epoch());
    }

    private void send(String pending) throws IOException, InterruptedException {
        var event = json.readValue(pending, Wire.Envelope.class);
        var response = client.send(request("/sync/v1/events").header("Content-Type", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString(pending)).build(), HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() != 200) throw responseError(response);
        var receipt = json.readValue(response.body(), Wire.Receipt.class);
        if (!receipt.matches(event)) throw new SyncFailure("ACK_MISMATCH");
        if (discardAck.compareAndSet(true, false)) throw new SyncFailure("ACK_DROPPED_DEMO");
        db.update("UPDATE outbox SET acknowledged_at=now() WHERE message_id=? AND hash=?", event.messageId(), event.hash());
    }

    private HttpRequest.Builder request(String path) {
        return HttpRequest.newBuilder(URI.create(config.centralUrl() + path)).timeout(HTTP_TIMEOUT)
            .header("X-TMC-Agent", config.agentId()).header("X-TMC-Agent-Key", config.agentSecret());
    }

    private HttpResponse<String> get(String path) throws IOException, InterruptedException {
        return client.send(request(path).GET().build(), HttpResponse.BodyHandlers.ofString());
    }

    private SyncFailure responseError(HttpResponse<String> response) {
        try {
            String code = json.readTree(response.body()).path("error").asText();
            if (code.matches("[A-Z_]{3,50}")) return new SyncFailure(code);
        } catch (IOException ignored) { }
        return new SyncFailure("CENTRAL_HTTP_" + response.statusCode());
    }

    private void retry(String code) {
        error = code;
        int exponent = Math.min(consecutiveFailures++, 5);
        long milliseconds = Math.min(6000, 180L << exponent) + ThreadLocalRandom.current().nextLong(200);
        retryAtNanos = System.nanoTime() + Duration.ofMillis(milliseconds).toNanos();
    }

    private static class SyncFailure extends RuntimeException { SyncFailure(String reason) { super(reason); } }
}

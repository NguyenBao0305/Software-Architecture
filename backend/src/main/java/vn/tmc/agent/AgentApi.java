package vn.tmc.agent;

import java.time.Clock;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.web.bind.annotation.*;
import vn.tmc.TmcApplication.Settings;
import vn.tmc.shared.ApiError;
import vn.tmc.shared.Wire;

@RestController
@Profile("agent")
class AgentApi implements ApplicationRunner {
    record Scan(UUID request_id, String qr_token, String device_timestamp) {}
    record Status(String factory_id, String station_id, String direction, String mode, Instant policy_expires_at,
                  long backlog, String sync_error) {}
    record Control(Boolean pause_wan, Boolean drop_next_ack, GateSimulator.Mode gate_mode) {}
    private final ScanStore scans;
    private final GateDispatch gates;
    private final GateTransactions transactions;
    private final GatePort gate;
    private final SyncWorker sync;
    private final AgentPolicy policy;
    private final JdbcTemplate db;
    private final Settings config;
    private final Clock clock;
    private final String inboundKey;
    private final String outboundKey;
    private final String opsDigest;

    AgentApi(ScanStore scans, GateDispatch gates, GateTransactions transactions, GatePort gate, SyncWorker sync,
             AgentPolicy policy, JdbcTemplate db, Settings config, Clock clock, @Value("${TMC_IN_KEY:}") String inboundKey,
             @Value("${TMC_OUT_KEY:}") String outboundKey, @Value("${TMC_OPS_KEY:}") String opsKey) {
        this.scans = scans;
        this.gates = gates;
        this.transactions = transactions;
        this.gate = gate;
        this.sync = sync;
        this.policy = policy;
        this.db = db;
        this.config = config;
        this.clock = clock;
        this.inboundKey = inboundKey;
        this.outboundKey = outboundKey;
        this.opsDigest = opsKey.isBlank() ? null : Wire.sha256(opsKey);
    }

    @Override
    public void run(ApplicationArguments args) {
        if (config.agentSecret().isBlank()) throw new IllegalStateException("Agent secret is required");
        if (config.demoControls()) {
            if (inboundKey.isBlank() || outboundKey.isBlank() || opsDigest == null) throw new IllegalStateException("Configure demo keys");
            seed("IN", inboundKey);
            seed("OUT", outboundKey);
        }
        db.update("INSERT INTO sync_counter(agent_id,epoch) VALUES (?,?) ON CONFLICT DO NOTHING", config.agentId(), config.epoch());
        transactions.recover();
        policy.load();
        sync.start();
    }

    private void seed(String direction, String key) {
        db.update("INSERT INTO station(station_id,factory_id,direction,secret_digest) VALUES (?,?,?,?) ON CONFLICT DO NOTHING",
            config.factory() + "-" + direction + "-01", config.factory(), direction, Wire.sha256(key));
    }

    @GetMapping("/health")
    Map<String, String> health() {
        db.queryForObject("SELECT 1", Integer.class);
        return Map.of("status", "UP", "node", config.agentId());
    }

    @GetMapping("/agent/v1/status")
    Status status(@RequestHeader(value = "X-TMC-Station", required = false) String station,
                  @RequestHeader(value = "X-TMC-Station-Key", required = false) String secret) {
        var settings = scans.station(station, secret, false);
        long backlog = db.queryForObject("SELECT count(*) FROM outbox WHERE agent_id=? AND epoch=? AND acknowledged_at IS NULL",
            Long.class, config.agentId(), config.epoch());
        String mode = !policy.ready(clock.instant()) ? "HALTED" : sync.online() ? "ONLINE" : "LOCAL";
        return new Status(config.factory(), settings.id(), settings.direction(), mode, policy.expiresAt(), backlog, sync.error());
    }

    @PostMapping(path = "/agent/v1/scans", consumes = MediaType.APPLICATION_JSON_VALUE)
    ScanStore.Attempt scan(@RequestHeader(value = "X-TMC-Station", required = false) String station,
                           @RequestHeader(value = "X-TMC-Station-Key", required = false) String secret, @RequestBody Scan request) {
        if (request.request_id() == null || request.qr_token() == null || request.qr_token().isBlank() || request.qr_token().length() > 3000) {
            throw new ApiError(422, "INVALID_SCAN");
        }
        var decision = scans.accept(station, secret, request.request_id(), request.qr_token());
        gates.dispatch(decision.dispatch());
        return scans.lookup(station, secret, request.request_id());
    }

    @GetMapping("/agent/v1/scans/{requestId}")
    ScanStore.Attempt lookup(@RequestHeader(value = "X-TMC-Station", required = false) String station,
                             @RequestHeader(value = "X-TMC-Station-Key", required = false) String secret, @PathVariable UUID requestId) {
        return scans.lookup(station, secret, requestId);
    }

    @PostMapping(path = "/agent/v1/demo", consumes = MediaType.APPLICATION_JSON_VALUE)
    Map<String, String> controls(@RequestHeader(value = "X-TMC-Ops-Key", required = false) String key, @RequestBody Control control) {
        if (!config.demoControls()) throw new ApiError(404, "DEMO_DISABLED");
        authorizeOperator(key);
        if (control.pause_wan() != null) sync.pause(control.pause_wan());
        if (Boolean.TRUE.equals(control.drop_next_ack())) sync.dropNextAck();
        if (control.gate_mode() != null) {
            if (gate instanceof GateSimulator simulator) simulator.mode(control.gate_mode());
            if (gate instanceof HttpGate controller) controller.mode(control.gate_mode());
        }
        return Map.of("status", "APPLIED");
    }

    @PostMapping("/agent/v1/gate-commands/{command}/reconcile")
    Map<String, String> reconcile(@RequestHeader(value = "X-TMC-Ops-Key", required = false) String key, @PathVariable UUID command) {
        authorizeOperator(key);
        return Map.of("command_id", command.toString(), "status", gates.reconcile(command));
    }

    private void authorizeOperator(String key) {
        if (opsDigest == null || !Wire.matchesSecret(key, opsDigest)) throw new ApiError(403, "OPERATOR_REQUIRED");
    }
}

@Configuration
@Profile("agent")
class AgentSecurity {
    @Bean
    SecurityFilterChain agentChain(HttpSecurity http) throws Exception {
        return http.csrf(csrf -> csrf.disable()).sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .authorizeHttpRequests(a -> a.requestMatchers("/agent/v1/**", "/health", "/error").permitAll().anyRequest().denyAll()).build();
    }
}

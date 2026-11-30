package vn.tmc.central;

import java.security.Principal;
import java.util.List;
import java.util.Map;
import org.springframework.context.annotation.Profile;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import vn.tmc.shared.ApiError;
import vn.tmc.shared.Wire;

@RestController
@Profile("central")
class CentralApi {
    record TokenRequest(String factory_id) {}
    record PolicyResponse(String snapshot) {}
    private final CentralStore store;
    private final InboxReceiver inbox;
    private final JdbcTemplate db;

    CentralApi(CentralStore store, InboxReceiver inbox, JdbcTemplate db) {
        this.store = store;
        this.inbox = inbox;
        this.db = db;
    }

    @GetMapping("/health")
    Map<String, String> health() {
        db.queryForObject("SELECT 1", Integer.class);
        return Map.of("status", "UP", "node", "central");
    }

    @GetMapping("/api/v1/me")
    CentralStore.Account me(Principal user) { return store.account(user.getName()); }

    @PostMapping(path = "/api/v1/me/qr-tokens", consumes = MediaType.APPLICATION_JSON_VALUE)
    ResponseEntity<CentralStore.QrToken> token(Principal user, @RequestBody TokenRequest request) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(store.issue(user.getName(), request.factory_id()));
    }

    @GetMapping("/api/v1/me/attendance")
    List<CentralStore.Attendance> mine(Principal user, @RequestParam(required = false) String month,
        @RequestParam(name = "employee_id", required = false) String employeeId,
        @RequestParam(name = "factory_id", required = false) String factory) {
        return store.attendance(user.getName(), month, employeeId, factory);
    }

    @GetMapping("/api/v1/admin/agents")
    List<Map<String, Object>> agents() {
        return db.queryForList("SELECT agent_id,factory_id,epoch,last_seq FROM agent_registry ORDER BY agent_id");
    }

    @GetMapping("/sync/v1/policy")
    ResponseEntity<PolicyResponse> policy(@RequestHeader(value = "X-TMC-Agent", required = false) String id,
        @RequestHeader(value = "X-TMC-Agent-Key", required = false) String secret,
        @RequestParam(name = "since_version", defaultValue = "0") long since) {
        String snapshot = store.policy(store.authenticate(id, secret), since);
        return snapshot == null ? ResponseEntity.noContent().build()
            : ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(new PolicyResponse(snapshot));
    }

    @GetMapping("/sync/v1/checkpoint")
    Wire.Checkpoint checkpoint(@RequestHeader(value = "X-TMC-Agent", required = false) String id,
        @RequestHeader(value = "X-TMC-Agent-Key", required = false) String secret) {
        return inbox.checkpoint(store.authenticate(id, secret));
    }

    @PostMapping(path = "/sync/v1/events", consumes = MediaType.APPLICATION_JSON_VALUE)
    Wire.Receipt event(@RequestHeader(value = "X-TMC-Agent", required = false) String id,
        @RequestHeader(value = "X-TMC-Agent-Key", required = false) String secret, @RequestBody Wire.Envelope event) {
        return inbox.accept(store.authenticate(id, secret), event);
    }
}

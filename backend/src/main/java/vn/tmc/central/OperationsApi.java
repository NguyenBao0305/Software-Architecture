package vn.tmc.central;

import java.security.Principal;
import java.util.List;
import java.util.Map;
import org.springframework.context.annotation.Profile;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import vn.tmc.shared.ApiError;

@RestController
@Profile("central")
class OperationsApi {
    private final CentralStore store;
    private final JdbcTemplate db;

    OperationsApi(CentralStore store, JdbcTemplate db) { this.store = store; this.db = db; }

    @GetMapping("/api/v1/reports/attendance")
    ResponseEntity<List<Map<String, Object>>> attendance(Principal user, @RequestParam(required = false) String month,
        @RequestParam(name = "factory_id") String factory, @RequestParam(defaultValue = "0") int page) {
        var account = scoped(user, factory);
        var period = store.period(month);
        if (page < 0 || page > 100_000) throw new ApiError(422, "INVALID_PAGE");
        var rows = db.queryForList("""
            SELECT a.event_id,a.employee_ref,a.factory_id,a.station_id,a.occurred_at,a.direction,a.gate_status,a.source
            FROM attendance a JOIN employee e USING(employee_ref)
            WHERE a.factory_id=? AND a.occurred_at>=? AND a.occurred_at<? AND EXISTS (
                SELECT 1 FROM portal_scope s WHERE s.username=? AND s.factory_id=a.factory_id
                AND ((?='HR' AND s.department='') OR s.department=e.department))
            ORDER BY a.occurred_at DESC,a.event_id DESC LIMIT 200 OFFSET ?
            """, factory, period.start(), period.end(), user.getName(), account.role(), page * 200);
        return noStore(rows);
    }

    @GetMapping("/api/v1/reports/summary")
    ResponseEntity<List<Map<String, Object>>> summary(Principal user, @RequestParam(required = false) String month,
        @RequestParam(name = "factory_id") String factory) {
        scoped(user, factory);
        var period = store.period(month);
        return noStore(db.queryForList("""
            SELECT factory_id,direction,count(*) AS total,
                count(*) FILTER (WHERE gate_status<>'EXECUTED') AS gate_exceptions
            FROM attendance WHERE factory_id=? AND occurred_at>=? AND occurred_at<? GROUP BY factory_id,direction ORDER BY direction
            """, factory, period.start(), period.end()));
    }

    @GetMapping("/api/v1/audit")
    ResponseEntity<List<Map<String, Object>>> audit(Principal user, @RequestParam(name = "factory_id") String factory) {
        scoped(user, factory);
        return noStore(db.queryForList("""
            SELECT id,actor,action,outcome,reference AS correlation_id,created_at,factory_id
            FROM audit_entry WHERE factory_id=? ORDER BY id DESC LIMIT 100
            """, factory));
    }

    private CentralStore.Account scoped(Principal user, String factory) {
        var account = store.account(user.getName());
        if (!List.of("BD", "LA").contains(factory)) throw new ApiError(422, "INVALID_FACTORY");
        if (!List.of("ADMIN", "SYSTEM_ADMIN").contains(account.role()) && !account.factories().contains(factory)) {
            throw new ApiError(403, "FORBIDDEN_SCOPE");
        }
        return account;
    }

    private ResponseEntity<List<Map<String, Object>>> noStore(List<Map<String, Object>> value) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(value);
    }
}

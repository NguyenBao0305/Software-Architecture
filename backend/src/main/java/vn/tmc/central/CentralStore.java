package vn.tmc.central;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.Files;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import vn.tmc.TmcApplication.Settings;
import vn.tmc.shared.ApiError;
import vn.tmc.shared.SignedDocuments;
import vn.tmc.shared.SqlSupport;
import vn.tmc.shared.Wire;

@Service
@Profile("central")
class CentralStore implements ApplicationRunner {
    record Agent(String id, String factory, int epoch, long lastSeq, String digest) {}
    record Employee(String id, String name, List<String> factories) {}
    record QrToken(String token, Instant expires_at) {}
    record Attendance(UUID event_id, String factory_id, String station_id, String direction, Instant occurred_at,
                      String gate_status) {}
    private record Snapshot(long version, String hash, Instant expiresAt, String body) {}
    private static final ZoneId TMC_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private final JdbcTemplate db;
    private final ObjectMapper json;
    private final SignedDocuments signed;
    private final PrivateKey privateKey;
    private final PublicKey publicKey;
    private final Settings config;
    private final Clock clock;
    private final PasswordEncoder passwords;
    private final String bdSecret;
    private final String laSecret;

    CentralStore(JdbcTemplate db, ObjectMapper json, Settings config, Clock clock, PasswordEncoder passwords,
                 @Value("${TMC_BD_AGENT_SECRET:}") String bdSecret, @Value("${TMC_LA_AGENT_SECRET:}") String laSecret) throws Exception {
        this.db = db;
        this.json = json;
        this.config = config;
        this.clock = clock;
        this.passwords = passwords;
        this.bdSecret = bdSecret;
        this.laSecret = laSecret;
        signed = new SignedDocuments(json);
        privateKey = SignedDocuments.privateKey(config.signingKey());
        publicKey = SignedDocuments.publicKey(Files.readString(config.verificationKey()).strip());
        signed.verify(signed.sign(SignedDocuments.POLICY, true, privateKey, publicKey), SignedDocuments.POLICY,
            publicKey, Boolean.class);
    }

    @Override
    public void run(ApplicationArguments args) {
        if (!config.demoControls()) return;
        if (config.demoPassword().isBlank() || bdSecret.isBlank() || laSecret.isBlank()) {
            throw new IllegalStateException("Demo credentials must be configured");
        }
        seedEmployee("EMP-DEMO-01", "Nhân viên demo Bình Dương", "employee1", "BD");
        seedEmployee("EMP-DEMO-02", "Nhân viên demo Long An", "employee2", "LA");
        seedUser("admin", null, "ADMIN");
        seedAgent("BD-01", "BD", bdSecret);
        seedAgent("LA-01", "LA", laSecret);
    }

    private void seedEmployee(String id, String name, String username, String factory) {
        db.update("INSERT INTO employee(employee_ref,display_name) VALUES (?,?) ON CONFLICT DO NOTHING", id, name);
        db.update("INSERT INTO employee_access(employee_ref,factory_id) VALUES (?,?) ON CONFLICT DO NOTHING", id, factory);
        seedUser(username, id, "EMPLOYEE");
    }

    private void seedUser(String username, String id, String role) {
        db.update("INSERT INTO portal_user(username,password_hash,employee_ref,role) VALUES (?,?,?,?) ON CONFLICT DO NOTHING",
            username, passwords.encode(config.demoPassword()), id, role);
    }

    private void seedAgent(String id, String factory, String secret) {
        db.update("INSERT INTO agent_registry(agent_id,factory_id,epoch,secret_digest) VALUES (?,?,1,?) ON CONFLICT DO NOTHING",
            id, factory, Wire.sha256(secret));
    }

    Agent authenticate(String id, String secret) {
        var agent = getAgent(id, false);
        if (agent == null || !Wire.matchesSecret(secret, agent.digest())) throw new ApiError(401, "DEVICE_UNAUTHENTICATED");
        return agent;
    }

    Agent getAgent(String id, boolean lock) {
        return db.query("SELECT * FROM agent_registry WHERE agent_id=?" + (lock ? " FOR UPDATE" : ""),
            (rs, row) -> new Agent(rs.getString("agent_id"), rs.getString("factory_id"), rs.getInt("epoch"),
                rs.getLong("last_seq"), rs.getString("secret_digest")), id).stream().findFirst().orElse(null);
    }

    Employee employee(String username) {
        return db.query("""
            SELECT e.* FROM portal_user u JOIN employee e USING(employee_ref)
            WHERE u.username=? AND u.enabled AND e.active
            """, (rs, row) -> new Employee(rs.getString("employee_ref"), rs.getString("display_name"), List.of()), username)
            .stream().findFirst().map(e -> new Employee(e.id(), e.name(), db.queryForList(
                "SELECT factory_id FROM employee_access WHERE employee_ref=? ORDER BY factory_id", String.class, e.id())))
            .orElseThrow(() -> new ApiError(403, "EMPLOYEE_INACTIVE"));
    }

    @Transactional
    public QrToken issue(String username, String factory) {
        Employee person = employee(username);
        if (!person.factories().contains(factory)) throw new ApiError(403, "FACTORY_FORBIDDEN");
        long now = clock.instant().getEpochSecond();
        long expires = now + config.qrTtlSeconds();
        String jti = UUID.randomUUID().toString();
        var claims = new SignedDocuments.Qr(SignedDocuments.ISSUER, person.id(), factory, jti, now, now, expires, 1);
        SqlSupport.audit(db, username, "ISSUE_QR", "ISSUED", factory);
        return new QrToken(signed.sign(SignedDocuments.QR, claims, privateKey, publicKey), Instant.ofEpochSecond(expires));
    }

    List<Attendance> attendance(String username, String month) {
        Employee person = employee(username);
        YearMonth period = month == null ? YearMonth.now(clock.withZone(TMC_ZONE)) : YearMonth.parse(month);
        Instant start = period.atDay(1).atStartOfDay(TMC_ZONE).toInstant();
        Instant end = period.plusMonths(1).atDay(1).atStartOfDay(TMC_ZONE).toInstant();
        return db.query("""
            SELECT * FROM attendance WHERE employee_ref=? AND occurred_at>=? AND occurred_at<?
            ORDER BY occurred_at DESC,event_id DESC LIMIT 200
            """, (rs, row) -> new Attendance(rs.getObject("event_id", UUID.class), rs.getString("factory_id"),
            rs.getString("station_id"), rs.getString("direction"), rs.getObject("occurred_at", OffsetDateTime.class).toInstant(),
            rs.getString("gate_status")), person.id(), SqlSupport.utc(start), SqlSupport.utc(end));
    }

    @Transactional
    public String policy(Agent identity, long since) {
        Agent agent = getAgent(identity.id(), true);
        if (agent == null || agent.epoch() != identity.epoch()) throw new ApiError(403, "STALE_AGENT");
        if (since < 0 || since >= Wire.MAX_SAFE_INTEGER) throw new ApiError(422, "INVALID_POLICY_VERSION");
        Instant now = Instant.ofEpochSecond(clock.instant().getEpochSecond());
        List<String> employees = db.queryForList("""
            SELECT e.employee_ref FROM employee e JOIN employee_access a USING(employee_ref)
            WHERE e.active AND a.factory_id=? ORDER BY e.employee_ref
            """, String.class, agent.factory());
        String hash = Wire.sha256(Wire.canonical(json.valueToTree(List.of(employees, SignedDocuments.encoded(publicKey)))));
        Snapshot current = db.query("SELECT * FROM policy_snapshot WHERE factory_id=?", (rs, row) -> new Snapshot(
            rs.getLong("version"), rs.getString("content_hash"), rs.getObject("expires_at", OffsetDateTime.class).toInstant(),
            rs.getString("signed_body")), agent.factory()).stream().findFirst().orElse(null);
        if (current != null && current.hash().equals(hash) && since <= current.version()
            && now.plusSeconds(Math.min(60, config.policyTtlSeconds() / 4)).isBefore(current.expiresAt())) {
            return since == current.version() ? null : current.body();
        }
        long version = Math.max(clock.millis(), Math.max(since, current == null ? 0 : current.version()) + 1);
        Instant expires = now.plusSeconds(config.policyTtlSeconds());
        String body = signed.sign(SignedDocuments.POLICY, new SignedDocuments.Policy(SignedDocuments.ISSUER, agent.factory(),
            version, now.getEpochSecond(), expires.getEpochSecond(), 1, employees, SignedDocuments.encoded(publicKey)),
            privateKey, publicKey);
        db.update("""
            INSERT INTO policy_snapshot(factory_id,version,content_hash,expires_at,signed_body) VALUES (?,?,?,?,?)
            ON CONFLICT (factory_id) DO UPDATE SET version=excluded.version, content_hash=excluded.content_hash,
            expires_at=excluded.expires_at, signed_body=excluded.signed_body
            """, agent.factory(), version, hash, SqlSupport.utc(expires), body);
        return body;
    }
}

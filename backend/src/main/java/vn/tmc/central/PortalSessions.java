package vn.tmc.central;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.util.Base64;
import java.util.Map;
import org.springframework.context.annotation.Profile;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.filter.OncePerRequestFilter;
import vn.tmc.TmcApplication.Settings;
import vn.tmc.shared.ApiError;
import vn.tmc.shared.SqlSupport;
import vn.tmc.shared.Wire;

@Service
@Profile("central")
class PortalSessions {
    record Session(String access_token, Instant expires_at) {}
    private final SecureRandom random = new SecureRandom();
    private final JdbcTemplate db;
    private final Clock clock;

    PortalSessions(JdbcTemplate db, Clock clock) { this.db = db; this.clock = clock; }

    @Transactional
    public Session create(String username) {
        byte[] entropy = new byte[32];
        random.nextBytes(entropy);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(entropy);
        Instant expiry = clock.instant().plusSeconds(3600);
        db.update("DELETE FROM portal_session WHERE expires_at<=?", SqlSupport.utc(clock.instant()));
        db.update("INSERT INTO portal_session(token_hash,username,expires_at) VALUES (?,?,?)",
            Wire.sha256(token), username, SqlSupport.utc(expiry));
        SqlSupport.audit(db, username, "LOGIN", "ISSUED", "PORTAL");
        return new Session(token, expiry);
    }

    String owner(String token) {
        if (token == null) return null;
        return db.queryForList("SELECT username FROM portal_session WHERE token_hash=? AND expires_at>?",
            String.class, Wire.sha256(token), SqlSupport.utc(clock.instant())).stream().findFirst().orElse(null);
    }

    void revoke(String token) {
        if (token != null) db.update("DELETE FROM portal_session WHERE token_hash=?", Wire.sha256(token));
    }

    static String bearer(String header) {
        if (header == null || !header.startsWith("Bearer ")) return null;
        String token = header.substring(7);
        return token.matches("[A-Za-z0-9_-]{43}") ? token : null;
    }
}

final class PortalBearerFilter extends OncePerRequestFilter {
    private final PortalSessions sessions;
    private final UserDetailsService users;

    PortalBearerFilter(PortalSessions sessions, UserDetailsService users) { this.sessions = sessions; this.users = users; }

    @Override
    protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
        throws ServletException, IOException {
        String username = sessions.owner(PortalSessions.bearer(req.getHeader("Authorization")));
        if (username != null) {
            try {
                var account = users.loadUserByUsername(username);
                if (account.isEnabled()) SecurityContextHolder.getContext().setAuthentication(
                    UsernamePasswordAuthenticationToken.authenticated(account.getUsername(), null, account.getAuthorities()));
            } catch (UsernameNotFoundException removed) { SecurityContextHolder.clearContext(); }
        }
        chain.doFilter(req, res);
    }
}

@RestController
@Profile("central")
class PortalSessionApi {
    record Login(String username, String password) {}
    private final PortalSessions sessions;
    private final AuthenticationManager auth;
    private final Settings config;

    PortalSessionApi(PortalSessions sessions, AuthenticationManager auth, Settings config) {
        this.sessions = sessions; this.auth = auth; this.config = config;
    }

    @PostMapping("/api/v1/dev/login")
    ResponseEntity<PortalSessions.Session> login(@RequestBody Login body) {
        if (!config.demoControls()) throw new ApiError(404, "DEMO_DISABLED");
        if (body.username() == null || body.password() == null || body.username().length() > 80
            || body.password().length() > 72) throw new ApiError(401, "INVALID_CREDENTIALS");
        try {
            var user = auth.authenticate(UsernamePasswordAuthenticationToken.unauthenticated(body.username(), body.password()));
            return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(sessions.create(user.getName()));
        } catch (AuthenticationException invalid) { throw new ApiError(401, "INVALID_CREDENTIALS"); }
    }

    @PostMapping("/api/v1/dev/logout")
    Map<String, String> logout(@RequestHeader(value = "Authorization", required = false) String credential) {
        sessions.revoke(PortalSessions.bearer(credential));
        return Map.of("status", "REVOKED");
    }
}

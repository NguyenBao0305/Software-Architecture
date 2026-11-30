package vn.tmc.central;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.ProviderManager;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.www.BasicAuthenticationFilter;

@Profile("central")
@Configuration
class CentralSecurity {
    @Bean
    PasswordEncoder passwordEncoder() { return new BCryptPasswordEncoder(); }

    @Bean
    UserDetailsService users(JdbcTemplate db) {
        return name -> db.query("SELECT * FROM portal_user WHERE username=?", (rs, row) -> User.withUsername(name)
            .password(rs.getString("password_hash")).roles(rs.getString("role"))
            .disabled(!rs.getBoolean("enabled")).build(), name).stream().findFirst()
            .orElseThrow(() -> new UsernameNotFoundException("Account not found"));
    }

    @Bean
    AuthenticationManager portalAuthentication(UserDetailsService users, PasswordEncoder passwords) {
        var provider = new DaoAuthenticationProvider(users);
        provider.setPasswordEncoder(passwords);
        return new ProviderManager(provider);
    }

    @Bean
    SecurityFilterChain centralChain(HttpSecurity http, PortalSessions sessions, UserDetailsService users,
                                     AuthenticationManager manager) throws Exception {
        return http.csrf(csrf -> csrf.disable()).sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .authenticationManager(manager).addFilterBefore(new PortalBearerFilter(sessions, users), BasicAuthenticationFilter.class)
            .authorizeHttpRequests(a -> a.requestMatchers("/api/v1/dev/login").permitAll()
                .requestMatchers("/api/v1/dev/logout", "/api/v1/me").authenticated()
                .requestMatchers("/api/v1/me/**").hasRole("EMPLOYEE")
                .requestMatchers("/api/v1/admin/**").hasAnyRole("ADMIN", "SYSTEM_ADMIN")
                .requestMatchers("/api/v1/reports/attendance").hasAnyRole("HR", "SUPERVISOR")
                .requestMatchers("/api/v1/reports/summary").hasRole("EXECUTIVE")
                .requestMatchers("/api/v1/audit").hasAnyRole("ADMIN", "SYSTEM_ADMIN", "SECURITY_GUARD")
                .requestMatchers("/sync/v1/**", "/health", "/error").permitAll().anyRequest().denyAll())
            .httpBasic(Customizer.withDefaults()).build();
    }
}

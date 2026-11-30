package vn.tmc.central;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;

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
    SecurityFilterChain centralChain(HttpSecurity http) throws Exception {
        return http.csrf(csrf -> csrf.disable()).sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .authorizeHttpRequests(a -> a.requestMatchers("/api/v1/me/**").hasRole("EMPLOYEE")
                .requestMatchers("/api/v1/admin/**").hasRole("ADMIN")
                .requestMatchers("/sync/v1/**", "/health", "/error").permitAll().anyRequest().denyAll())
            .httpBasic(Customizer.withDefaults()).build();
    }
}

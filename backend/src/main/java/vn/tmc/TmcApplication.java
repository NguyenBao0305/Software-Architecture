package vn.tmc;

import java.nio.file.Path;
import java.time.Clock;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.scheduling.annotation.EnableScheduling;
import vn.tmc.shared.SignedDocuments;

@SpringBootApplication
@EnableScheduling
@EnableConfigurationProperties(TmcApplication.Settings.class)
public class TmcApplication {
    public static void main(String[] args) throws Exception {
        if (args.length == 3 && args[0].equals("keygen")) {
            SignedDocuments.generate(Path.of(args[1]), Path.of(args[2]));
            return;
        }
        SpringApplication.run(TmcApplication.class, args);
    }

    @Bean
    Clock clock() { return Clock.systemUTC(); }

    @ConfigurationProperties("tmc")
    public record Settings(String factory, String agentId, int epoch, String centralUrl, String agentSecret,
                           Path signingKey, Path verificationKey, int qrTtlSeconds, int policyTtlSeconds,
                           String demoPassword, boolean demoControls) {
        public Settings {
            if (qrTtlSeconds < 1 || qrTtlSeconds > 120 || policyTtlSeconds < 1 || policyTtlSeconds > 14400) {
                throw new IllegalArgumentException("Invalid QR or policy lifetime");
            }
        }
    }
}

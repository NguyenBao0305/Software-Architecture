package vn.tmc.agent;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Clock;
import java.time.Duration;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import vn.tmc.shared.ApiError;

@Component
@Profile("agent")
@ConditionalOnProperty(name = "tmc.gate-adapter", havingValue = "http")
class HttpGate implements GatePort {
    private static final int MAX_WAIT_MS = 400;
    private final HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofMillis(MAX_WAIT_MS)).build();
    private final URI base;
    private final Clock clock;
    private final ObjectMapper json;

    HttpGate(@Value("${tmc.gate-url}") URI base, Clock clock, ObjectMapper json) {
        if (base.getHost() == null || !java.util.Set.of("http", "https").contains(base.getScheme())) {
            throw new IllegalArgumentException("Configure the gate HTTP URL");
        }
        this.base = base;
        this.clock = clock;
        this.json = json;
    }

    @Override
    public Result open(Command command) {
        try {
            String body = json.writeValueAsString(Map.of("command_id", command.id(), "station_id", command.station(),
                "action", "OPEN", "direction", command.direction(), "expires_at", command.expiresAt().toInstant().toString()));
            long remaining = Duration.between(clock.instant(), command.expiresAt().toInstant()).toMillis();
            if (remaining <= 0) return Result.EXPIRED_UNSENT;
            return state(command.id(), request("/v1/commands").POST(HttpRequest.BodyPublishers.ofString(body)),
                Math.min(MAX_WAIT_MS, remaining));
        } catch (IOException failure) { return Result.UNKNOWN; }
    }

    @Override
    public Result query(UUID command) {
        return state(command, request("/v1/commands/" + command).GET(), MAX_WAIT_MS);
    }

    void mode(GateSimulator.Mode mode) {
        String value = switch (mode) {
            case EXECUTED -> "executed";
            case ACCEPTED -> "accepted-only";
            case REJECTED -> "rejected";
            case LOST_RESPONSE -> "response-lost";
        };
        var req = request("/control/config").PUT(HttpRequest.BodyPublishers.ofString("{\"mode\":\"" + value + "\"}"));
        var response = send(req, MAX_WAIT_MS);
        if (response == null || response.statusCode() != 200) throw new ApiError(503, "SIMULATOR_UNAVAILABLE");
    }

    private Result state(UUID command, HttpRequest.Builder request, long timeoutMs) {
        var response = send(request, timeoutMs);
        if (response == null || !java.util.Set.of(200, 202, 409).contains(response.statusCode())) return Result.UNKNOWN;
        try {
            var body = json.readTree(response.body());
            if (!command.toString().equals(body.path("command_id").asText())) return Result.UNKNOWN;
            return switch (body.path("state").asText()) {
                case "RECEIVED" -> Result.ACCEPTED;
                case "EXECUTED" -> Result.EXECUTED;
                case "REJECTED" -> Result.REJECTED;
                case "EXPIRED" -> Result.EXPIRED;
                default -> Result.UNKNOWN;
            };
        } catch (IOException invalid) { return Result.UNKNOWN; }
    }

    private HttpRequest.Builder request(String path) {
        return HttpRequest.newBuilder(base.resolve(path)).header("Content-Type", "application/json");
    }

    private HttpResponse<String> send(HttpRequest.Builder request, long timeoutMs) {
        var response = client.sendAsync(request.timeout(Duration.ofMillis(timeoutMs)).build(), HttpResponse.BodyHandlers.ofString());
        try { return response.get(timeoutMs, TimeUnit.MILLISECONDS); }
        catch (InterruptedException stopped) {
            Thread.currentThread().interrupt();
            return null;
        } catch (ExecutionException | TimeoutException unavailable) { return null; }
        finally { if (!response.isDone()) response.cancel(true); }
    }
}

package vn.tmc.shared;

import static org.junit.jupiter.api.Assertions.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.security.KeyPairGenerator;
import java.util.Base64;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class ProtocolTest {
    private final ObjectMapper json = new ObjectMapper();

    @Test
    void publishedEnvelopeMatchesTheReportHashAndAckIdentity() throws Exception {
        String fixture = """
            {"schema_version":1,"type":"attendance.recorded","message_id":"8e623ed1-5174-4522-9b98-e508bd6ce3e2",
            "agent_id":"BD-01","factory_id":"BD","epoch":1,"seq":1,"payload":{
            "event_id":"540e91a6-e14d-4e38-8e3a-79efaf5063ec","station_id":"BD-IN-01","employee_ref":"EMP-DEMO-01",
            "direction":"IN","occurred_at":"2026-11-26T23:30:00Z","source":"SCAN_ACCEPTED",
            "command_id":"e110d66a-4d4f-4c2c-b786-8b857f3dbc43"},
            "hash":"c86ec34c8f18714a7cde879aef5163fd6f9206df1aade4da7fd3fef3643f4110"}
            """;
        var event = json.readValue(fixture, Wire.Envelope.class);
        assertEquals(event.hash(), event.digest(json));
        assertTrue(Wire.Receipt.from("DUPLICATE", event).matches(event));
        assertFalse(new Wire.Receipt("COMMITTED", event.messageId(), event.agentId(), event.epoch(), event.seq() + 1,
            event.hash()).matches(event));
    }

    @Test
    void onlyTheExpectedIssuerKeyAndDocumentTypeCanVerifyTheOriginalSignedBytes() throws Exception {
        var generator = KeyPairGenerator.getInstance("Ed25519");
        var keys = generator.generateKeyPair();
        var unrelated = generator.generateKeyPair();
        var signer = new SignedDocuments(json);
        var claims = new SignedDocuments.Qr(SignedDocuments.ISSUER, "EMP-DEMO-01", "BD", UUID.randomUUID().toString(),
            10, 10, 40, 1);
        String token = signer.sign(SignedDocuments.QR, claims, keys.getPrivate(), keys.getPublic());
        assertEquals(claims, signer.verify(token, SignedDocuments.QR, keys.getPublic(), SignedDocuments.Qr.class));
        assertThrows(IllegalArgumentException.class, () -> signer.verify(token, SignedDocuments.POLICY, keys.getPublic(), SignedDocuments.Qr.class));
        assertThrows(IllegalArgumentException.class, () -> signer.verify(token, SignedDocuments.QR, unrelated.getPublic(), SignedDocuments.Qr.class));
        var parts = token.split("\\.");
        var modified = new String(Base64.getUrlDecoder().decode(parts[1]), StandardCharsets.UTF_8).replace("\"BD\"", "\"LA\"");
        String mismatched = parts[0] + "." + Base64.getUrlEncoder().withoutPadding().encodeToString(modified.getBytes(StandardCharsets.UTF_8)) + "." + parts[2];
        assertThrows(IllegalArgumentException.class, () -> signer.verify(mismatched, SignedDocuments.QR, keys.getPublic(), SignedDocuments.Qr.class));
    }
}

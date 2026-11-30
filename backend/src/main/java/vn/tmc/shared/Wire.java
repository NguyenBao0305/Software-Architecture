package vn.tmc.shared;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.TreeMap;
import java.util.UUID;

public final class Wire {
    public static final long MAX_SAFE_INTEGER = 9007199254740991L;
    private Wire() {}

    public record Envelope(@JsonProperty("schema_version") int version, String type,
                           @JsonProperty("message_id") UUID messageId, @JsonProperty("agent_id") String agentId,
                           @JsonProperty("factory_id") String factory, int epoch, long seq, JsonNode payload, String hash) {
        public String digest(ObjectMapper json) {
            var unsigned = json.valueToTree(this);
            ((com.fasterxml.jackson.databind.node.ObjectNode) unsigned).remove("hash");
            return sha256(canonical(unsigned));
        }
    }

    public record Receipt(String status, @JsonProperty("message_id") UUID messageId,
                          @JsonProperty("agent_id") String agentId, int epoch, long seq, String hash) {
        public static Receipt from(String status, Envelope event) {
            return new Receipt(status, event.messageId(), event.agentId(), event.epoch(), event.seq(), event.hash());
        }
        public boolean matches(Envelope event) {
            return ("COMMITTED".equals(status) || "DUPLICATE".equals(status)) && equals(from(status, event));
        }
    }

    public record Checkpoint(int epoch, long seq, String hash) {}

    public static String sha256(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                .digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
    }

    public static boolean matchesSecret(String secret, String digest) {
        return secret != null && !secret.isBlank() && MessageDigest.isEqual(
            sha256(secret).getBytes(StandardCharsets.US_ASCII), digest.getBytes(StandardCharsets.US_ASCII));
    }

    // JCS for the v1 wire types. Fractional numbers are outside this contract.
    public static String canonical(JsonNode value) {
        if (value == null || value.isNull()) return "null";
        if (value.isBoolean()) return value.asText();
        if (value.isIntegralNumber() && value.canConvertToLong() && value.longValue() >= -MAX_SAFE_INTEGER
            && value.longValue() <= MAX_SAFE_INTEGER) return Long.toString(value.longValue());
        if (value.isTextual()) return quote(value.textValue());
        var items = new java.util.ArrayList<String>();
        if (value.isArray()) {
            value.forEach(child -> items.add(canonical(child)));
            return "[" + String.join(",", items) + "]";
        }
        if (value.isObject()) {
            var fields = new TreeMap<String, JsonNode>();
            value.fields().forEachRemaining(field -> fields.put(field.getKey(), field.getValue()));
            fields.forEach((key, child) -> items.add(quote(key) + ":" + canonical(child)));
            return "{" + String.join(",", items) + "}";
        }
        throw new IllegalArgumentException("Unsupported v1 JSON value");
    }

    private static String quote(String value) {
        var result = new StringBuilder().append('"');
        for (int i = 0; i < value.length();) {
            int cp = value.codePointAt(i);
            i += Character.charCount(cp);
            if (cp >= 0xd800 && cp <= 0xdfff) throw new IllegalArgumentException("Invalid Unicode");
            switch (cp) {
                case '"' -> result.append("\\\"");
                case '\\' -> result.append("\\\\");
                case '\b' -> result.append("\\b");
                case '\t' -> result.append("\\t");
                case '\n' -> result.append("\\n");
                case '\f' -> result.append("\\f");
                case '\r' -> result.append("\\r");
                default -> {
                    if (cp < 32) result.append(String.format("\\u%04x", cp));
                    else result.appendCodePoint(cp);
                }
            }
        }
        return result.append('"').toString();
    }
}

package vn.tmc.shared;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.security.KeyFactory;
import java.security.KeyPairGenerator;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.security.Signature;
import java.security.spec.PKCS8EncodedKeySpec;
import java.security.spec.X509EncodedKeySpec;
import java.util.Base64;
import java.util.Map;

public final class SignedDocuments {
    public static final String ISSUER = "tmc-central";
    public static final String POLICY = "tmc-policy+jwt";
    public static final String QR = "tmc-attendance-qr+jwt";
    private static final Base64.Encoder URL = Base64.getUrlEncoder().withoutPadding();
    private final ObjectMapper json;

    public SignedDocuments(ObjectMapper json) { this.json = json; }

    public record Qr(String iss, String sub, String aud, String jti, long iat, long nbf, long exp, int v) {}
    public record Policy(String iss, String factory_id, long version, long issued_at, long expires_at, int schema_version,
                         java.util.List<String> employees, String qr_key) {}

    public String sign(String type, Object value, PrivateKey privateKey, PublicKey publicKey) {
        try {
            String header = URL.encodeToString(json.writeValueAsBytes(Map.of("alg", algorithm(type), "typ", type, "kid", kid(publicKey))));
            String data = header + "." + URL.encodeToString(json.writeValueAsBytes(value));
            var signature = Signature.getInstance("Ed25519");
            signature.initSign(privateKey);
            signature.update(data.getBytes(StandardCharsets.US_ASCII));
            return data + "." + URL.encodeToString(signature.sign());
        } catch (Exception e) { throw new IllegalStateException("Signing failed", e); }
    }

    public <T> T verify(String compact, String expectedType, PublicKey publicKey, Class<T> type) {
        try {
            String[] parts = compact.split("\\.", -1);
            if (parts.length != 3 || !compact.matches("[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+")) throw new IllegalArgumentException();
            var header = json.readTree(Base64.getUrlDecoder().decode(parts[0]));
            if (header.size() != 3 || !algorithm(expectedType).equals(header.path("alg").asText())
                || !expectedType.equals(header.path("typ").asText()) || !kid(publicKey).equals(header.path("kid").asText())) {
                throw new IllegalArgumentException();
            }
            var signature = Signature.getInstance("Ed25519");
            signature.initVerify(publicKey);
            signature.update((parts[0] + "." + parts[1]).getBytes(StandardCharsets.US_ASCII));
            if (!signature.verify(Base64.getUrlDecoder().decode(parts[2]))) throw new IllegalArgumentException();
            return json.readValue(Base64.getUrlDecoder().decode(parts[1]), type);
        } catch (Exception e) { throw new IllegalArgumentException("Invalid signed document"); }
    }

    public static PublicKey publicKey(String encoded) throws Exception {
        return KeyFactory.getInstance("Ed25519").generatePublic(new X509EncodedKeySpec(Base64.getDecoder().decode(encoded)));
    }

    public static PrivateKey privateKey(Path path) throws Exception {
        return KeyFactory.getInstance("Ed25519").generatePrivate(
            new PKCS8EncodedKeySpec(Base64.getDecoder().decode(Files.readString(path).strip())));
    }

    public static String encoded(PublicKey key) { return Base64.getEncoder().encodeToString(key.getEncoded()); }
    private static String kid(PublicKey key) { return Wire.sha256(encoded(key)).substring(0, 24); }
    private static String algorithm(String type) { return QR.equals(type) ? "Ed25519" : "EdDSA"; }

    public static void generate(Path privatePath, Path publicPath) throws Exception {
        if (Files.exists(privatePath) && Files.exists(publicPath)) return;
        if (Files.exists(privatePath) || Files.exists(publicPath)) throw new IllegalStateException("Incomplete signing key pair");
        Files.createDirectories(privatePath.toAbsolutePath().getParent());
        Files.createDirectories(publicPath.toAbsolutePath().getParent());
        var keys = KeyPairGenerator.getInstance("Ed25519").generateKeyPair();
        Files.writeString(privatePath, Base64.getEncoder().encodeToString(keys.getPrivate().getEncoded()), StandardOpenOption.CREATE_NEW);
        Files.writeString(publicPath, encoded(keys.getPublic()), StandardOpenOption.CREATE_NEW);
    }
}

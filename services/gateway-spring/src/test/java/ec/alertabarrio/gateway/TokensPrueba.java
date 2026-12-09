package ec.alertabarrio.gateway;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/** Emisor de prueba con JCA estándar, independiente del decoder de Spring/Nimbus. */
final class TokensPrueba {
    static final byte[] CLAVE = "0123456789abcdef0123456789abcdef0123456789abcdef".getBytes(StandardCharsets.US_ASCII);
    static final String SECRETO = Base64.getEncoder().encodeToString(CLAVE);
    static final String USUARIO = "3f1a2b4c-5d6e-4f70-8a91-b2c3d4e5f607";
    static Map<String, Object> claims(String rol) {
        long ahora = Instant.now().getEpochSecond();
        var claims = new LinkedHashMap<String, Object>();
        claims.put("sub", USUARIO);
        claims.put("rol", rol);
        claims.put("correo", "prueba@example.com");
        claims.put("iss", "alertabarrio-usuarios");
        claims.put("aud", List.of("alertabarrio-api"));
        claims.put("iat", ahora);
        claims.put("exp", ahora + 7200);
        return claims;
    }
    static String token(String rol) { return firmar(claims(rol), "HS256", CLAVE); }
    static String firmar(Map<String, Object> claims, String algoritmo, byte[] key) {
        try {
            var json = new ObjectMapper();
            var base64 = Base64.getUrlEncoder().withoutPadding();
            String data = base64.encodeToString(json.writeValueAsBytes(Map.of("alg", algoritmo, "typ", "JWT")))
                + "." + base64.encodeToString(json.writeValueAsBytes(claims));
            if (algoritmo.equals("none")) return data + ".";
            Mac mac = Mac.getInstance("HmacSHA" + algoritmo.substring(2));
            mac.init(new SecretKeySpec(key, mac.getAlgorithm()));
            return data + "." + base64.encodeToString(mac.doFinal(data.getBytes(StandardCharsets.US_ASCII)));
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }
}

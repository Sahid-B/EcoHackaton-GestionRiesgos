package ec.alertabarrio.gateway;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.util.LinkedHashMap;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;

@Component
public class Problemas {
    public static final String RUTA_ORIGINAL = Problemas.class.getName() + ".ruta";
    private final ObjectMapper json;
    public Problemas(ObjectMapper json) { this.json = json; }

    public Mono<Void> responder(ServerWebExchange exchange, HttpStatus status, String codigo, String detalle) {
        var response = exchange.getResponse();
        if (response.isCommitted()) return Mono.empty();
        var cuerpo = new LinkedHashMap<String, Object>();
        cuerpo.put("type", "https://alertabarrio.ec/errores/" + codigo);
        cuerpo.put("title", switch (status) {
            case UNAUTHORIZED -> "No autenticado";
            case FORBIDDEN -> "Prohibido";
            case NOT_FOUND -> "No encontrado";
            case METHOD_NOT_ALLOWED -> "Método no permitido";
            case SERVICE_UNAVAILABLE -> "Servicio no disponible";
            default -> "Solicitud no procesada";
        });
        cuerpo.put("status", status.value());
        cuerpo.put("detail", detalle);
        cuerpo.put("instance", exchange.getAttributeOrDefault(RUTA_ORIGINAL,
            exchange.getRequest().getURI().getRawPath()));
        cuerpo.put("codigo", codigo);
        cuerpo.put("ocurrido_en", new java.time.format.DateTimeFormatterBuilder().appendInstant(3)
            .toFormatter().format(Instant.now()));
        response.setStatusCode(status);
        response.getHeaders().setContentType(MediaType.APPLICATION_PROBLEM_JSON);
        response.getHeaders().setCacheControl("no-store");
        try {
            byte[] data = json.writeValueAsBytes(cuerpo);
            return response.writeWith(Mono.just(response.bufferFactory().wrap(data)));
        } catch (JsonProcessingException e) {
            return Mono.error(e);
        }
    }
}

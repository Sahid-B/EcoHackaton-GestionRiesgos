package ec.alertabarrio.reportes.web;

import com.fasterxml.jackson.annotation.JsonPropertyOrder;
import ec.alertabarrio.reportes.config.ReportesPropiedades;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * GET /salud — endpoint de operacion que usa el healthcheck de Docker Compose
 * (OPS-001 #3). No forma parte de la API publica del OpenAPI, por lo que el
 * Gateway no lo publica (docs/api.md §1.4).
 *
 * <p>Responde `ok` en cuanto el proceso atiende peticiones, sin consultar
 * MongoDB ni RabbitMQ: el contenedor tiene que poder declararse vivo aunque
 * la IA no exista todavia, y la salud de los motores la vigila su propio
 * healthcheck en el Compose.
 */
@RestController
public class SaludControlador {

    private final ReportesPropiedades propiedades;

    public SaludControlador(ReportesPropiedades propiedades) {
        this.propiedades = propiedades;
    }

    @GetMapping(path = "/salud", produces = MediaType.APPLICATION_JSON_VALUE)
    public Salud salud() {
        return new Salud("ok", "reportes-spring", propiedades.getVersion());
    }

    @JsonPropertyOrder({"estado", "servicio", "version"})
    public record Salud(String estado, String servicio, String version) { }
}

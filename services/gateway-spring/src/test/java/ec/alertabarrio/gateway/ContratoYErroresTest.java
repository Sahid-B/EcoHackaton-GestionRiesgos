package ec.alertabarrio.gateway;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.ConnectException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.mock.http.server.reactive.MockServerHttpRequest;
import org.springframework.mock.web.server.MockServerWebExchange;
import org.yaml.snakeyaml.LoaderOptions;
import org.yaml.snakeyaml.Yaml;
import org.yaml.snakeyaml.constructor.SafeConstructor;

class ContratoYErroresTest {
    @Test void contratoExperimentalTieneSoloLasCuatroOperacionesDelegadas() throws Exception {
        Path root = Path.of("").toAbsolutePath();
        while (root != null && !Files.isRegularFile(root.resolve("docs/laboratorio-cuantico-openapi.json"))) root = root.getParent();
        assertThat(root).isNotNull();
        var spec = new ObjectMapper().readTree(Files.readString(root.resolve("docs/laboratorio-cuantico-openapi.json")));
        var politica = new PoliticaRutas();
        int operaciones = 0;
        var rutas = spec.get("paths").fields();
        while (rutas.hasNext()) {
            var ruta = rutas.next();
            var metodos = ruta.getValue().fieldNames();
            while (metodos.hasNext()) {
                String metodo = metodos.next();
                var request = MockServerHttpRequest.method(HttpMethod.valueOf(metodo.toUpperCase()), ruta.getKey().replace("{id}", "id")).build();
                assertThat(politica.acceso(MockServerWebExchange.from(request))).isEqualTo(PoliticaRutas.Acceso.PUBLICO);
                operaciones++;
            }
        }
        assertThat(operaciones).isEqualTo(4);
    }
    @Test void todasLasOperacionesOpenApiTienenLaPoliticaCorrecta() throws Exception {
        Path root = Path.of("").toAbsolutePath();
        while (root != null && !Files.isRegularFile(root.resolve("docs/openapi.yaml"))) root = root.getParent();
        assertThat(root).isNotNull();
        Map<?, ?> spec = new Yaml(new SafeConstructor(new LoaderOptions()))
            .load(Files.readString(root.resolve("docs/openapi.yaml")));
        var politica = new PoliticaRutas();
        int operaciones = 0;
        for (var ruta : ((Map<?, ?>) spec.get("paths")).entrySet()) {
            String path = "/api" + ruta.getKey().toString().replaceAll("\\{[^}]+}", "id");
            for (var entrada : ((Map<?, ?>) ruta.getValue()).entrySet()) {
                String method = entrada.getKey().toString();
                if (!Set.of("get", "post", "patch", "delete", "put").contains(method)) continue;
                var op = (Map<?, ?>) entrada.getValue();
                boolean publica = op.get("security") instanceof List<?> seguridad && seguridad.isEmpty();
                var request = MockServerHttpRequest.method(HttpMethod.valueOf(method.toUpperCase()), path).build();
                var acceso = politica.acceso(MockServerWebExchange.from(request));
                assertThat(acceso).as(method + " " + path).isNotNull();
                assertThat(acceso == PoliticaRutas.Acceso.PUBLICO).as(method + " " + path).isEqualTo(publica);
                operaciones++;
            }
        }
        // Incluye POST /rutas/reparto-cuantico incorporado en el contrato ciudadano.
        assertThat(operaciones).isEqualTo(25);
    }
    @Test void dependenciaCaidaDa503SinFiltrarLaExcepcion() {
        var ex = MockServerWebExchange.from(MockServerHttpRequest.get("/api/riesgo").build());
        var problemas = new Problemas(new ObjectMapper());
        new ErroresGateway(problemas).handle(ex, new ConnectException("dato-interno-que-no-debe-filtrarse")).block();
        assertThat(ex.getResponse().getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
        assertThat(ex.getResponse().getBodyAsString().block()).contains("dependencia_caida")
            .doesNotContain("dato-interno-que-no-debe-filtrarse");
    }
}

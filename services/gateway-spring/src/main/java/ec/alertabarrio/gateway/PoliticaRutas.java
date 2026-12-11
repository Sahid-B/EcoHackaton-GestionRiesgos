package ec.alertabarrio.gateway;

import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.http.HttpMethod;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import org.springframework.web.util.pattern.PathPattern;
import org.springframework.web.util.pattern.PathPatternParser;

/** Operaciones públicas/protegidas del OpenAPI; nada nuevo se expone por accidente. */
@Component
public class PoliticaRutas {
    public enum Acceso { PUBLICO, USUARIO, AUTORIDAD }
    private record Regla(HttpMethod metodo, PathPattern ruta, Acceso acceso) { }
    private static Regla regla(HttpMethod metodo, String ruta, Acceso acceso) {
        return new Regla(metodo, PathPatternParser.defaultInstance.parse(ruta), acceso);
    }
    private final List<Regla> reglas = List.of(
        regla(HttpMethod.GET, "/salud", Acceso.PUBLICO),
        // Contrato experimental separado; el envío exige clave de operador en el servicio.
        regla(HttpMethod.GET, "/laboratorio-api/salud", Acceso.PUBLICO),
        regla(HttpMethod.POST, "/laboratorio-api/simulaciones", Acceso.PUBLICO),
        regla(HttpMethod.POST, "/laboratorio-api/trabajos", Acceso.PUBLICO),
        regla(HttpMethod.GET, "/laboratorio-api/trabajos/{id}", Acceso.PUBLICO),
        regla(HttpMethod.POST, "/api/rutas/reparto-cuantico", Acceso.PUBLICO),
        regla(HttpMethod.POST, "/api/usuarios/auth/registro", Acceso.PUBLICO),
        regla(HttpMethod.POST, "/api/usuarios/auth/login", Acceso.PUBLICO),
        regla(HttpMethod.GET, "/api/usuarios/auth/yo", Acceso.USUARIO),
        regla(HttpMethod.GET, "/api/riesgo", Acceso.PUBLICO),
        regla(HttpMethod.GET, "/api/riesgo/ruta-evacuacion", Acceso.PUBLICO),
        regla(HttpMethod.GET, "/api/riesgo/capas/{ciudad}/{tipo}", Acceso.PUBLICO),
        regla(HttpMethod.POST, "/api/riesgo/simulacion", Acceso.PUBLICO),
        regla(HttpMethod.GET, "/api/monitoreo/pronosticos/{ciudad}", Acceso.PUBLICO),
        regla(HttpMethod.GET, "/api/monitoreo/tiempo-actual/{ciudad}", Acceso.PUBLICO),
        regla(HttpMethod.GET, "/api/monitoreo/estaciones/{ciudad}", Acceso.PUBLICO),
        regla(HttpMethod.GET, "/api/monitoreo/incidentes-oficiales/{ciudad}", Acceso.PUBLICO),
        regla(HttpMethod.GET, "/api/riesgo/hundimientos/{ciudad}", Acceso.PUBLICO),
        regla(HttpMethod.GET, "/api/reportes/incidentes", Acceso.PUBLICO),
        regla(HttpMethod.POST, "/api/reportes/incidentes", Acceso.AUTORIDAD),
        regla(HttpMethod.PATCH, "/api/reportes/{id}/seguimiento", Acceso.AUTORIDAD),
        regla(HttpMethod.GET, "/api/reportes/mapa", Acceso.PUBLICO),
        regla(HttpMethod.GET, "/api/reportes", Acceso.PUBLICO),
        regla(HttpMethod.POST, "/api/reportes", Acceso.USUARIO),
        regla(HttpMethod.GET, "/api/reportes/{id}", Acceso.PUBLICO),
        regla(HttpMethod.GET, "/api/reportes/{id}/foto", Acceso.PUBLICO),
        regla(HttpMethod.PATCH, "/api/reportes/{id}/estado", Acceso.AUTORIDAD),
        regla(HttpMethod.POST, "/api/alertas/suscripciones", Acceso.USUARIO),
        regla(HttpMethod.GET, "/api/alertas/suscripciones/yo", Acceso.USUARIO),
        regla(HttpMethod.DELETE, "/api/alertas/suscripciones/{id}", Acceso.USUARIO)
    );

    public Acceso acceso(ServerWebExchange exchange) {
        var metodo = exchange.getRequest().getMethod();
        if (metodo == HttpMethod.HEAD) metodo = HttpMethod.GET;
        final var buscado = metodo;
        var ruta = exchange.getRequest().getPath().pathWithinApplication();
        return reglas.stream().filter(r -> r.metodo().equals(buscado) && r.ruta().matches(ruta))
            .map(Regla::acceso).findFirst().orElse(null);
    }

    public Set<HttpMethod> metodosPermitidos(ServerWebExchange exchange) {
        var ruta = exchange.getRequest().getPath().pathWithinApplication();
        var metodos = reglas.stream().filter(r -> r.ruta().matches(ruta))
            .map(Regla::metodo).collect(Collectors.toSet());
        if (metodos.contains(HttpMethod.GET)) metodos.add(HttpMethod.HEAD);
        return metodos;
    }
}

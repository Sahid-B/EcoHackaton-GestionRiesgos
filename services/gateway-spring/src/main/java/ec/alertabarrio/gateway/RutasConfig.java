package ec.alertabarrio.gateway;

import java.net.URI;
import org.springframework.cloud.gateway.route.RouteLocator;
import org.springframework.cloud.gateway.route.builder.RouteLocatorBuilder;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class RutasConfig {
    private URI destino(URI uri) {
        if (uri == null || !("http".equals(uri.getScheme()) || "https".equals(uri.getScheme()))
                || uri.getHost() == null || uri.getUserInfo() != null || uri.getQuery() != null
                || uri.getFragment() != null || (!uri.getPath().isEmpty() && !"/".equals(uri.getPath()))) {
            throw new IllegalStateException("Los destinos URL_* deben ser bases http(s) sin credenciales ni ruta");
        }
        return uri;
    }
    @Bean
    RouteLocator rutas(RouteLocatorBuilder builder, GatewayPropiedades p) {
        return builder.routes()
            .route("laboratorio-cuantico", r -> r.path("/laboratorio-api/**")
                .filters(f -> f.setResponseHeader("Cache-Control", "no-store"))
                .uri(destino(p.getCuantico())))
            .route("rutas-reparto-cuantico", r -> r.path("/api/rutas/reparto-cuantico")
                .filters(f -> f.setResponseHeader("Cache-Control", "no-store"))
                .uri(destino(p.getCuantico())))
            .route("usuarios", r -> r.path("/api/usuarios/**")
                .filters(f -> f.stripPrefix(2)).uri(destino(p.getUsuarios())))
            .route("riesgo-capas", r -> r.order(-10).path("/api/riesgo/capas/**")
                .filters(f -> f.stripPrefix(2)).uri(destino(p.getRiesgo())))
            .route("riesgo", r -> r.path("/api/riesgo", "/api/riesgo/**")
                .filters(f -> f.stripPrefix(1)).uri(destino(p.getRiesgo())))
            .route("reportes", r -> r.path("/api/reportes", "/api/reportes/**")
                .filters(f -> f.stripPrefix(1)).uri(destino(p.getReportes())))
            .route("monitoreo", r -> r.path("/api/monitoreo/**")
                .filters(f -> f.stripPrefix(2)).uri(destino(p.getMonitoreo())))
            .route("alertas", r -> r.path("/api/alertas/**")
                .filters(f -> f.stripPrefix(2)).uri(destino(p.getAlertas())))
            .build();
    }
}

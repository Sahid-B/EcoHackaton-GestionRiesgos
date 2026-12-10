package ec.alertabarrio.gateway;

import java.net.URI;
import java.util.List;
import org.springframework.core.Ordered;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.reactive.CorsUtils;
import org.springframework.web.cors.reactive.DefaultCorsProcessor;
import org.springframework.web.server.ServerWebExchange;
import org.springframework.web.server.WebFilter;
import org.springframework.web.server.WebFilterChain;
import reactor.core.publisher.Mono;

/** Usa el procesador CORS de Spring antes de autenticar y conserva errores JSON. */
@Component
public class FiltroCors implements WebFilter, Ordered {
    private final CorsConfiguration config = new CorsConfiguration();
    private final DefaultCorsProcessor processor = new DefaultCorsProcessor();
    private final Problemas problemas;
    public FiltroCors(GatewayPropiedades propiedades, Problemas problemas) {
        this.problemas = problemas;
        if (propiedades.getCorsOrigenes().isEmpty()) throw new IllegalStateException("Configura CORS_ORIGENES_PERMITIDOS");
        for (String origen : propiedades.getCorsOrigenes()) {
            URI uri = URI.create(origen);
            if (!("http".equals(uri.getScheme()) || "https".equals(uri.getScheme()))
                    || uri.getHost() == null || (uri.getRawPath() != null && !uri.getRawPath().isEmpty())
                    || uri.getRawQuery() != null || uri.getRawFragment() != null || uri.getUserInfo() != null) {
                throw new IllegalStateException("Los orígenes CORS deben ser URLs http(s) sin ruta ni comodines");
            }
        }
        config.setAllowedOrigins(propiedades.getCorsOrigenes());
        config.setAllowedMethods(List.of("GET", "HEAD", "POST", "PATCH", "DELETE", "OPTIONS"));
        config.setAllowedHeaders(List.of("Authorization", "Content-Type", "X-Correlacion-Id", "X-Solicitud-Id", "X-Cuantico-Operador"));
        config.setExposedHeaders(List.of("Location", "X-Correlacion-Id"));
        config.setAllowCredentials(false);
        config.setMaxAge(3600L);
    }
    @Override public int getOrder() { return HIGHEST_PRECEDENCE + 1; }
    @Override public Mono<Void> filter(ServerWebExchange exchange, WebFilterChain chain) {
        if (!processor.process(config, exchange)) {
            return problemas.responder(exchange, HttpStatus.FORBIDDEN, "solicitud_invalida",
                "El origen, método o cabeceras de la solicitud CORS no están permitidos.");
        }
        if (CorsUtils.isPreFlightRequest(exchange.getRequest())) return exchange.getResponse().setComplete();
        return chain.filter(exchange);
    }
}

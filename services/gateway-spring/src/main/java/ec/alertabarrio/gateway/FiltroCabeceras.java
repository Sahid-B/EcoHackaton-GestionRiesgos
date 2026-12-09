package ec.alertabarrio.gateway;

import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.core.Ordered;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import org.springframework.web.server.WebFilter;
import org.springframework.web.server.WebFilterChain;
import reactor.core.publisher.Mono;

/** WebFilter, no GlobalFilter: debe ejecutarse antes de Spring Security. */
@Component
public class FiltroCabeceras implements WebFilter, Ordered {
    private static final Pattern UUID_V4 = Pattern.compile(
        "(?i)[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}");
    public static boolean uuidValido(String valor) {
        return valor != null && UUID_V4.matcher(valor).matches();
    }
    @Override public int getOrder() { return HIGHEST_PRECEDENCE; }
    @Override public Mono<Void> filter(ServerWebExchange exchange, WebFilterChain chain) {
        exchange.getAttributes().put(Problemas.RUTA_ORIGINAL, exchange.getRequest().getURI().getRawPath());
        var ids = exchange.getRequest().getHeaders().getOrEmpty("X-Correlacion-Id");
        String id = ids.size() == 1 && uuidValido(ids.getFirst())
            ? UUID.fromString(ids.getFirst()).toString() : UUID.randomUUID().toString();
        var request = exchange.getRequest().mutate().headers(h -> {
            h.remove("X-Usuario-Id");
            h.remove("X-Usuario-Rol");
            h.set("X-Correlacion-Id", id);
        }).build();
        exchange.getResponse().getHeaders().set("X-Correlacion-Id", id);
        return chain.filter(exchange.mutate().request(request).build());
    }
}

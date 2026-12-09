package ec.alertabarrio.gateway;

import java.util.Locale;
import java.util.regex.Pattern;
import org.springframework.core.Ordered;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import org.springframework.web.server.WebFilter;
import org.springframework.web.server.WebFilterChain;
import reactor.core.publisher.Mono;

@Component
public class FiltroRutas implements WebFilter, Ordered {
    private static final Pattern SEGMENTO_PUNTO = Pattern.compile("(^|/)\\.{1,2}(/|$)");
    private final PoliticaRutas politica;
    private final Problemas problemas;
    public FiltroRutas(PoliticaRutas politica, Problemas problemas) {
        this.politica = politica; this.problemas = problemas;
    }
    @Override public int getOrder() { return HIGHEST_PRECEDENCE + 2; }
    @Override public Mono<Void> filter(ServerWebExchange exchange, WebFilterChain chain) {
        String path = exchange.getRequest().getURI().getRawPath().toLowerCase(Locale.ROOT);
        if (path.contains("//") || path.contains("\\") || path.contains(";")
                || path.contains("%2f") || path.contains("%5c") || path.contains("%2e")
                || path.contains("%3b") || SEGMENTO_PUNTO.matcher(path).find()) {
            return problemas.responder(exchange, HttpStatus.BAD_REQUEST, "solicitud_invalida", "La ruta no es válida.");
        }
        if (politica.acceso(exchange) != null) return chain.filter(exchange);
        var permitidos = politica.metodosPermitidos(exchange);
        if (!permitidos.isEmpty()) {
            exchange.getResponse().getHeaders().setAllow(permitidos);
            return problemas.responder(exchange, HttpStatus.METHOD_NOT_ALLOWED, "solicitud_invalida", "El método no está permitido para esta ruta.");
        }
        return problemas.responder(exchange, HttpStatus.NOT_FOUND, "no_encontrado", "La ruta solicitada no existe.");
    }
}

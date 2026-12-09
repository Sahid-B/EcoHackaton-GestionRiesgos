package ec.alertabarrio.gateway;

import org.springframework.cloud.gateway.filter.GatewayFilterChain;
import org.springframework.cloud.gateway.filter.GlobalFilter;
import org.springframework.core.Ordered;
import org.springframework.http.HttpHeaders;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;

@Component
public class FiltroIdentidad implements GlobalFilter, Ordered {
    @Override public int getOrder() { return -100; }
    @Override public Mono<Void> filter(ServerWebExchange exchange, GatewayFilterChain chain) {
        var limpio = exchange.mutate().request(r -> r.headers(h -> h.remove(HttpHeaders.AUTHORIZATION))).build();
        return exchange.getPrincipal().ofType(JwtAuthenticationToken.class)
            .map(auth -> limpio.mutate().request(r -> r.headers(h -> {
                h.set("X-Usuario-Id", auth.getToken().getSubject());
                h.set("X-Usuario-Rol", auth.getToken().getClaimAsString("rol"));
            })).build())
            .defaultIfEmpty(limpio)
            .flatMap(chain::filter);
    }
}

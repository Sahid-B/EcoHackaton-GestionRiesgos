package ec.alertabarrio.gateway;

import java.net.ConnectException;
import java.net.UnknownHostException;
import java.util.concurrent.TimeoutException;
import org.springframework.boot.web.reactive.error.ErrorWebExceptionHandler;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;

@Component
@Order(-2)
public class ErroresGateway implements ErrorWebExceptionHandler {
    private final Problemas problemas;
    public ErroresGateway(Problemas problemas) { this.problemas = problemas; }
    @Override public Mono<Void> handle(ServerWebExchange exchange, Throwable error) {
        if (exchange.getResponse().isCommitted()) return Mono.error(error);
        for (Throwable causa = error; causa != null; causa = causa.getCause()) {
            if (causa instanceof ConnectException || causa instanceof UnknownHostException
                    || (causa instanceof ResponseStatusException e && e.getStatusCode().value() == 504)
                    || causa instanceof TimeoutException || causa instanceof io.netty.handler.timeout.ReadTimeoutException
                    || causa instanceof reactor.netty.http.client.PrematureCloseException) {
                return problemas.responder(exchange, HttpStatus.SERVICE_UNAVAILABLE, "dependencia_caida",
                    "El servicio solicitado no está disponible. Inténtalo de nuevo.");
            }
        }
        if (error instanceof ResponseStatusException e) {
            HttpStatus status = HttpStatus.resolve(e.getStatusCode().value());
            if (status == null) status = HttpStatus.INTERNAL_SERVER_ERROR;
            return problemas.responder(exchange, status,
                status == HttpStatus.NOT_FOUND ? "no_encontrado" : "solicitud_invalida",
                "No se pudo completar la solicitud.");
        }
        return problemas.responder(exchange, HttpStatus.INTERNAL_SERVER_ERROR, "error_interno",
            "No se pudo completar la solicitud.");
    }
}

package ec.alertabarrio.reportes.config;

import io.grpc.ManagedChannel;
import io.grpc.ManagedChannelBuilder;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Canal gRPC hacia ia-python (IA_GRPC_DESTINO).
 *
 * <p>El canal se crea al arrancar pero gRPC conecta de forma diferida: el
 * servicio arranca aunque ia-python todavia no exista, que es justo lo que
 * pide OPS-001 para el Compose.
 *
 * <p>Sin reintentos automaticos (docs/api.md §3.2): el ciudadano espera con el
 * movil en la mano y es mejor un 201 rapido con estado `pendiente`.
 */
@Configuration
public class IaGrpcConfig {

    private static final Logger log = LoggerFactory.getLogger(IaGrpcConfig.class);

    @Bean(destroyMethod = "shutdownNow")
    ManagedChannel canalIa(ReportesPropiedades propiedades) {
        String destino = propiedades.getIa().getDestino();
        int maximoMensaje = propiedades.getIa().getTamanoMaximoMensajeMb() * 1024 * 1024 + 1024 * 1024;
        log.info("Canal gRPC hacia IA en {} (deadline {} ms, sin reintentos)",
            destino, propiedades.getIa().getTimeoutMs());
        return ManagedChannelBuilder.forTarget(destino)
            .usePlaintext()
            .disableRetry()
            .maxInboundMessageSize(maximoMensaje)
            .keepAliveTime(60, TimeUnit.SECONDS)
            .build();
    }
}

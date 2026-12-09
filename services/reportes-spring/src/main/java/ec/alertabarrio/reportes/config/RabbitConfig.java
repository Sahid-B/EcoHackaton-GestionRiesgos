package ec.alertabarrio.reportes.config;

import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import org.springframework.amqp.core.TopicExchange;
import org.springframework.amqp.rabbit.connection.ConnectionFactory;
import org.springframework.amqp.rabbit.core.RabbitAdmin;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.context.annotation.Bean;
import org.springframework.boot.autoconfigure.amqp.ConnectionFactoryCustomizer;
import org.springframework.context.annotation.Configuration;

/**
 * Exchange `alertabarrio.eventos`: topic, durable, sin auto-delete
 * (docs/eventos.md §1). Se declara de forma idempotente con los mismos
 * valores que usa `infra/rabbitmq/bootstrap.py`, de modo que el servicio
 * arranque tanto si la inicializacion ya corrio como si no.
 *
 * <p>Este servicio NO declara colas: cada consumidor declara la suya.
 */
@Configuration
public class RabbitConfig {

    /**
     * `RABBITMQ_URL` trae el vhost percent-encoded (`.../%2F`), como manda
     * AMQP. Spring Boot no lo decodifica al partir `spring.rabbitmq.addresses`
     * y RabbitMQ responde `530 NOT_ALLOWED - vhost %2F not found`. Se
     * decodifica aqui para no tocar la variable acordada en .env.example.
     */
    @Bean
    ConnectionFactoryCustomizer vhostDecodificado() {
        return fabrica -> {
            String vhost = fabrica.getVirtualHost();
            if (vhost != null && vhost.indexOf('%') >= 0) {
                fabrica.setVirtualHost(URLDecoder.decode(vhost, StandardCharsets.UTF_8));
            }
        };
    }

    @Bean
    TopicExchange exchangeEventos(ReportesPropiedades propiedades) {
        return new TopicExchange(propiedades.getEventos().getExchange(), true, false);
    }

    /**
     * Declara el exchange sin bloquear el arranque si RabbitMQ aun no esta
     * disponible: el servicio tiene que poder arrancar antes que sus
     * dependencias (OPS-001).
     */
    @Bean
    RabbitAdmin rabbitAdmin(ConnectionFactory fabrica) {
        RabbitAdmin admin = new RabbitAdmin(fabrica);
        admin.setIgnoreDeclarationExceptions(true);
        admin.afterPropertiesSet();
        return admin;
    }

    @Bean
    RabbitTemplate rabbitTemplate(ConnectionFactory fabrica) {
        RabbitTemplate plantilla = new RabbitTemplate(fabrica);
        // Un evento devuelto conserva su outbox: ACK sin cola no es entrega.
        plantilla.setMandatory(true);
        plantilla.setReturnsCallback(devuelto -> org.slf4j.LoggerFactory
            .getLogger(RabbitConfig.class)
            .warn("Evento sin cola destino: routing_key={} respuesta={}",
                devuelto.getRoutingKey(), devuelto.getReplyText()));
        return plantilla;
    }
}

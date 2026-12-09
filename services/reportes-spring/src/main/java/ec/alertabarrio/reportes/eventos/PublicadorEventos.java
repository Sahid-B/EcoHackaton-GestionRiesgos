package ec.alertabarrio.reportes.eventos;

import com.fasterxml.jackson.databind.node.ObjectNode;
import ec.alertabarrio.reportes.config.ReportesPropiedades;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageDeliveryMode;
import org.springframework.amqp.core.MessageProperties;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.amqp.rabbit.connection.CorrelationData;
import org.springframework.stereotype.Component;

/**
 * Publica en el exchange `alertabarrio.eventos` (topic, durable).
 *
 * <p>Las propiedades AMQP son las de la tabla de docs/eventos.md §1:
 * `content_type`, `content_encoding`, `delivery_mode` 2, `message_id` igual al
 * `evento_id`, `timestamp`, `type` y `app_id`.
 *
 * <p>Devuelve `true` solo cuando RabbitMQ ha confirmado el mensaje
 * (publisher confirms). Si devuelve `false` o lanza, el evento se queda en la
 * bandeja de salida de MongoDB y lo reintenta {@code ReintentoEventos}.
 */
@Component
public class PublicadorEventos {

    private static final Logger log = LoggerFactory.getLogger(PublicadorEventos.class);

    private final RabbitTemplate plantilla;
    private final ReportesPropiedades propiedades;

    public PublicadorEventos(RabbitTemplate plantilla, ReportesPropiedades propiedades) {
        this.plantilla = plantilla;
        this.propiedades = propiedades;
    }

    /** Publica un sobre ya serializado. No lanza: devuelve false si no se confirmo. */
    public boolean publicar(String routingKey, String tipo, String eventoId,
                            Instant ocurridoEn, String sobreJson) {
        MessageProperties propsAmqp = new MessageProperties();
        propsAmqp.setContentType("application/json");
        propsAmqp.setContentEncoding("utf-8");
        propsAmqp.setDeliveryMode(MessageDeliveryMode.PERSISTENT);
        propsAmqp.setMessageId(eventoId);
        propsAmqp.setTimestamp(Date.from(ocurridoEn));
        propsAmqp.setType(tipo);
        propsAmqp.setAppId(SobreEvento.ORIGEN);

        Message mensaje = new Message(sobreJson.getBytes(StandardCharsets.UTF_8), propsAmqp);
        String exchange = propiedades.getEventos().getExchange();
        long esperaMs = propiedades.getEventos().getConfirmacionTimeoutMs();

        try {
            // Correlación por intento; message_id conserva el evento_id estable.
            CorrelationData correlacion = new CorrelationData();
            plantilla.send(exchange, routingKey, mensaje, correlacion);
            CorrelationData.Confirm confirmacion = correlacion.getFuture()
                .get(esperaMs, TimeUnit.MILLISECONDS);
            // Un ACK también puede corresponder a un mensaje sin ruta. Spring
            // fija returned antes de completar el futuro de confirmación.
            if (confirmacion.isAck() && correlacion.getReturned() == null) {
                log.info("Evento {} publicado: evento_id={} routing_key={}", tipo, eventoId, routingKey);
                return true;
            }
            log.warn("RabbitMQ no confirmo el evento {} (evento_id={}); queda pendiente", tipo, eventoId);
            return false;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return false;
        } catch (RuntimeException | ExecutionException | TimeoutException e) {
            log.warn("No se pudo publicar el evento {} (evento_id={}); queda pendiente: {}",
                tipo, eventoId, e.getMessage());
            return false;
        }
    }

    public boolean publicar(String routingKey, String tipo, String eventoId,
                            Instant ocurridoEn, ObjectNode sobre) {
        return publicar(routingKey, tipo, eventoId, ocurridoEn, sobre.toString());
    }
}

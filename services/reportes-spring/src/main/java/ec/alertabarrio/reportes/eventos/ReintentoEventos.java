package ec.alertabarrio.reportes.eventos;

import ec.alertabarrio.reportes.comun.Fechas;
import ec.alertabarrio.reportes.dominio.EventoPendiente;
import ec.alertabarrio.reportes.dominio.ReporteDocumento;
import ec.alertabarrio.reportes.repositorio.ReporteRepositorio;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Reintenta los eventos que quedaron en la bandeja de salida porque RabbitMQ
 * no estaba disponible cuando se confirmo el reporte.
 *
 * <p>El `evento_id` es el mismo de la primera vez: si el primer envio si habia
 * llegado al broker y solo se perdio la confirmacion, el consumidor descarta
 * el duplicado por idempotencia (regla 1 de docs/eventos.md §2). Esa es la
 * razon de guardar el sobre entero y no volver a generarlo.
 */
@Component
public class ReintentoEventos {

    private static final Logger log = LoggerFactory.getLogger(ReintentoEventos.class);

    private final ReporteRepositorio repositorio;
    private final PublicadorEventos publicador;
    private final ec.alertabarrio.reportes.repositorio.ReporteConsultas consultas;

    public ReintentoEventos(ReporteRepositorio repositorio, PublicadorEventos publicador, ec.alertabarrio.reportes.repositorio.ReporteConsultas consultas) {
        this.repositorio = repositorio;
        this.publicador = publicador;
        this.consultas = consultas;
    }

    @Scheduled(
        initialDelayString = "${reportes.eventos.reintento-ms:15000}",
        fixedDelayString = "${reportes.eventos.reintento-ms:15000}")
    public void reintentar() {
        int publicados = publicarPendientes();
        if (publicados > 0) {
            log.info("Se publicaron {} eventos que estaban pendientes", publicados);
        }
    }

    /** Devuelve cuantos eventos se publicaron. Visible para las pruebas. */
    public int publicarPendientes() {
        List<ReporteDocumento> pendientes;
        try {
            pendientes = repositorio.findTop50ByEventoPendienteNotNullOrderByCreadoEnAsc();
        } catch (RuntimeException e) {
            log.warn("No se pudo consultar la bandeja de salida: {}", e.getMessage());
            return 0;
        }
        if (pendientes.isEmpty()) return 0;

        int publicados = 0;
        for (ReporteDocumento reporte : pendientes) {
            EventoPendiente pendiente = reporte.getEventoPendiente();
            if (pendiente == null) continue;

            boolean ok = publicador.publicar(
                pendiente.getRoutingKey(), pendiente.getTipo(), pendiente.getEventoId(),
                pendiente.getCreadoEn(), pendiente.getSobreJson());

            pendiente.setIntentos(pendiente.getIntentos() + 1);
            pendiente.setUltimoIntentoEn(Fechas.ahora());

            if (ok) {
                reporte.setEventoPendiente(null);
                reporte.setEventoPublicadoEn(Fechas.ahora());
                publicados++;
            } else {
                pendiente.setUltimoError("RabbitMQ no confirmo el evento");
            }
            try {
                // Actualiza solo el evento: nunca restaura un estado o una revisión anteriores.
                consultas.registrarResultadoEvento(reporte.getId(),pendiente,ok,Fechas.ahora());
            } catch (RuntimeException e) {
                log.warn("No se pudo actualizar el reporte {} tras el reintento: {}",
                    reporte.getId(), e.getMessage());
            }
        }
        return publicados;
    }
}

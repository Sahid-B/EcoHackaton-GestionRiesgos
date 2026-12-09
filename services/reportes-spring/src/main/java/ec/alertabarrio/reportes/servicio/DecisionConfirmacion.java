package ec.alertabarrio.reportes.servicio;

import ec.alertabarrio.ia.v1.ClasificarRespuesta;
import ec.alertabarrio.reportes.comun.Fechas;
import ec.alertabarrio.reportes.dominio.ClaseFoto;
import ec.alertabarrio.reportes.dominio.ClasificacionGuardada;
import ec.alertabarrio.reportes.grpc.ResultadoIa;
import java.time.Instant;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Decide si un reporte se confirma automaticamente (docs/api.md §3.1).
 *
 * <p>Se confirma SOLO si se cumplen las cuatro condiciones:
 * <ol>
 *   <li>la llamada gRPC termino con estado OK;</li>
 *   <li>`supera_umbral` es true;</li>
 *   <li>la clase no es `otro` ni no especificada;</li>
 *   <li>`detecciones` no esta vacio.</li>
 * </ol>
 *
 * <p>Ademas se comprueban por cuenta propia los valores recibidos y no solo
 * `supera_umbral`: la confianza tiene que ser una fraccion valida 0.0–1.0 y
 * alcanzar el umbral, y `modelo` tiene que venir informado porque es un campo
 * obligatorio del evento. Es redundancia deliberada del lado que decide: si el
 * servidor de IA se equivoca al poner `supera_umbral`, aqui no se confirma.
 *
 * <p>Clase sin estado y sin dependencias: toda la regla se puede probar sin
 * Spring, sin MongoDB y sin RabbitMQ.
 */
public final class DecisionConfirmacion {

    private static final Logger log = LoggerFactory.getLogger(DecisionConfirmacion.class);

    private DecisionConfirmacion() { }

    /**
     * @param confirmar     true solo si se cumplen las cuatro condiciones
     * @param clasificacion objeto a guardar y publicar; null si no se confirma
     * @param motivo        por que no se confirmo (auditoria); null si se confirmo
     */
    public record Decision(boolean confirmar, ClasificacionGuardada clasificacion, String motivo) {

        static Decision si(ClasificacionGuardada clasificacion) {
            return new Decision(true, clasificacion, null);
        }

        static Decision no(String motivo) {
            return new Decision(false, null, motivo);
        }
    }

    public static Decision evaluar(ResultadoIa resultado, double confianzaMinima, Instant recibidoEn) {
        // 1. La llamada gRPC tiene que haber terminado OK.
        if (resultado == null || !resultado.llamadaOk()) {
            String motivo = resultado == null ? "ia_sin_resultado" : resultado.motivoFallo();
            return Decision.no(motivo == null ? "ia_sin_resultado" : motivo);
        }
        ClasificarRespuesta respuesta = resultado.respuesta();

        // 3. Clase concreta: ni `otro`, ni no especificada, ni un valor que
        //    este .proto no conoce. Se mira antes que `supera_umbral` para que
        //    el motivo que queda registrado sea el verdadero.
        ClaseFoto clase = ClaseFoto.desdeProto(respuesta.getClase());
        if (clase == null) {
            return Decision.no("clase_no_especificada");
        }
        if (!clase.esConcreta()) {
            return Decision.no("clase_otro");
        }

        // 4. Al menos una deteccion: ausencia de evidencia no es evidencia.
        if (respuesta.getDeteccionesCount() == 0) {
            return Decision.no("sin_detecciones");
        }

        // 2. El servidor dice que supera el umbral.
        if (!respuesta.getSuperaUmbral()) {
            return Decision.no("umbral_no_superado");
        }

        // Verificacion propia de los valores recibidos.
        double confianza = respuesta.getConfianza();
        if (!(confianza >= 0.0) || confianza > 1.0) {
            // Por ejemplo 87 en lugar de 0.87: la unidad es fraccion 0.0–1.0
            // (docs/convenciones.md §2). No se reinterpreta, se rechaza.
            log.warn("La IA devolvio una confianza fuera de rango ({}) para el reporte {}",
                confianza, respuesta.getReporteId());
            return Decision.no("confianza_fuera_de_rango");
        }
        if (confianza < confianzaMinima) {
            return Decision.no("confianza_insuficiente");
        }

        String modelo = respuesta.getModelo();
        if (modelo == null || modelo.isBlank()) {
            // `clasificacion.modelo` es obligatorio en el evento y en el REST.
            log.warn("La IA no informo `modelo` para el reporte {}", respuesta.getReporteId());
            return Decision.no("modelo_no_informado");
        }

        Instant clasificadoEn = instanteClasificacion(respuesta, recibidoEn);
        return Decision.si(new ClasificacionGuardada(clase, confianza, modelo, clasificadoEn));
    }

    /**
     * `clasificado_en` del contrato. Si la IA no lo rellena (Timestamp a cero),
     * se usa el instante en que se recibio la respuesta y se avisa en el log:
     * el campo es obligatorio en el evento y es preferible un instante real y
     * cercano a dejarlo vacio o inventar el epoch de 1970.
     */
    private static Instant instanteClasificacion(ClasificarRespuesta respuesta, Instant recibidoEn) {
        if (!respuesta.hasClasificadoEn()
                || (respuesta.getClasificadoEn().getSeconds() == 0
                    && respuesta.getClasificadoEn().getNanos() == 0)) {
            log.warn("La IA no informo `clasificado_en` para el reporte {}; se usa la hora de recepcion",
                respuesta.getReporteId());
            return recibidoEn == null ? Fechas.ahora() : recibidoEn;
        }
        return Instant.ofEpochSecond(
                respuesta.getClasificadoEn().getSeconds(),
                respuesta.getClasificadoEn().getNanos())
            .truncatedTo(java.time.temporal.ChronoUnit.MILLIS);
    }
}

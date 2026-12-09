package ec.alertabarrio.reportes.comun;

import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;

/**
 * ISO-8601 en UTC con milisegundos y sufijo Z, el unico formato del proyecto
 * (docs/convenciones.md §3). Se formatea a mano y no con Jackson para que el
 * formato no dependa de la configuracion del serializador.
 */
public final class Fechas {

    private static final DateTimeFormatter ISO_UTC_MS =
        DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'").withZone(ZoneOffset.UTC);

    private Fechas() { }

    public static String iso(Instant instante) {
        return instante == null ? null : ISO_UTC_MS.format(instante);
    }

    /** Ahora, truncado a milisegundos (ni MongoDB ni el contrato usan micros). */
    public static Instant ahora() {
        return Instant.now().truncatedTo(java.time.temporal.ChronoUnit.MILLIS);
    }
}

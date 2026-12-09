package ec.alertabarrio.reportes.eventos;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import ec.alertabarrio.reportes.comun.Fechas;
import ec.alertabarrio.reportes.dominio.ClasificacionGuardada;
import ec.alertabarrio.reportes.dominio.ReporteDocumento;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;

/**
 * Construye el sobre de `reporte_confirmado` exactamente como lo define
 * docs/eventos.md §2 (sobre comun) y §4 (campos de `datos`).
 *
 * <p>Se construye con un arbol JSON y no con un POJO para fijar el orden de
 * las claves y poder emitir `null` explicito donde el contrato lo permite.
 */
public final class SobreEvento {

    public static final String TIPO_REPORTE_CONFIRMADO = "reporte_confirmado";
    public static final String ORIGEN = "reportes-spring";
    public static final int VERSION = 1;

    private SobreEvento() { }

    /**
     * @param confirmadoPor `ia` o `autoridad` (docs/eventos.md §4)
     * @param ocurridoEn    cuando ocurrio el hecho, no cuando se publica
     */
    public static ObjectNode reporteConfirmado(ObjectMapper json, ReporteDocumento reporte,
                                               String eventoId, String confirmadoPor,
                                               Instant ocurridoEn, String prefijoPublico) {
        ObjectNode sobre = json.createObjectNode();
        sobre.put("evento_id", eventoId);
        sobre.put("tipo", TIPO_REPORTE_CONFIRMADO);
        sobre.put("version", VERSION);
        sobre.put("ocurrido_en", Fechas.iso(ocurridoEn));
        sobre.put("origen", ORIGEN);

        ObjectNode datos = sobre.putObject("datos");
        datos.put("reporte_id", reporte.getId());
        if (reporte.getUsuarioId() == null) {
            datos.putNull("usuario_id");
        } else {
            datos.put("usuario_id", reporte.getUsuarioId());
        }
        datos.put("ciudad", reporte.getCiudad().slug());
        datos.put("tipo_riesgo", reporte.getTipoRiesgo().slug());
        datos.put("lat", seisDecimales(reporte.getLat()));
        datos.put("lon", seisDecimales(reporte.getLon()));

        ClasificacionGuardada clasificacion = reporte.getClasificacion();
        if (clasificacion == null) {
            // Solo valido con confirmado_por: "autoridad".
            datos.putNull("clasificacion");
        } else {
            ObjectNode nodo = datos.putObject("clasificacion");
            nodo.put("clase", clasificacion.getClase().slug());
            nodo.put("confianza", clasificacion.getConfianza());
            nodo.put("modelo", clasificacion.getModelo());
            nodo.put("clasificado_en", Fechas.iso(clasificacion.getClasificadoEn()));
        }

        datos.put("confirmado_por", confirmadoPor);
        if (reporte.getDescripcion() == null) {
            datos.putNull("descripcion");
        } else {
            datos.put("descripcion", reporte.getDescripcion());
        }
        datos.put("foto_url", fotoUrl(reporte, prefijoPublico));
        datos.put("creado_en", Fechas.iso(reporte.getCreadoEn()));

        return sobre;
    }

    /** Ruta publica (la del Gateway), que es la que puede usar un consumidor. */
    public static String fotoUrl(ReporteDocumento reporte, String prefijoPublico) {
        return prefijoPublico + "/reportes/" + reporte.getId() + "/foto";
    }

    /** 6 decimales, la precision del proyecto (docs/convenciones.md §1). */
    public static BigDecimal seisDecimales(double valor) {
        return BigDecimal.valueOf(valor).setScale(6, RoundingMode.DOWN);
    }
}

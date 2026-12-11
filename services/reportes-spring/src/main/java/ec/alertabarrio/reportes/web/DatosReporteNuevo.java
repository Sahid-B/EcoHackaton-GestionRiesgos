package ec.alertabarrio.reportes.web;

import ec.alertabarrio.reportes.dominio.Ciudad;
import ec.alertabarrio.reportes.dominio.TipoRiesgo;

/**
 * Datos ya validados de POST /reportes.
 *
 * <p>`usuarioId` NO sale del cuerpo: viene de la cabecera `X-Usuario-Id` que
 * escribe el Gateway tras validar el JWT (docs/api.md §2.4).
 */
public record DatosReporteNuevo(
    Ciudad ciudad,
    TipoRiesgo tipoRiesgo,
    double lat,
    double lon,
    String descripcion,
    String usuarioId,
    byte[] foto,
    String nombreOriginalFoto,
    String categoria,
    String lugar,
    java.time.Instant observadoEn
) {
    public DatosReporteNuevo(Ciudad ciudad, TipoRiesgo tipoRiesgo, double lat, double lon,
        String descripcion, String usuarioId, byte[] foto, String nombreOriginalFoto, String categoria) {
        this(ciudad, tipoRiesgo, lat, lon, descripcion, usuarioId, foto, nombreOriginalFoto, categoria, null, null);
    }
    public DatosReporteNuevo(Ciudad ciudad, TipoRiesgo tipoRiesgo, double lat, double lon,
        String descripcion, String usuarioId, byte[] foto, String nombreOriginalFoto) {
        this(ciudad, tipoRiesgo, lat, lon, descripcion, usuarioId, foto, nombreOriginalFoto, "peligro");
    }
}

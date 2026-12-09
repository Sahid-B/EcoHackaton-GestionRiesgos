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
    String nombreOriginalFoto
) { }

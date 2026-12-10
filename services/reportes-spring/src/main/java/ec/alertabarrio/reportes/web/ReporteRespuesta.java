package ec.alertabarrio.reportes.web;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonPropertyOrder;
import ec.alertabarrio.reportes.comun.Fechas;
import ec.alertabarrio.reportes.dominio.ClasificacionGuardada;
import ec.alertabarrio.reportes.dominio.ReporteDocumento;
import ec.alertabarrio.reportes.eventos.SobreEvento;
import java.math.BigDecimal;

/**
 * Cuerpo del esquema `Reporte` de docs/openapi.yaml. Es un DTO aparte del
 * documento de MongoDB para que lo guardado pueda crecer (auditoria, bandeja
 * de salida) sin filtrarse a la API.
 */
@JsonInclude(JsonInclude.Include.ALWAYS)
@JsonPropertyOrder({"reporte_id", "usuario_id", "ciudad", "tipo_riesgo", "descripcion",
                    "lat", "lon", "estado", "foto_url", "clasificacion", "creado_en"})
public record ReporteRespuesta(
    String reporte_id,
    String usuario_id,
    String ciudad,
    String tipo_riesgo,
    String descripcion,
    BigDecimal lat,
    BigDecimal lon,
    String estado,
    String foto_url,
    ClasificacionRespuesta clasificacion,
    String creado_en,
    String categoria
) {

    @JsonPropertyOrder({"clase", "confianza", "modelo", "clasificado_en"})
    public record ClasificacionRespuesta(
        String clase,
        double confianza,
        String modelo,
        String clasificado_en
    ) { }

    public static ReporteRespuesta de(ReporteDocumento doc, String prefijoPublico) {
        ClasificacionGuardada c = doc.getClasificacion();
        ClasificacionRespuesta clasificacion = c == null ? null : new ClasificacionRespuesta(
            c.getClase().slug(), c.getConfianza(), c.getModelo(), Fechas.iso(c.getClasificadoEn()));

        return new ReporteRespuesta(
            doc.getId(),
            doc.getUsuarioId(),
            doc.getCiudad().slug(),
            doc.getTipoRiesgo().slug(),
            doc.getDescripcion(),
            SobreEvento.seisDecimales(doc.getLat()),
            SobreEvento.seisDecimales(doc.getLon()),
            doc.getEstado().slug(),
            SobreEvento.fotoUrl(doc, prefijoPublico),
            clasificacion,
            Fechas.iso(doc.getCreadoEn()), doc.getCategoria());
    }
}

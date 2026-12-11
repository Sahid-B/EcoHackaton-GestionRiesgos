package ec.alertabarrio.reportes.web;

import ec.alertabarrio.reportes.dominio.ReporteDocumento;
import ec.alertabarrio.reportes.comun.Fechas;

/** Proyección pública: no incluye identidad, descripción privada ni auditoría interna. */
public record IncidenteRespuesta(String reporte_id, String ciudad, String tipo_riesgo,
    String categoria, double lat, double lon, String estado, String verificacion,
    String situacion, String lugar, String observado_en, String creado_en,
    String actualizado_en, String revisado_en, String fuente_nombre, String fuente_url,
    String foto_url, String nota_publica, String precision_fecha) {
    private static String iso(java.time.Instant t) { return t==null?null:Fechas.iso(t); }
    public static IncidenteRespuesta de(ReporteDocumento d, String prefijo) {
        String verificacion=d.isRevisionHumana() && d.getEstado()==ec.alertabarrio.reportes.dominio.EstadoReporte.CONFIRMADO
            ? "confirmado_autoridad" : "ia".equals(d.getConfirmadoPor())?"revision_ia":"pendiente";
        return new IncidenteRespuesta(d.getId(),d.getCiudad().slug(),d.getTipoRiesgo().slug(),
            d.getCategoria(),d.getLat(),d.getLon(),d.getEstado().slug(),verificacion,d.getSituacion(),
            d.getLugar(),iso(d.getObservadoEn()),iso(d.getCreadoEn()),iso(d.getActualizadoEn()),
            iso(d.getRevisadoEn()),d.getFuenteNombre()==null?"Reporte ciudadano":d.getFuenteNombre(),
            d.getFuenteUrl(),d.getFoto()==null?null:prefijo+"/reportes/"+d.getId()+"/foto",d.getNotaPublica(),d.getPrecisionFecha());
    }
}

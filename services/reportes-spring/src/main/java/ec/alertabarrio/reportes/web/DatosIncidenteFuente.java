package ec.alertabarrio.reportes.web;
public record DatosIncidenteFuente(String ciudad,String tipo_riesgo,String categoria,Double lat,Double lon,
    String lugar,String observado_en,String fuente_nombre,String fuente_url,String nota_publica,String precision_fecha) { }

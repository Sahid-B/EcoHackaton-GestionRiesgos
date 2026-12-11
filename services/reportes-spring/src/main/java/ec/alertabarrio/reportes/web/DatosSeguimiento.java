package ec.alertabarrio.reportes.web;

import java.time.Instant;
import java.net.URI;

/** Datos públicos revisados por una autoridad, con fecha de la evidencia. */
public record DatosSeguimiento(String estado, String situacion, String nota_publica,
    String fuente_nombre, String fuente_url, String observado_en, String lugar, String actualizado_esperado) {
    public static String texto(String valor, int max, boolean obligatorio, String campo) {
        if (valor==null || valor.isBlank()) {
            if (obligatorio) throw new ErrorApi(CodigoError.VALOR_NO_ACEPTABLE, "Completa " + campo + ".");
            return null;
        }
        String t=valor.trim();
        if(t.length()>max || t.chars().anyMatch(c -> Character.isISOControl(c)))
            throw new ErrorApi(CodigoError.VALOR_NO_ACEPTABLE, "Revisa " + campo + ".");
        return t;
    }
    public static Instant fecha(String valor, boolean obligatorio) {
        if(valor==null || valor.isBlank()) {
            if(obligatorio) throw new ErrorApi(CodigoError.VALOR_NO_ACEPTABLE,"Indica cuándo se observó el incidente.");
            return null;
        }
        try {
            Instant fecha=Instant.parse(valor);
            if(fecha.isAfter(Instant.now().plusSeconds(300)) || fecha.isBefore(Instant.parse("2000-01-01T00:00:00Z")))
                throw new IllegalArgumentException();
            return fecha;
        } catch(Exception e) { throw new ErrorApi(CodigoError.VALOR_NO_ACEPTABLE,"La fecha de observación no es válida o está en el futuro."); }
    }
    public static String evidencia(String valor,String id,boolean tieneFoto) {
        String foto="/api/reportes/"+id+"/foto";
        if(tieneFoto && (valor==null || valor.isBlank() || foto.equals(valor.trim())))return foto;
        return url(valor);
    }
    public static String url(String valor) {
        String t=texto(valor,1000,true,"enlace de la evidencia");
        try {
            URI u=URI.create(t);
            if(!"https".equals(u.getScheme()) || u.getHost()==null || u.getUserInfo()!=null)
                throw new IllegalArgumentException();
            return t;
        } catch(Exception e) { throw new ErrorApi(CodigoError.VALOR_NO_ACEPTABLE,"La evidencia necesita un enlace HTTPS válido."); }
    }
}

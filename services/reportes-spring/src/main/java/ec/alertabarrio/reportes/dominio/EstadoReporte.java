package ec.alertabarrio.reportes.dominio;

/** pendiente | confirmado | descartado (docs/convenciones.md §6). */
public enum EstadoReporte {
    PENDIENTE("pendiente"),
    CONFIRMADO("confirmado"),
    DESCARTADO("descartado");

    private final String slug;

    EstadoReporte(String slug) { this.slug = slug; }

    public String slug() { return slug; }

    public static EstadoReporte desdeSlug(String valor) {
        if (valor == null) return null;
        for (EstadoReporte e : values()) {
            if (e.slug.equals(valor)) return e;
        }
        return null;
    }

    public static String valoresLegibles() {
        return "pendiente, confirmado, descartado";
    }
}

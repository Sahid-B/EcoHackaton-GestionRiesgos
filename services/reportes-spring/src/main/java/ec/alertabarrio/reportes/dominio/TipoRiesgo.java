package ec.alertabarrio.reportes.dominio;

/** inundacion | socavon | deslave (docs/convenciones.md §6). */
public enum TipoRiesgo {
    INUNDACION("inundacion"),
    SOCAVON("socavon"),
    DESLAVE("deslave");

    private final String slug;

    TipoRiesgo(String slug) { this.slug = slug; }

    public String slug() { return slug; }

    public static TipoRiesgo desdeSlug(String valor) {
        if (valor == null) return null;
        for (TipoRiesgo t : values()) {
            if (t.slug.equals(valor)) return t;
        }
        return null;
    }

    public static String valoresLegibles() {
        return "inundacion, socavon, deslave";
    }
}

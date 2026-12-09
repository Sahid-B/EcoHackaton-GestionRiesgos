package ec.alertabarrio.reportes.dominio;

/** Enumeracion cerrada de docs/convenciones.md §5. */
public enum Ciudad {
    GUAYAQUIL("guayaquil"),
    SANTO_DOMINGO("santo-domingo"),
    ESMERALDAS("esmeraldas"),
    SAN_VICENTE("san-vicente"),
    BABAHOYO("babahoyo");

    private final String slug;

    Ciudad(String slug) { this.slug = slug; }

    public String slug() { return slug; }

    /** Devuelve null si el slug no pertenece a la enumeracion (nunca lanza). */
    public static Ciudad desdeSlug(String valor) {
        if (valor == null) return null;
        for (Ciudad c : values()) {
            if (c.slug.equals(valor)) return c;
        }
        return null;
    }

    public static String valoresLegibles() {
        StringBuilder sb = new StringBuilder();
        for (Ciudad c : values()) {
            if (sb.length() > 0) sb.append(", ");
            sb.append(c.slug);
        }
        return sb.toString();
    }
}

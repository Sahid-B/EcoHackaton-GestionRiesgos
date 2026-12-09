package ec.alertabarrio.reportes.dominio;

import ec.alertabarrio.ia.v1.Clase;

/**
 * Clase que devuelve el modelo YOLO (docs/convenciones.md §6).
 *
 * <p>`otro` existe en el contrato como salida segura del modelo, pero NUNCA
 * aparece en `clasificacion.clase`: cuando la IA devuelve `otro` el reporte
 * queda pendiente con `clasificacion: null` (docs/api.md §3.1).
 */
public enum ClaseFoto {
    GRIETA("grieta"),
    HUNDIMIENTO("hundimiento"),
    ALCANTARILLA_TAPADA("alcantarilla_tapada"),
    AGUA_ESTANCADA("agua_estancada"),
    OTRO("otro");

    private final String slug;

    ClaseFoto(String slug) { this.slug = slug; }

    public String slug() { return slug; }

    /** true solo para las cuatro clases que pueden confirmar un reporte. */
    public boolean esConcreta() {
        return this != OTRO;
    }

    /**
     * Traduce el enum de proto a nuestro slug. Devuelve null tanto para
     * CLASE_NO_ESPECIFICADA como para un valor que este .proto no conoce
     * (UNRECOGNIZED): en los dos casos el reporte no se confirma.
     */
    public static ClaseFoto desdeProto(Clase clase) {
        if (clase == null) return null;
        return switch (clase) {
            case CLASE_GRIETA -> GRIETA;
            case CLASE_HUNDIMIENTO -> HUNDIMIENTO;
            case CLASE_ALCANTARILLA_TAPADA -> ALCANTARILLA_TAPADA;
            case CLASE_AGUA_ESTANCADA -> AGUA_ESTANCADA;
            case CLASE_OTRO -> OTRO;
            case CLASE_NO_ESPECIFICADA, UNRECOGNIZED -> null;
        };
    }
}

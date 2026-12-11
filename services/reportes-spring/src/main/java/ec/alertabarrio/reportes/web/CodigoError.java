package ec.alertabarrio.reportes.web;

import org.springframework.http.HttpStatus;

/**
 * Catalogo de `codigo` de docs/api.md §4.1, limitado a los codigos que este
 * servicio puede devolver. El cliente compara `codigo`, nunca `detail`.
 */
public enum CodigoError {

    SOLICITUD_INVALIDA("solicitud_invalida", HttpStatus.BAD_REQUEST, "Solicitud invalida"),
    NO_ENCONTRADO("no_encontrado", HttpStatus.NOT_FOUND, "No encontrado"),
    FOTO_DEMASIADO_GRANDE("foto_demasiado_grande", HttpStatus.PAYLOAD_TOO_LARGE, "Contenido demasiado grande"),
    FORMATO_NO_ADMITIDO("formato_no_admitido", HttpStatus.UNSUPPORTED_MEDIA_TYPE, "Tipo de contenido no admitido"),
    FUERA_DE_COBERTURA("fuera_de_cobertura", HttpStatus.UNPROCESSABLE_ENTITY, "No procesable"),
    VALOR_NO_ACEPTABLE("valor_no_aceptable", HttpStatus.UNPROCESSABLE_ENTITY, "No procesable"),
    ROL_INSUFICIENTE("rol_insuficiente", HttpStatus.FORBIDDEN, "Prohibido"),
    CONFLICTO("conflicto_revision", HttpStatus.CONFLICT, "Revisión desactualizada"),
    ERROR_INTERNO("error_interno", HttpStatus.INTERNAL_SERVER_ERROR, "Error interno");

    private final String codigo;
    private final HttpStatus estado;
    private final String titulo;

    CodigoError(String codigo, HttpStatus estado, String titulo) {
        this.codigo = codigo;
        this.estado = estado;
        this.titulo = titulo;
    }

    public String codigo() { return codigo; }
    public HttpStatus estado() { return estado; }
    public String titulo() { return titulo; }

    /** `type` se forma como https://alertabarrio.ec/errores/{codigo}. */
    public String type() { return "https://alertabarrio.ec/errores/" + codigo; }
}

package ec.alertabarrio.reportes.web;

import jakarta.servlet.http.HttpServletRequest;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Identidad del llamante, tomada SOLO de las cabeceras internas que escribe el
 * Gateway despues de validar el JWT (docs/api.md §2.4).
 *
 * <p>Este servicio no verifica firmas: confia en el Gateway, que borra
 * `X-Usuario-Id` y `X-Usuario-Rol` de toda peticion entrante antes de poner
 * las suyas. Por eso aqui el cuerpo de la peticion NUNCA es fuente de
 * identidad: un `usuario_id` o un `rol` enviados en el formulario se ignoran.
 *
 * <p>Si la cabecera falta (ruta publica o peticion directa al puerto interno),
 * el reporte se guarda como anonimo: `usuario_id: null`, que es un valor
 * previsto por el contrato.
 */
public final class Identidad {

    private static final Logger log = LoggerFactory.getLogger(Identidad.class);

    public static final String CABECERA_USUARIO = "X-Usuario-Id";
    public static final String CABECERA_ROL = "X-Usuario-Rol";
    public static final String CABECERA_CORRELACION = "X-Correlacion-Id";

    private Identidad() { }

    /** `usuario_id` del JWT validado, o null si no hay identidad fiable. */
    public static String usuarioId(HttpServletRequest peticion) {
        String valor = peticion.getHeader(CABECERA_USUARIO);
        if (valor == null || valor.isBlank()) return null;
        try {
            // Un UUID mal formado significa que algo no cuadra en el Gateway:
            // se descarta en lugar de guardarlo tal cual.
            return UUID.fromString(valor.trim()).toString().toLowerCase();
        } catch (IllegalArgumentException e) {
            log.warn("Cabecera {} con formato no UUID; se trata el reporte como anonimo",
                CABECERA_USUARIO);
            return null;
        }
    }

    public static String rol(HttpServletRequest peticion) {
        String valor = peticion.getHeader(CABECERA_ROL);
        return valor == null || valor.isBlank() ? null : valor.trim();
    }

    public static String correlacionId(HttpServletRequest peticion) {
        String valor = peticion.getHeader(CABECERA_CORRELACION);
        return valor == null || valor.isBlank() ? null : valor.trim();
    }
}

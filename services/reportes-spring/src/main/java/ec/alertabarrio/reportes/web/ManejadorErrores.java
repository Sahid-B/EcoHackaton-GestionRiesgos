package ec.alertabarrio.reportes.web;

import ec.alertabarrio.reportes.comun.Fechas;
import ec.alertabarrio.reportes.config.ReportesPropiedades;
import jakarta.servlet.http.HttpServletRequest;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.support.MissingServletRequestPartException;
import org.springframework.web.servlet.NoHandlerFoundException;
import org.springframework.web.servlet.resource.NoResourceFoundException;
import org.springframework.web.HttpMediaTypeNotSupportedException;

/**
 * Traduce cualquier fallo al cuerpo unico de error del proyecto:
 * application/problem+json con los nombres estandar del RFC 9457
 * (`type`, `title`, `status`, `detail`, `instance`) mas las extensiones
 * `codigo`, `ocurrido_en` y `errores` (docs/api.md §4).
 */
@RestControllerAdvice
public class ManejadorErrores {

    private static final Logger log = LoggerFactory.getLogger(ManejadorErrores.class);

    private final ReportesPropiedades propiedades;

    public ManejadorErrores(ReportesPropiedades propiedades) {
        this.propiedades = propiedades;
    }

    @ExceptionHandler(ErrorApi.class)
    public ResponseEntity<Map<String, Object>> errorApi(ErrorApi e, HttpServletRequest peticion) {
        return respuesta(e.codigo(), e.getMessage(), e.errores(), peticion);
    }

    /** Falta la parte `foto` del multipart. */
    @ExceptionHandler(MissingServletRequestPartException.class)
    public ResponseEntity<Map<String, Object>> parteAusente(
            MissingServletRequestPartException e, HttpServletRequest peticion) {
        return respuesta(CodigoError.SOLICITUD_INVALIDA,
            "Falta la parte obligatoria " + e.getRequestPartName() + ".",
            List.of(new ErrorApi.ErrorCampo(e.getRequestPartName(), "Es obligatorio.")),
            peticion);
    }

    /** Falta un campo obligatorio del formulario o un parametro de consulta. */
    @ExceptionHandler(MissingServletRequestParameterException.class)
    public ResponseEntity<Map<String, Object>> parametroAusente(
            MissingServletRequestParameterException e, HttpServletRequest peticion) {
        return respuesta(CodigoError.SOLICITUD_INVALIDA,
            "Falta el parametro obligatorio " + e.getParameterName() + ".",
            List.of(new ErrorApi.ErrorCampo(e.getParameterName(), "Es obligatorio.")),
            peticion);
    }

    /** `lat=abc`, `pagina=x`: el tipo no cuadra. */
    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<Map<String, Object>> tipoIncorrecto(
            MethodArgumentTypeMismatchException e, HttpServletRequest peticion) {
        return respuesta(CodigoError.SOLICITUD_INVALIDA,
            "El valor de " + e.getName() + " no tiene el tipo esperado.",
            List.of(new ErrorApi.ErrorCampo(e.getName(), "Tipo invalido.")),
            peticion);
    }

    /**
     * La foto supera el limite del contenedor de servlets. Es el mismo caso
     * que valida AlmacenFotos, pero Tomcat corta antes de llegar al metodo.
     */
    @ExceptionHandler(MaxUploadSizeExceededException.class)
    public ResponseEntity<Map<String, Object>> fotoGrande(
            MaxUploadSizeExceededException e, HttpServletRequest peticion) {
        return respuesta(CodigoError.FOTO_DEMASIADO_GRANDE,
            "La foto supera el tamano maximo permitido.", List.of(), peticion);
    }

    /**
     * Ruta inexistente (por ejemplo `/reportes//foto`): es un 404 del
     * catalogo, no un error interno.
     */
    @ExceptionHandler({NoResourceFoundException.class, NoHandlerFoundException.class})
    public ResponseEntity<Map<String, Object>> rutaInexistente(
            Exception e, HttpServletRequest peticion) {
        return respuesta(CodigoError.NO_ENCONTRADO,
            "La ruta solicitada no existe.", List.of(), peticion);
    }

    @ExceptionHandler(org.springframework.http.converter.HttpMessageNotReadableException.class)
    public ResponseEntity<Map<String,Object>> jsonNoValido(Exception e,HttpServletRequest peticion) {
        return respuesta(CodigoError.SOLICITUD_INVALIDA,"El cuerpo JSON no tiene el formato esperado.",List.of(),peticion);
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<Map<String, Object>> noPrevisto(Exception e, HttpServletRequest peticion) {
        // El detalle que ve el ciudadano nunca lleva la traza ni el mensaje
        // interno (docs/api.md §4.2); la traza va solo al log del servicio.
        log.error("Fallo no previsto en {} {}", peticion.getMethod(), peticion.getRequestURI(), e);
        return respuesta(CodigoError.ERROR_INTERNO,
            "No se pudo completar la operacion. Intentalo de nuevo.", List.of(), peticion);
    }

    @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
    public ResponseEntity<Map<String, Object>> tipoContenidoNoAdmitido(
            HttpMediaTypeNotSupportedException e, HttpServletRequest peticion) {
        return respuesta(CodigoError.FORMATO_NO_ADMITIDO,
            "El reporte debe enviarse como multipart/form-data.", List.of(), peticion);
    }

    private ResponseEntity<Map<String, Object>> respuesta(
            CodigoError codigo, String detalle, List<ErrorApi.ErrorCampo> errores, HttpServletRequest peticion) {

        Map<String, Object> cuerpo = new LinkedHashMap<>();
        cuerpo.put("type", codigo.type());
        cuerpo.put("title", codigo.titulo());
        cuerpo.put("status", codigo.estado().value());
        cuerpo.put("detail", detalle);
        cuerpo.put("instance", instancia(peticion));
        cuerpo.put("codigo", codigo.codigo());
        cuerpo.put("ocurrido_en", Fechas.iso(Fechas.ahora()));
        if (errores != null && !errores.isEmpty()) {
            List<Map<String, String>> lista = new ArrayList<>();
            for (ErrorApi.ErrorCampo campo : errores) {
                Map<String, String> entrada = new LinkedHashMap<>();
                entrada.put("campo", campo.campo());
                entrada.put("mensaje", campo.mensaje());
                lista.add(entrada);
            }
            cuerpo.put("errores", lista);
        }

        return ResponseEntity.status(codigo.estado())
            .contentType(MediaType.APPLICATION_PROBLEM_JSON)
            .body(cuerpo);
    }

    /**
     * `instance` es la URI de la peticion que fallo, en su forma publica: el
     * Gateway quita `/api` al reenviar (StripPrefix=1, docs/api.md §1.1), asi
     * que aqui se vuelve a anadir para que el ciudadano vea la ruta que llamo.
     */
    private String instancia(HttpServletRequest peticion) {
        String uri = peticion.getRequestURI();
        if (uri == null || uri.isBlank()) return propiedades.getPrefijoPublico();
        return propiedades.getPrefijoPublico() + uri;
    }
}

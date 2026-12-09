package ec.alertabarrio.reportes.web;

import java.util.ArrayList;
import java.util.List;

/** Error de negocio que se traduce a application/problem+json (RFC 9457). */
public class ErrorApi extends RuntimeException {

    private final CodigoError codigo;
    private final List<ErrorCampo> errores = new ArrayList<>();

    public ErrorApi(CodigoError codigo, String detalle) {
        super(detalle);
        this.codigo = codigo;
    }

    public ErrorApi(CodigoError codigo, String detalle, List<ErrorCampo> errores) {
        super(detalle);
        this.codigo = codigo;
        if (errores != null) this.errores.addAll(errores);
    }

    public ErrorApi conCampo(String campo, String mensaje) {
        errores.add(new ErrorCampo(campo, mensaje));
        return this;
    }

    public CodigoError codigo() { return codigo; }
    public List<ErrorCampo> errores() { return errores; }

    public record ErrorCampo(String campo, String mensaje) { }
}

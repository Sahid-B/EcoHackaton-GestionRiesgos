package ec.alertabarrio.reportes.grpc;

import ec.alertabarrio.ia.v1.ClasificarRespuesta;

/**
 * Resultado de la llamada gRPC. Un fallo NO es una excepcion para quien llama:
 * el reporte se guarda igual y la respuesta al ciudadano sigue siendo 201.
 *
 * @param respuesta   la respuesta de ia-python, o null si la llamada fallo
 * @param motivoFallo codigo corto del fallo para el log y la auditoria
 *                    (`ia_unavailable`, `ia_deadline_exceeded`, ...)
 */
public record ResultadoIa(ClasificarRespuesta respuesta, String motivoFallo) {

    public static ResultadoIa ok(ClasificarRespuesta respuesta) {
        return new ResultadoIa(respuesta, null);
    }

    public static ResultadoIa fallo(String motivo) {
        return new ResultadoIa(null, motivo);
    }

    public boolean llamadaOk() {
        return respuesta != null && motivoFallo == null;
    }
}

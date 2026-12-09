package ec.alertabarrio.reportes.grpc;

import com.google.protobuf.ByteString;
import ec.alertabarrio.ia.v1.ClasificadorFotosGrpc;
import ec.alertabarrio.ia.v1.ClasificarPeticion;
import ec.alertabarrio.ia.v1.ClasificarRespuesta;
import ec.alertabarrio.ia.v1.Coordenada;
import ec.alertabarrio.ia.v1.Imagen;
import ec.alertabarrio.reportes.config.ReportesPropiedades;
import ec.alertabarrio.reportes.dominio.ReporteDocumento;
import ec.alertabarrio.reportes.servicio.TipoImagen;
import io.grpc.ManagedChannel;
import io.grpc.StatusRuntimeException;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * Cliente de `ia.v1.ClasificadorFotos/Clasificar` (proto/ia.proto).
 *
 * <p>Nunca propaga la excepcion de gRPC: cualquier fallo se convierte en un
 * {@link ResultadoIa} con motivo, porque el reporte debe guardarse igual.
 */
@Component
public class ClasificadorIaCliente {

    private static final Logger log = LoggerFactory.getLogger(ClasificadorIaCliente.class);

    private final ClasificadorFotosGrpc.ClasificadorFotosBlockingStub stub;
    private final long timeoutMs;
    private final double confianzaMinima;

    public ClasificadorIaCliente(ManagedChannel canalIa, ReportesPropiedades propiedades) {
        this.stub = ClasificadorFotosGrpc.newBlockingStub(canalIa);
        this.timeoutMs = propiedades.getIa().getTimeoutMs();
        this.confianzaMinima = propiedades.getIa().getConfianzaMinima();
    }

    public ResultadoIa clasificar(ReporteDocumento reporte, byte[] foto, TipoImagen tipo) {
        Imagen.Builder imagen = Imagen.newBuilder()
            .setContenido(ByteString.copyFrom(foto))
            .setTamanoBytes(foto.length);
        if (tipo != null) {
            imagen.setFormato(tipo.formatoProto());
        }
        if (reporte.getFoto() != null && reporte.getFoto().getNombreArchivo() != null) {
            // Nombre generado por el servidor, solo para la traza de ia-python.
            imagen.setNombreArchivo(reporte.getFoto().getNombreArchivo());
        }

        ClasificarPeticion peticion = ClasificarPeticion.newBuilder()
            .setReporteId(reporte.getId())
            .setImagen(imagen.build())
            .setUbicacion(Coordenada.newBuilder()
                .setLat(reporte.getLat())
                .setLon(reporte.getLon())
                .build())
            .setCiudad(reporte.getCiudad().slug())
            .setTipoRiesgoDeclarado(reporte.getTipoRiesgo().slug())
            .setConfianzaMinima((float) confianzaMinima)
            .build();

        try {
            ClasificarRespuesta respuesta = stub
                .withDeadlineAfter(timeoutMs, TimeUnit.MILLISECONDS)
                .clasificar(peticion);
            if (!reporte.getId().equals(respuesta.getReporteId())) {
                return ResultadoIa.fallo("ia_reporte_id_incorrecto");
            }
            return ResultadoIa.ok(respuesta);
        } catch (StatusRuntimeException e) {
            String motivo = "ia_" + e.getStatus().getCode().name().toLowerCase();
            log.warn("La IA no clasifico el reporte {}: {} ({})",
                reporte.getId(), e.getStatus().getCode(), e.getStatus().getDescription());
            return ResultadoIa.fallo(motivo);
        } catch (RuntimeException e) {
            log.warn("Fallo inesperado al llamar a la IA para el reporte {}", reporte.getId(), e);
            return ResultadoIa.fallo("ia_error_cliente");
        }
    }
}

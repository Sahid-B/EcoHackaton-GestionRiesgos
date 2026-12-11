package ec.alertabarrio.reportes.servicio;

import com.fasterxml.jackson.databind.ObjectMapper;
import ec.alertabarrio.reportes.comun.Fechas;
import ec.alertabarrio.reportes.config.ReportesPropiedades;
import ec.alertabarrio.reportes.dominio.EstadoReporte;
import ec.alertabarrio.reportes.dominio.EventoPendiente;
import ec.alertabarrio.reportes.dominio.FotoGuardada;
import ec.alertabarrio.reportes.dominio.ReporteDocumento;
import ec.alertabarrio.reportes.eventos.PublicadorEventos;
import ec.alertabarrio.reportes.eventos.SobreEvento;
import ec.alertabarrio.reportes.grpc.ClasificadorIaCliente;
import ec.alertabarrio.reportes.grpc.ResultadoIa;
import ec.alertabarrio.reportes.repositorio.ConsultaReportes;
import ec.alertabarrio.reportes.repositorio.ReporteConsultas;
import ec.alertabarrio.reportes.repositorio.ReporteRepositorio;
import ec.alertabarrio.reportes.web.CodigoError;
import ec.alertabarrio.reportes.web.DatosReporteNuevo;
import ec.alertabarrio.reportes.web.ErrorApi;
import java.time.Instant;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * Orquesta el alta de un reporte: guardar la foto, guardar el documento,
 * pedir la clasificacion a la IA, decidir si se confirma y publicar el evento.
 *
 * <p>Orden deliberado: el reporte se guarda SIEMPRE antes de hablar con la IA
 * y el evento se guarda en la bandeja de salida ANTES de publicarlo. Asi
 * ningun fallo de la IA o de RabbitMQ pierde el reporte del ciudadano ni el
 * evento, y no se necesitan transacciones multi-documento (el MongoDB de
 * desarrollo es standalone).
 */
@Service
public class ReportesServicio {

    private static final Logger log = LoggerFactory.getLogger(ReportesServicio.class);

    private final ReporteRepositorio repositorio;
    private final ReporteConsultas consultas;
    private final AlmacenFotos almacen;
    private final ClasificadorIaCliente ia;
    private final PublicadorEventos publicador;
    private final ReportesPropiedades propiedades;
    private final ObjectMapper json;

    public ReportesServicio(ReporteRepositorio repositorio, ReporteConsultas consultas,
                            AlmacenFotos almacen, ClasificadorIaCliente ia,
                            PublicadorEventos publicador, ReportesPropiedades propiedades,
                            ObjectMapper json) {
        this.repositorio = repositorio;
        this.consultas = consultas;
        this.almacen = almacen;
        this.ia = ia;
        this.publicador = publicador;
        this.propiedades = propiedades;
        this.json = json;
    }

    public ReporteDocumento crear(DatosReporteNuevo datos) {
        String reporteId = UUID.randomUUID().toString();
        Instant ahora = Fechas.ahora();

        // 1. Foto: valida formato real y tamano, y usa un nombre del servidor.
        FotoGuardada foto = almacen.guardar(reporteId, datos.foto(), datos.nombreOriginalFoto());
        TipoImagen tipo = TipoImagen.deTipoContenido(foto.getTipoContenido());

        // 2. El reporte nace pendiente, con clasificacion null.
        ReporteDocumento reporte = new ReporteDocumento();
        reporte.setId(reporteId);
        reporte.setUsuarioId(datos.usuarioId());
        reporte.setCiudad(datos.ciudad());
        reporte.setTipoRiesgo(datos.tipoRiesgo());
        reporte.setDescripcion(datos.descripcion());
        reporte.setCategoria(datos.categoria());
        reporte.setLugar(datos.lugar());
        reporte.setObservadoEn(datos.observadoEn());
        reporte.setSituacion(datos.observadoEn()==null?"sin_actualizar":"activo");
        reporte.setLat(datos.lat());
        reporte.setLon(datos.lon());
        reporte.setEstado(EstadoReporte.PENDIENTE);
        reporte.setFoto(foto);
        reporte.setClasificacion(null);
        reporte.setCreadoEn(ahora);
        reporte.setActualizadoEn(ahora);

        try {
            repositorio.save(reporte);
        } catch (RuntimeException e) {
            // Si no se puede guardar, la foto huerfana no sirve de nada.
            almacen.borrar(foto.getNombreArchivo());
            throw e;
        }

        // 3. Clasificacion por gRPC. Un fallo no interrumpe nada.
        ResultadoIa resultado = ia.clasificar(reporte, datos.foto(), tipo);
        DecisionConfirmacion.Decision decision = DecisionConfirmacion.evaluar(
            resultado, propiedades.getIa().getConfianzaMinima(), Fechas.ahora());

        if (!decision.confirmar() || !"peligro".equals(reporte.getCategoria())) {
            reporte.setMotivoNoConfirmado(decision.motivo());
            reporte.setActualizadoEn(Fechas.ahora());
            repositorio.save(reporte);
            log.info("Reporte {} queda pendiente ({}); no se publica ningun evento",
                reporteId, decision.motivo());
            return reporte;
        }

        // 4. Confirmado: estado, clasificacion y evento en la bandeja de salida.
        confirmar(reporte, decision, "ia");
        return reporte;
    }

    /**
     * Pasa el reporte a confirmado, deja el evento en la bandeja de salida y
     * trata de publicarlo. Si RabbitMQ falla, el evento queda pendiente con su
     * `evento_id` ya fijado y lo reintenta {@code ReintentoEventos}.
     */
    public void confirmar(ReporteDocumento reporte, DecisionConfirmacion.Decision decision,
                          String confirmadoPor) {
        Instant ahora = Fechas.ahora();
        reporte.setEstado(EstadoReporte.CONFIRMADO);
        reporte.setClasificacion(decision.clasificacion());
        reporte.setConfirmadoPor(confirmadoPor);
        reporte.setMotivoNoConfirmado(null);
        reporte.setActualizadoEn(ahora);

        String eventoId = UUID.randomUUID().toString();
        String sobre = SobreEvento.reporteConfirmado(
            json, reporte, eventoId, confirmadoPor, ahora, propiedades.getPrefijoPublico()).toString();

        EventoPendiente pendiente = new EventoPendiente(
            eventoId, SobreEvento.TIPO_REPORTE_CONFIRMADO,
            propiedades.getEventos().getRoutingKeyReporteConfirmado(), sobre, ahora);
        reporte.setEventoPendiente(pendiente);
        repositorio.save(reporte);

        boolean publicado = publicador.publicar(
            pendiente.getRoutingKey(), pendiente.getTipo(), eventoId, ahora, sobre);

        if (publicado) {
            reporte.setEventoPendiente(null);
            reporte.setEventoPublicadoEn(Fechas.ahora());
            repositorio.save(reporte);
        } else {
            pendiente.setIntentos(1);
            pendiente.setUltimoIntentoEn(Fechas.ahora());
            pendiente.setUltimoError("no confirmado por RabbitMQ en el primer intento");
            repositorio.save(reporte);
            log.warn("Reporte {} confirmado pero su evento {} queda pendiente de publicar",
                reporte.getId(), eventoId);
        }
    }

    /** Guarda revisión y bandeja de salida sin sobrescribir cambios de otra autoridad. */
    public void guardarRevision(ReporteDocumento reporte,Instant esperado,boolean publicar) {
        Instant ahora=Fechas.ahora();
        String eventoId=null,sobre=null;
        if(publicar) {
            eventoId=UUID.randomUUID().toString();
            sobre=SobreEvento.reporteConfirmado(json,reporte,eventoId,"autoridad",ahora,propiedades.getPrefijoPublico()).toString();
            reporte.setEventoPendiente(new EventoPendiente(eventoId,SobreEvento.TIPO_REPORTE_CONFIRMADO,
                propiedades.getEventos().getRoutingKeyReporteConfirmado(),sobre,ahora));
        }
        if(!consultas.guardarSeguimiento(reporte,esperado,publicar))
            throw new ErrorApi(CodigoError.CONFLICTO,"Otra persona actualizó este incidente. Actualiza los puntos y revisa los cambios antes de guardar.");
        if(publicar && publicador.publicar(propiedades.getEventos().getRoutingKeyReporteConfirmado(),
            SobreEvento.TIPO_REPORTE_CONFIRMADO,eventoId,ahora,sobre))
            consultas.marcarEventoPublicado(reporte.getId(),eventoId,Fechas.ahora());
    }

    public ReporteConsultas.Pagina listar(ConsultaReportes consulta) {
        return consultas.buscar(consulta);
    }

    public ReporteDocumento obtener(String reporteId) {
        return repositorio.findById(reporteId).orElseThrow(() -> new ErrorApi(
            CodigoError.NO_ENCONTRADO, "No existe un reporte con ese identificador."));
    }

    /** Bytes y tipo de contenido de la foto de un reporte. */
    public FotoDescargada descargarFoto(String reporteId) {
        ReporteDocumento reporte = obtener(reporteId);
        if (reporte.getFoto() == null) {
            throw new ErrorApi(CodigoError.NO_ENCONTRADO, "El reporte no tiene foto guardada.");
        }
        byte[] datos = almacen.leer(reporte.getFoto().getNombreArchivo());
        if (datos == null) {
            // El documento existe pero el archivo no esta en el volumen.
            log.error("Falta en disco la foto {} del reporte {}",
                reporte.getFoto().getNombreArchivo(), reporteId);
            throw new ErrorApi(CodigoError.NO_ENCONTRADO, "La foto de este reporte no esta disponible.");
        }
        return new FotoDescargada(datos, reporte.getFoto().getTipoContenido());
    }

    public record FotoDescargada(byte[] datos, String tipoContenido) { }
}

package ec.alertabarrio.reportes.dominio;

import java.time.Instant;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.index.CompoundIndexes;
import org.springframework.data.mongodb.core.mapping.Document;
import org.springframework.data.mongodb.core.mapping.Field;

/**
 * Documento de la coleccion `reportes` (base `reportes` de MongoDB).
 *
 * <p>Los nombres de campo son los del contrato: snake_case en espanol
 * (docs/convenciones.md §8), para que lo guardado y lo que viaja por la API
 * se lean igual desde mongosh.
 *
 * <p>`evento_pendiente` es la bandeja de salida: si RabbitMQ falla despues de
 * guardar, el evento queda aqui con su `evento_id` estable y una tarea
 * periodica lo reintenta. Asi no hacen falta transacciones multi-documento
 * (el MongoDB de desarrollo es standalone).
 */
@Document(collection = "reportes")
@CompoundIndexes({
    @CompoundIndex(name = "ciudad_creado", def = "{'ciudad': 1, 'creado_en': -1}"),
    @CompoundIndex(name = "estado_creado", def = "{'estado': 1, 'creado_en': -1}"),
    @CompoundIndex(name = "evento_pendiente_creado", def = "{'evento_pendiente.creado_en': 1}", sparse = true)
})
public class ReporteDocumento {

    /** UUID v4 generado por el servidor; es el `reporte_id` del contrato. */
    @Id
    private String id;

    @Field("usuario_id")
    private String usuarioId;

    @Field("ciudad")
    private Ciudad ciudad;

    @Field("tipo_riesgo")
    private TipoRiesgo tipoRiesgo;

    @Field("descripcion")
    private String descripcion;

    @Field("categoria")
    private String categoria;

    @Field("lat")
    private double lat;

    @Field("lon")
    private double lon;

    @Field("estado")
    private EstadoReporte estado;

    @Field("foto")
    private FotoGuardada foto;

    /** null siempre que la IA no haya confirmado el reporte. */
    @Field("clasificacion")
    private ClasificacionGuardada clasificacion;

    /** Auditoria interna: por que no se confirmo. No se expone por la API. */
    @Field("motivo_no_confirmado")
    private String motivoNoConfirmado;

    @Field("confirmado_por")
    private String confirmadoPor;

    @Field("evento_pendiente")
    private EventoPendiente eventoPendiente;

    @Field("evento_publicado_en")
    private Instant eventoPublicadoEn;

    @Field("creado_en")
    private Instant creadoEn;

    @Field("actualizado_en")
    private Instant actualizadoEn;

    public String getCategoria() { return categoria == null ? "peligro" : categoria; }
    public void setCategoria(String valor) { categoria = valor; }

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getUsuarioId() { return usuarioId; }
    public void setUsuarioId(String usuarioId) { this.usuarioId = usuarioId; }
    public Ciudad getCiudad() { return ciudad; }
    public void setCiudad(Ciudad ciudad) { this.ciudad = ciudad; }
    public TipoRiesgo getTipoRiesgo() { return tipoRiesgo; }
    public void setTipoRiesgo(TipoRiesgo tipoRiesgo) { this.tipoRiesgo = tipoRiesgo; }
    public String getDescripcion() { return descripcion; }
    public void setDescripcion(String descripcion) { this.descripcion = descripcion; }
    public double getLat() { return lat; }
    public void setLat(double lat) { this.lat = lat; }
    public double getLon() { return lon; }
    public void setLon(double lon) { this.lon = lon; }
    public EstadoReporte getEstado() { return estado; }
    public void setEstado(EstadoReporte estado) { this.estado = estado; }
    public FotoGuardada getFoto() { return foto; }
    public void setFoto(FotoGuardada foto) { this.foto = foto; }
    public ClasificacionGuardada getClasificacion() { return clasificacion; }
    public void setClasificacion(ClasificacionGuardada c) { this.clasificacion = c; }
    public String getMotivoNoConfirmado() { return motivoNoConfirmado; }
    public void setMotivoNoConfirmado(String m) { this.motivoNoConfirmado = m; }
    public String getConfirmadoPor() { return confirmadoPor; }
    public void setConfirmadoPor(String confirmadoPor) { this.confirmadoPor = confirmadoPor; }
    public EventoPendiente getEventoPendiente() { return eventoPendiente; }
    public void setEventoPendiente(EventoPendiente e) { this.eventoPendiente = e; }
    public Instant getEventoPublicadoEn() { return eventoPublicadoEn; }
    public void setEventoPublicadoEn(Instant v) { this.eventoPublicadoEn = v; }
    public Instant getCreadoEn() { return creadoEn; }
    public void setCreadoEn(Instant creadoEn) { this.creadoEn = creadoEn; }
    public Instant getActualizadoEn() { return actualizadoEn; }
    public void setActualizadoEn(Instant actualizadoEn) { this.actualizadoEn = actualizadoEn; }
}

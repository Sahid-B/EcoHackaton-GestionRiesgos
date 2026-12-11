package ec.alertabarrio.reportes.repositorio;

import ec.alertabarrio.reportes.dominio.ReporteDocumento;
import java.util.List;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Repository;

/**
 * Consulta paginada de GET /reportes. Se hace con MongoTemplate porque los
 * filtros son opcionales y combinables, y un metodo derivado por nombre
 * necesitaria una variante por combinacion.
 */
@Repository
public class ReporteConsultas {

    private final MongoTemplate plantilla;

    public ReporteConsultas(MongoTemplate plantilla) {
        this.plantilla = plantilla;
    }

    public Pagina buscar(ConsultaReportes consulta) {
        // El listado anterior conserva su contrato de reportes con fotografía.
        Query query = new Query(Criteria.where("foto").ne(null));
        if (consulta.ciudad() != null) {
            query.addCriteria(Criteria.where("ciudad").is(consulta.ciudad().slug()));
        }
        if (consulta.tipoRiesgo() != null) {
            query.addCriteria(Criteria.where("tipo_riesgo").is(consulta.tipoRiesgo().slug()));
        }
        if (consulta.estado() != null) {
            query.addCriteria(Criteria.where("estado").is(consulta.estado().slug()));
        }
        if (consulta.desde() != null) {
            query.addCriteria(Criteria.where("creado_en").gte(consulta.desde()));
        }

        long total = plantilla.count(query, ReporteDocumento.class);

        // Del mas reciente al mas antiguo, como dice el OpenAPI.
        query.with(Sort.by(Sort.Direction.DESC, "creado_en"))
             .skip((long) (consulta.pagina() - 1) * consulta.porPagina())
             .limit(consulta.porPagina());

        List<ReporteDocumento> items = plantilla.find(query, ReporteDocumento.class);
        return new Pagina(items, consulta.pagina(), consulta.porPagina(), total);
    }

    /** Sin ventana de siete días: un incidente sigue visible hasta su resolución. */
    public Pagina incidentes(ec.alertabarrio.reportes.dominio.Ciudad ciudad, int pagina, boolean resueltos) {
        Query q = new Query(Criteria.where("ciudad").is(ciudad.slug())
            .and("estado").ne("descartado"));
        if (!resueltos) q.addCriteria(Criteria.where("situacion").ne("resuelto"));
        long total = plantilla.count(q, ReporteDocumento.class);
        q.with(Sort.by(Sort.Order.desc("actualizado_en"), Sort.Order.asc("_id")))
            .skip((long)(pagina-1)*100).limit(100);
        return new Pagina(plantilla.find(q, ReporteDocumento.class), pagina, 100, total);
    }

    public java.util.List<String> referenciasGestionadas(ec.alertabarrio.reportes.dominio.Ciudad ciudad) {
        Query q=new Query(Criteria.where("ciudad").is(ciudad.slug()).and("fuente_url").ne(null));
        q.fields().include("_id");
        return plantilla.find(q,ReporteDocumento.class).stream().map(ReporteDocumento::getId).toList();
    }

    /** Compara la revisión leída y añade auditoría en la misma actualización atómica. */
    public boolean guardarSeguimiento(ReporteDocumento d,java.time.Instant esperado,boolean publicar) {
        var q=new Query(Criteria.where("_id").is(d.getId()).and("actualizado_en").is(esperado));
        var u=new org.springframework.data.mongodb.core.query.Update()
            .set("situacion",d.getSituacion()).set("estado",d.getEstado().slug())
            .set("nota_publica",d.getNotaPublica()).set("precision_fecha",d.getPrecisionFecha())
            .set("fuente_nombre",d.getFuenteNombre()).set("fuente_url",d.getFuenteUrl())
            .set("lugar",d.getLugar()).set("observado_en",d.getObservadoEn())
            .set("revision_humana",d.isRevisionHumana()).set("revisado_en",d.getRevisadoEn())
            .set("actualizado_en",d.getActualizadoEn()).set("confirmado_por",d.getConfirmadoPor())
            .push("seguimiento",d.getSeguimiento().get(d.getSeguimiento().size()-1));
        if(publicar)u.set("evento_pendiente",d.getEventoPendiente());
        if("resuelto".equals(d.getSituacion()) || d.getEstado()!=ec.alertabarrio.reportes.dominio.EstadoReporte.CONFIRMADO)
            u.unset("evento_pendiente");
        return plantilla.updateFirst(q,u,ReporteDocumento.class).getModifiedCount()==1;
    }
    public void registrarResultadoEvento(String id,ec.alertabarrio.reportes.dominio.EventoPendiente evento,boolean ok,java.time.Instant ahora) {
        var q=new Query(Criteria.where("_id").is(id).and("evento_pendiente.eventoId").is(evento.getEventoId()));
        var u=new org.springframework.data.mongodb.core.query.Update();
        if(ok)u.unset("evento_pendiente").set("evento_publicado_en",ahora);
        else u.inc("evento_pendiente.intentos",1).set("evento_pendiente.ultimoIntentoEn",ahora)
            .set("evento_pendiente.ultimoError","RabbitMQ no confirmó el evento");
        plantilla.updateFirst(q,u,ReporteDocumento.class);
    }
    public void marcarEventoPublicado(String id,String eventoId,java.time.Instant ahora) {
        plantilla.updateFirst(new Query(Criteria.where("_id").is(id).and("evento_pendiente.eventoId").is(eventoId)),
            new org.springframework.data.mongodb.core.query.Update().unset("evento_pendiente").set("evento_publicado_en",ahora),ReporteDocumento.class);
    }

    public record Pagina(List<ReporteDocumento> items, int pagina, int porPagina, long total) { }
}

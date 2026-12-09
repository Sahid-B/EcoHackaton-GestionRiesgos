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
        Query query = new Query();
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

    public record Pagina(List<ReporteDocumento> items, int pagina, int porPagina, long total) { }
}

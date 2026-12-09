package ec.alertabarrio.reportes.repositorio;

import ec.alertabarrio.reportes.dominio.ReporteDocumento;
import java.util.List;
import org.springframework.data.mongodb.repository.MongoRepository;

public interface ReporteRepositorio extends MongoRepository<ReporteDocumento, String> {

    /** Reportes con un evento todavia sin confirmar en RabbitMQ. */
    List<ReporteDocumento> findTop50ByEventoPendienteNotNullOrderByCreadoEnAsc();
}

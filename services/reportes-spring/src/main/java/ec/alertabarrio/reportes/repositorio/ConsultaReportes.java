package ec.alertabarrio.reportes.repositorio;

import ec.alertabarrio.reportes.dominio.Ciudad;
import ec.alertabarrio.reportes.dominio.EstadoReporte;
import ec.alertabarrio.reportes.dominio.TipoRiesgo;
import java.time.Instant;

/** Filtros de GET /reportes, exactamente los del OpenAPI. */
public record ConsultaReportes(
    Ciudad ciudad,
    TipoRiesgo tipoRiesgo,
    EstadoReporte estado,
    Instant desde,
    int pagina,
    int porPagina
) { }

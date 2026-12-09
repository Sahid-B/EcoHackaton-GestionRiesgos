package ec.alertabarrio.reportes.web;

import com.fasterxml.jackson.annotation.JsonPropertyOrder;
import java.util.List;

/** Esquema `PaginaReportes` de docs/openapi.yaml. */
@JsonPropertyOrder({"items", "pagina", "por_pagina", "total"})
public record PaginaReportesRespuesta(
    List<ReporteRespuesta> items,
    int pagina,
    int por_pagina,
    long total
) { }

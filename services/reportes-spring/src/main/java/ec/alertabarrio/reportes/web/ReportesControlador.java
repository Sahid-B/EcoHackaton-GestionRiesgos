package ec.alertabarrio.reportes.web;

import ec.alertabarrio.reportes.config.ReportesPropiedades;
import ec.alertabarrio.reportes.dominio.ReporteDocumento;
import ec.alertabarrio.reportes.repositorio.ConsultaReportes;
import ec.alertabarrio.reportes.repositorio.ReporteConsultas;
import ec.alertabarrio.reportes.servicio.ReportesServicio;
import ec.alertabarrio.reportes.servicio.ValidadorDatos;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.ArrayList;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/**
 * Rutas internas del servicio (docs/api.md §1.2). El Gateway publica las
 * mismas rutas con el prefijo /api y StripPrefix=1:
 *
 * <pre>
 *   POST /api/reportes              ->  POST /reportes
 *   GET  /api/reportes              ->  GET  /reportes
 *   GET  /api/reportes/{id}/foto    ->  GET  /reportes/{id}/foto
 * </pre>
 *
 * <p>Esta entrega cubre el contrato minimo del issue #5. Los endpoints
 * opcionales (`GET /reportes/{id}` y `PATCH /reportes/{id}/estado`) no se
 * implementan aqui: estan marcados `x-alcance: opcional` en el OpenAPI.
 */
@RestController
@RequestMapping("/reportes")
public class ReportesControlador {

    private static final Logger log = LoggerFactory.getLogger(ReportesControlador.class);

    private final ReportesServicio servicio;
    private final ReportesPropiedades propiedades;

    public ReportesControlador(ReportesServicio servicio, ReportesPropiedades propiedades) {
        this.servicio = servicio;
        this.propiedades = propiedades;
    }

    /** POST /reportes — multipart con la foto y los datos. 201 siempre que se guarde. */
    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE,
                 produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<ReporteRespuesta> crear(
            @RequestParam("foto") MultipartFile foto,
            @RequestParam(value = "tipo_riesgo", required = false) String tipoRiesgo,
            @RequestParam(value = "ciudad", required = false) String ciudad,
            @RequestParam(value = "lat", required = false) Double lat,
            @RequestParam(value = "lon", required = false) Double lon,
            @RequestParam(value = "descripcion", required = false) String descripcion,
            @RequestParam(value = "categoria", defaultValue = "peligro") String categoria,
            @RequestParam(value = "lugar", required = false) String lugar,
            @RequestParam(value = "observado_en", required = false) String observadoEn,
            HttpServletRequest peticion) {

        if (!List.of("peligro", "via_bloqueada", "ayuda").contains(categoria))
            throw new ErrorApi(CodigoError.VALOR_NO_ACEPTABLE, "Categoría de reporte no válida.");
        DatosReporteNuevo datos = new DatosReporteNuevo(
            ValidadorDatos.ciudadObligatoria(ciudad),
            ValidadorDatos.tipoRiesgoObligatorio(tipoRiesgo),
            lat == null ? 0 : lat,
            lon == null ? 0 : lon,
            ValidadorDatos.descripcionOpcional(descripcion),
            // La identidad sale SOLO de la cabecera del Gateway, nunca del cuerpo.
            Identidad.usuarioId(peticion),
            leer(foto),
            foto.getOriginalFilename(), categoria,
            DatosSeguimiento.texto(lugar, 160, false, "lugar"), DatosSeguimiento.fecha(observadoEn, false));

        ValidadorDatos.coordenadas(lat, lon);

        ReporteDocumento reporte = servicio.crear(datos);
        log.info("Reporte {} creado con estado {} (correlacion={})",
            reporte.getId(), reporte.getEstado().slug(), Identidad.correlacionId(peticion));

        ReporteRespuesta cuerpo = ReporteRespuesta.de(reporte, propiedades.getPrefijoPublico());
        return ResponseEntity.status(HttpStatus.CREATED)
            .header(HttpHeaders.LOCATION, propiedades.getPrefijoPublico() + "/reportes/" + reporte.getId())
            .body(cuerpo);
    }

    /** GET /reportes — filtros y paginacion exactamente como en el OpenAPI. */
    @GetMapping(produces = MediaType.APPLICATION_JSON_VALUE)
    public PaginaReportesRespuesta listar(
            @RequestParam(value = "ciudad", required = false) String ciudad,
            @RequestParam(value = "tipo_riesgo", required = false) String tipoRiesgo,
            @RequestParam(value = "estado", required = false) String estado,
            @RequestParam(value = "desde", required = false) String desde,
            @RequestParam(value = "pagina", required = false) Integer pagina,
            @RequestParam(value = "por_pagina", required = false) Integer porPagina) {

        ConsultaReportes consulta = new ConsultaReportes(
            ValidadorDatos.ciudadOpcional(ciudad),
            ValidadorDatos.tipoRiesgoOpcional(tipoRiesgo),
            ValidadorDatos.estadoOpcional(estado),
            ValidadorDatos.fechaDesdeOpcional(desde),
            ValidadorDatos.pagina(pagina),
            ValidadorDatos.porPagina(porPagina));

        ReporteConsultas.Pagina resultado = servicio.listar(consulta);
        List<ReporteRespuesta> items = new ArrayList<>(resultado.items().size());
        for (ReporteDocumento doc : resultado.items()) {
            items.add(ReporteRespuesta.de(doc, propiedades.getPrefijoPublico()));
        }
        return new PaginaReportesRespuesta(items, resultado.pagina(), resultado.porPagina(), resultado.total());
    }

    @GetMapping("/mapa")
    public java.util.Map<String, Object> mapa(@RequestParam("ciudad") String ciudad) {
        var consulta = new ConsultaReportes(ValidadorDatos.ciudadObligatoria(ciudad), null, null,
            java.time.Instant.now().minus(java.time.Duration.ofDays(7)), 1, 100);
        var pagina = servicio.listar(consulta);
        var puntos = pagina.items().stream()
            .filter(d -> d.getEstado() != ec.alertabarrio.reportes.dominio.EstadoReporte.DESCARTADO && !"resuelto".equals(d.getSituacion()))
            .map(d -> java.util.Map.<String, Object>of(
                "reporte_id", d.getId(), "ciudad", d.getCiudad().slug(),
                "tipo_riesgo", d.getTipoRiesgo().slug(), "categoria", d.getCategoria(),
                "lat", d.getLat(), "lon", d.getLon(), "estado", d.getEstado().slug(),
                "creado_en", ec.alertabarrio.reportes.comun.Fechas.iso(d.getCreadoEn())))
            .toList();
        return java.util.Map.of("items", puntos, "limite", 100, "ventana_dias", 7,
            "hay_mas", pagina.total() > 100);
    }

    /** GET /reportes/{reporte_id}/foto — sirve lo que `foto_url` promete. */
    @GetMapping("/{reporte_id}/foto")
    public ResponseEntity<byte[]> foto(@PathVariable("reporte_id") String reporteId) {
        String id = ValidadorDatos.uuidRuta(reporteId, "reporte_id");
        ReportesServicio.FotoDescargada foto = servicio.descargarFoto(id);
        return ResponseEntity.ok()
            .contentType(MediaType.parseMediaType(foto.tipoContenido()))
            .contentLength(foto.datos().length)
            .header(HttpHeaders.CACHE_CONTROL, "public, max-age=86400")
            .body(foto.datos());
    }

    private byte[] leer(MultipartFile foto) {
        if (foto == null || foto.isEmpty()) {
            throw new ErrorApi(CodigoError.SOLICITUD_INVALIDA, "La foto esta vacia.")
                .conCampo("foto", "Es obligatoria y no puede estar vacia.");
        }
        try {
            return foto.getBytes();
        } catch (IOException e) {
            throw new UncheckedIOException("No se pudo leer la foto enviada", e);
        }
    }
}

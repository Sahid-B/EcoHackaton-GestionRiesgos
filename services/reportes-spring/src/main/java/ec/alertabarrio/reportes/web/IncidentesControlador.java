package ec.alertabarrio.reportes.web;

import ec.alertabarrio.reportes.config.ReportesPropiedades;
import ec.alertabarrio.reportes.servicio.IncidentesServicio;
import ec.alertabarrio.reportes.servicio.ValidadorDatos;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.*;
import java.util.Map;

@RestController
@RequestMapping("/reportes")
public class IncidentesControlador {
    private final IncidentesServicio incidentes;
    private final ReportesPropiedades propiedades;
    public IncidentesControlador(IncidentesServicio incidentes, ReportesPropiedades propiedades) {
        this.incidentes=incidentes; this.propiedades=propiedades;
    }
    @GetMapping("/incidentes")
    public Map<String,Object> listar(@RequestParam("ciudad") String ciudad,
        @RequestParam(value="pagina",defaultValue="1") int pagina,
        @RequestParam(value="incluir_resueltos",defaultValue="false") boolean resueltos) {
        var datos=incidentes.listar(ValidadorDatos.ciudadObligatoria(ciudad),ValidadorDatos.pagina(pagina),resueltos);
        return Map.of("items",datos.items().stream().map(d->IncidenteRespuesta.de(d,propiedades.getPrefijoPublico())).toList(),
            "pagina",pagina,"por_pagina",100,"total",datos.total(),"hay_mas",(long)pagina*100<datos.total(),
            "consultado_en",ec.alertabarrio.reportes.comun.Fechas.iso(java.time.Instant.now()),
            "referencias_gestionadas",incidentes.referenciasGestionadas(ValidadorDatos.ciudadObligatoria(ciudad)),
            "alcance","Reportes disponibles; no cubren todos los incidentes de la ciudad. La revisión por IA no equivale a verificación en terreno.");
    }
    @PostMapping("/incidentes")
    public IncidenteRespuesta registrar(@RequestBody DatosIncidenteFuente datos,HttpServletRequest peticion) {
        if(!"autoridad".equals(Identidad.rol(peticion)) || Identidad.usuarioId(peticion)==null)
            throw new ErrorApi(CodigoError.ROL_INSUFICIENTE,"Solo una autoridad puede registrar una fuente.");
        return IncidenteRespuesta.de(incidentes.registrar(datos,Identidad.usuarioId(peticion)),propiedades.getPrefijoPublico());
    }
    @PatchMapping("/{id}/seguimiento")
    public IncidenteRespuesta revisar(@PathVariable("id") String id, @RequestBody DatosSeguimiento datos,
        HttpServletRequest peticion) {
        // Defensa adicional: la red interna sigue siendo de confianza, como el resto del servicio.
        if(!"autoridad".equals(Identidad.rol(peticion)) || Identidad.usuarioId(peticion)==null)
            throw new ErrorApi(CodigoError.ROL_INSUFICIENTE,"Solo una autoridad puede revisar un incidente.");
        return IncidenteRespuesta.de(incidentes.revisar(ValidadorDatos.uuidRuta(id,"reporte_id"),datos,
            Identidad.usuarioId(peticion)),propiedades.getPrefijoPublico());
    }
}

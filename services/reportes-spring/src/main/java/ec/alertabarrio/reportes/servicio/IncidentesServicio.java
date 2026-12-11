package ec.alertabarrio.reportes.servicio;

import ec.alertabarrio.reportes.dominio.*;
import ec.alertabarrio.reportes.repositorio.*;
import ec.alertabarrio.reportes.web.*;
import org.springframework.stereotype.Service;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

@Service
public class IncidentesServicio {
    private final ReporteConsultas consultas;
    private final ReporteRepositorio repositorio;
    private final ReportesServicio reportes;
    public IncidentesServicio(ReporteConsultas consultas,ReporteRepositorio repositorio,ReportesServicio reportes) {
        this.consultas=consultas; this.repositorio=repositorio; this.reportes=reportes;
    }
    public ReporteConsultas.Pagina listar(Ciudad ciudad,int pagina,boolean resueltos) {
        return consultas.incidentes(ciudad,pagina,resueltos);
    }
    public ReporteDocumento registrar(DatosIncidenteFuente datos,String responsable) {
        var ciudad=ValidadorDatos.ciudadObligatoria(datos.ciudad());
        var tipo=ValidadorDatos.tipoRiesgoObligatorio(datos.tipo_riesgo());
        ValidadorDatos.coordenadas(datos.lat(),datos.lon());
        String lugar=DatosSeguimiento.texto(datos.lugar(),160,true,"lugar");
        String fuente=DatosSeguimiento.texto(datos.fuente_nombre(),160,true,"fuente");
        String enlace=DatosSeguimiento.url(datos.fuente_url());
        String nota=DatosSeguimiento.texto(datos.nota_publica(),500,true,"nota pública");
        Instant observado=DatosSeguimiento.fecha(datos.observado_en(),true);
        String categoria=datos.categoria()==null?"peligro":datos.categoria();
        if(!List.of("peligro","via_bloqueada","ayuda").contains(categoria))throw new ErrorApi(CodigoError.VALOR_NO_ACEPTABLE,"Categoría no válida.");
        // La URL identifica la evidencia original y hace que la importación sea idempotente.
        String identidad=enlace+"|"+ciudad.slug()+"|"+tipo.slug()+"|"+String.format(java.util.Locale.ROOT,"%.6f|%.6f",datos.lat(),datos.lon());
        String id=java.util.UUID.nameUUIDFromBytes(identidad.getBytes(java.nio.charset.StandardCharsets.UTF_8)).toString();
        var existente=repositorio.findById(id);
        if(existente.isPresent())return existente.get();
        ReporteDocumento d=new ReporteDocumento();
        Instant ahora=ec.alertabarrio.reportes.comun.Fechas.ahora();
        d.setId(id);d.setCiudad(ciudad);d.setTipoRiesgo(tipo);d.setCategoria(categoria);
        d.setLat(datos.lat());d.setLon(datos.lon());d.setLugar(lugar);d.setFuenteNombre(fuente);d.setFuenteUrl(enlace);
        if(datos.precision_fecha()!=null && !List.of("hora","dia").contains(datos.precision_fecha()))throw new ErrorApi(CodigoError.VALOR_NO_ACEPTABLE,"Precisión de fecha no válida.");
        d.setPrecisionFecha(datos.precision_fecha());
        d.setNotaPublica(nota);d.setObservadoEn(observado);d.setEstado(EstadoReporte.PENDIENTE);
        d.setSituacion("sin_actualizar");d.setCreadoEn(ahora);d.setActualizadoEn(ahora);
        d.setSeguimiento(List.of(new ReporteDocumento.RegistroSeguimiento(ahora,responsable,"pendiente","sin_actualizar",nota,fuente,enlace,observado)));
        try { return repositorio.insert(d); }
        catch(org.springframework.dao.DuplicateKeyException e) { return reportes.obtener(id); }
    }
    public java.util.List<String> referenciasGestionadas(Ciudad ciudad) { return consultas.referenciasGestionadas(ciudad); }

    public ReporteDocumento revisar(String id,DatosSeguimiento datos,String responsable) {
        if(datos==null || !List.of("pendiente","confirmado","descartado").contains(datos.estado()==null?"":datos.estado())
            || !List.of("activo","en_reparacion","resuelto","sin_actualizar").contains(datos.situacion()==null?"":datos.situacion()))
            throw new ErrorApi(CodigoError.VALOR_NO_ACEPTABLE,"Revisa el estado y la situación del incidente.");
        if(!"confirmado".equals(datos.estado()) && List.of("en_reparacion","resuelto").contains(datos.situacion()))
            throw new ErrorApi(CodigoError.VALOR_NO_ACEPTABLE,"La reparación o resolución necesita revisión confirmada.");
        String nota=DatosSeguimiento.texto(datos.nota_publica(),500,true,"nota pública");
        String fuente=DatosSeguimiento.texto(datos.fuente_nombre(),160,true,"fuente de la evidencia");
        ReporteDocumento d=reportes.obtener(id);
        String url=DatosSeguimiento.evidencia(datos.fuente_url(),id,d.getFoto()!=null);
        Instant observado=DatosSeguimiento.fecha(datos.observado_en(),true);
        String lugar=DatosSeguimiento.texto(datos.lugar(),160,true,"lugar");
        Instant esperado=DatosSeguimiento.fecha(datos.actualizado_esperado(),true);
        if(!esperado.equals(d.getActualizadoEn()))throw new ErrorApi(CodigoError.CONFLICTO,"La revisión cambió. Actualiza los puntos antes de guardar.");
        boolean nuevaConfirmacion=!d.isRevisionHumana() && "confirmado".equals(datos.estado()) && !"resuelto".equals(datos.situacion());
        Instant ahora=ec.alertabarrio.reportes.comun.Fechas.ahora();
        if(!ahora.isAfter(esperado))ahora=esperado.plusMillis(1);
        var historial=new ArrayList<>(d.getSeguimiento());
        historial.add(new ReporteDocumento.RegistroSeguimiento(ahora,responsable,datos.estado(),datos.situacion(),nota,fuente,url,observado));
        d.setSeguimiento(historial); d.setSituacion(datos.situacion()); d.setNotaPublica(nota);
        d.setPrecisionFecha("hora");
        d.setFuenteNombre(fuente); d.setFuenteUrl(url); d.setLugar(lugar); d.setObservadoEn(observado);
        d.setRevisionHumana("confirmado".equals(datos.estado())); d.setRevisadoEn(ahora); d.setActualizadoEn(ahora);
        d.setEstado(switch(datos.estado()) { case "confirmado" -> EstadoReporte.CONFIRMADO; case "descartado" -> EstadoReporte.DESCARTADO; default -> EstadoReporte.PENDIENTE; });
        if(d.isRevisionHumana())d.setConfirmadoPor("autoridad");
        reportes.guardarRevision(d,esperado,nuevaConfirmacion);
        return d;
    }
}

package ec.alertabarrio.reportes.servicio;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import ec.alertabarrio.reportes.Fixtures;
import ec.alertabarrio.reportes.dominio.*;
import ec.alertabarrio.reportes.repositorio.*;
import ec.alertabarrio.reportes.web.*;
import org.junit.jupiter.api.Test;
import java.util.Optional;
class IncidentesServicioTest {
    final ReporteConsultas consultas=mock(ReporteConsultas.class);
    final ReporteRepositorio repo=mock(ReporteRepositorio.class);
    final ReportesServicio reportes=mock(ReportesServicio.class);
    final IncidentesServicio servicio=new IncidentesServicio(consultas,repo,reportes);
    DatosSeguimiento datos(String estado,String situacion,String esperado) {
        return new DatosSeguimiento(estado,situacion,"Revisión documentada","Fuente de prueba","https://ejemplo.test/evidencia","2026-12-08T14:35:01.902Z","Calle de prueba",esperado);
    }
    @Test void conserva_activos_anteriores_a_siete_dias() {
        servicio.listar(Ciudad.SANTO_DOMINGO,1,false);
        verify(consultas).incidentes(Ciudad.SANTO_DOMINGO,1,false);
    }
    @Test void revision_humana_no_depende_de_una_clasificacion_ia() {
        var d=Fixtures.reportePendiente();when(reportes.obtener(d.getId())).thenReturn(d);
        String esperado=ec.alertabarrio.reportes.comun.Fechas.iso(d.getActualizadoEn());
        servicio.revisar(d.getId(),datos("confirmado","activo",esperado),Fixtures.USUARIO_ID);
        assertThat(d.isRevisionHumana()).isTrue();assertThat(d.getConfirmadoPor()).isEqualTo("autoridad");
        assertThat(d.getSeguimiento()).hasSize(1);assertThat(d.getClasificacion()).isNull();
        verify(reportes).guardarRevision(eq(d),any(),eq(true));
    }
    @Test void cerrar_incidente_no_publica_nueva_alerta_de_peligro() {
        var d=Fixtures.reportePendiente();when(reportes.obtener(d.getId())).thenReturn(d);
        servicio.revisar(d.getId(),datos("confirmado","resuelto",ec.alertabarrio.reportes.comun.Fechas.iso(d.getActualizadoEn())),Fixtures.USUARIO_ID);
        assertThat(d.getSituacion()).isEqualTo("resuelto");verify(reportes).guardarRevision(eq(d),any(),eq(false));
    }
    @Test void rechaza_revision_desactualizada_y_no_guarda() {
        var d=Fixtures.reportePendiente();when(reportes.obtener(d.getId())).thenReturn(d);
        assertThatThrownBy(()->servicio.revisar(d.getId(),datos("confirmado","activo","2026-12-01T00:00:00Z"),Fixtures.USUARIO_ID)).isInstanceOf(ErrorApi.class);
        verify(reportes,never()).guardarRevision(any(),any(),anyBoolean());
    }
    @Test void resuelto_necesita_confirmacion_y_fecha_no_futura() {
        assertThatThrownBy(()->servicio.revisar(Fixtures.REPORTE_ID,datos("pendiente","resuelto","2026-12-01T00:00:00Z"),Fixtures.USUARIO_ID)).isInstanceOf(ErrorApi.class);
        assertThatThrownBy(()->DatosSeguimiento.fecha("2099-01-01T00:00:00Z",true)).isInstanceOf(ErrorApi.class);
        assertThatThrownBy(()->DatosSeguimiento.url("javascript:alert(1)")).isInstanceOf(ErrorApi.class);
    }
    @Test void foto_del_mismo_reporte_sirve_como_evidencia_sin_exigir_enlace_externo() {
        String propia="/api/reportes/"+Fixtures.REPORTE_ID+"/foto";
        assertThat(DatosSeguimiento.evidencia(null,Fixtures.REPORTE_ID,true)).isEqualTo(propia);
        assertThatThrownBy(()->DatosSeguimiento.evidencia("/api/reportes/otro/foto",Fixtures.REPORTE_ID,true)).isInstanceOf(ErrorApi.class);
        assertThatThrownBy(()->DatosSeguimiento.evidencia(propia,Fixtures.REPORTE_ID,false)).isInstanceOf(ErrorApi.class);
    }
    @Test void proyeccion_publica_distingue_ia_y_no_filtra_identidad() {
        var d=Fixtures.reportePendiente();d.setEstado(EstadoReporte.CONFIRMADO);d.setConfirmadoPor("ia");
        var publico=IncidenteRespuesta.de(d,"/api");assertThat(publico.verificacion()).isEqualTo("revision_ia");
        assertThat(publico.observado_en()).isNull();assertThat(publico.situacion()).isEqualTo("sin_actualizar");
        assertThat(publico.toString()).doesNotContain(Fixtures.USUARIO_ID,d.getDescripcion());
    }
    @Test void importacion_no_duplica_evidencia_ni_confirma_por_defecto() {
        var datos=new DatosIncidenteFuente("santo-domingo","socavon","peligro",-.25,-79.17,"Lugar de prueba","2026-12-08T14:00:00Z","Fuente","https://ejemplo.test/nota","Evidencia pendiente de revisión","hora");
        when(repo.insert(any(ReporteDocumento.class))).thenAnswer(a->a.getArgument(0));
        var d=servicio.registrar(datos,Fixtures.USUARIO_ID);
        assertThat(d.getEstado()).isEqualTo(EstadoReporte.PENDIENTE);assertThat(d.isRevisionHumana()).isFalse();
        when(repo.findById(d.getId())).thenReturn(Optional.of(d));
        assertThat(servicio.registrar(datos,Fixtures.USUARIO_ID)).isSameAs(d);
        verify(repo,times(1)).insert(any(ReporteDocumento.class));
    }
}

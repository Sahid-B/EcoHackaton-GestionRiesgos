package ec.alertabarrio.reportes.eventos;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import ec.alertabarrio.reportes.Fixtures;
import ec.alertabarrio.reportes.dominio.EstadoReporte;
import ec.alertabarrio.reportes.dominio.EventoPendiente;
import ec.alertabarrio.reportes.dominio.ReporteDocumento;
import ec.alertabarrio.reportes.repositorio.ReporteRepositorio;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

/** Recuperacion de la publicacion pendiente, con dobles. */
class ReintentoEventosTest {

    private static final String EVENTO_ID = "1b4e28ba-2fa1-4d3b-a2e1-3f5a6b7c8d90";

    private ReporteRepositorio repositorio;
    private ec.alertabarrio.reportes.repositorio.ReporteConsultas consultas;
    private PublicadorEventos publicador;
    private ReintentoEventos reintento;

    @BeforeEach
    void preparar() {
        repositorio = Mockito.mock(ReporteRepositorio.class);
        publicador = Mockito.mock(PublicadorEventos.class);
        when(repositorio.save(any(ReporteDocumento.class)))
            .thenAnswer(i -> i.getArgument(0));
        consultas=Mockito.mock(ec.alertabarrio.reportes.repositorio.ReporteConsultas.class);
        reintento = new ReintentoEventos(repositorio, publicador, consultas);
    }

    private ReporteDocumento conEventoPendiente() {
        ReporteDocumento reporte = Fixtures.reportePendiente();
        reporte.setEstado(EstadoReporte.CONFIRMADO);
        reporte.setConfirmadoPor("ia");
        EventoPendiente pendiente = new EventoPendiente(EVENTO_ID, "reporte_confirmado",
            "riesgo.reporte_confirmado",
            "{\"evento_id\":\"" + EVENTO_ID + "\",\"tipo\":\"reporte_confirmado\"}",
            Instant.parse("2026-12-08T14:35:02.418Z"));
        pendiente.setIntentos(1);
        reporte.setEventoPendiente(pendiente);
        return reporte;
    }

    @Test
    @DisplayName("al volver RabbitMQ se publica el pendiente y se limpia la bandeja")
    void publicaElPendiente() {
        ReporteDocumento reporte = conEventoPendiente();
        when(repositorio.findTop50ByEventoPendienteNotNullOrderByCreadoEnAsc())
            .thenReturn(List.of(reporte));
        when(publicador.publicar(anyString(), anyString(), anyString(), any(), anyString()))
            .thenReturn(true);

        int publicados = reintento.publicarPendientes();

        assertThat(publicados).isEqualTo(1);
        assertThat(reporte.getEventoPendiente()).isNull();
        assertThat(reporte.getEventoPublicadoEn()).isNotNull();
        verify(consultas).registrarResultadoEvento(eq(reporte.getId()),any(),eq(true),any());
        verify(repositorio,Mockito.never()).save(any());
    }

    @Test
    @DisplayName("el reintento usa el MISMO evento_id: el consumidor puede ser idempotente")
    void reintentaConElMismoEventoId() {
        ReporteDocumento reporte = conEventoPendiente();
        when(repositorio.findTop50ByEventoPendienteNotNullOrderByCreadoEnAsc())
            .thenReturn(List.of(reporte));
        when(publicador.publicar(anyString(), anyString(), anyString(), any(), anyString()))
            .thenReturn(true);

        reintento.publicarPendientes();

        verify(publicador).publicar(eq("riesgo.reporte_confirmado"), eq("reporte_confirmado"),
            eq(EVENTO_ID), any(Instant.class),
            eq("{\"evento_id\":\"" + EVENTO_ID + "\",\"tipo\":\"reporte_confirmado\"}"));
    }

    @Test
    @DisplayName("si sigue fallando, el evento se queda y se cuenta el intento")
    void siSigueFallandoNoSePierde() {
        ReporteDocumento reporte = conEventoPendiente();
        when(repositorio.findTop50ByEventoPendienteNotNullOrderByCreadoEnAsc())
            .thenReturn(List.of(reporte));
        when(publicador.publicar(anyString(), anyString(), anyString(), any(), anyString()))
            .thenReturn(false);

        int publicados = reintento.publicarPendientes();

        assertThat(publicados).isZero();
        assertThat(reporte.getEventoPendiente()).isNotNull();
        assertThat(reporte.getEventoPendiente().getIntentos()).isEqualTo(2);
        assertThat(reporte.getEventoPendiente().getUltimoError()).isNotBlank();
        assertThat(reporte.getEventoPublicadoEn()).isNull();
    }

    @Test
    @DisplayName("si MongoDB no responde, el reintento no tumba al servicio")
    void mongoCaidoNoRompe() {
        when(repositorio.findTop50ByEventoPendienteNotNullOrderByCreadoEnAsc())
            .thenThrow(new org.springframework.dao.DataAccessResourceFailureException("sin conexion"));

        assertThat(reintento.publicarPendientes()).isZero();
    }

    @Test
    @DisplayName("sin pendientes no se llama a RabbitMQ")
    void sinPendientesNoHaceNada() {
        when(repositorio.findTop50ByEventoPendienteNotNullOrderByCreadoEnAsc())
            .thenReturn(List.of());

        assertThat(reintento.publicarPendientes()).isZero();
        Mockito.verifyNoInteractions(publicador);
    }
}

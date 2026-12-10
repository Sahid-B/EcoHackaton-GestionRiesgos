package ec.alertabarrio.reportes.servicio;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import ec.alertabarrio.ia.v1.Clase;
import ec.alertabarrio.reportes.Fixtures;
import ec.alertabarrio.reportes.config.ReportesPropiedades;
import ec.alertabarrio.reportes.dominio.Ciudad;
import ec.alertabarrio.reportes.dominio.EstadoReporte;
import ec.alertabarrio.reportes.dominio.ReporteDocumento;
import ec.alertabarrio.reportes.dominio.TipoRiesgo;
import ec.alertabarrio.reportes.eventos.PublicadorEventos;
import ec.alertabarrio.reportes.grpc.ClasificadorIaCliente;
import ec.alertabarrio.reportes.grpc.ResultadoIa;
import ec.alertabarrio.reportes.repositorio.ReporteConsultas;
import ec.alertabarrio.reportes.repositorio.ReporteRepositorio;
import ec.alertabarrio.reportes.web.DatosReporteNuevo;
import java.nio.file.Path;
import java.time.Instant;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.ArgumentCaptor;
import org.mockito.Mockito;

/**
 * Orquestacion del alta de un reporte, con dobles de MongoDB, gRPC y RabbitMQ.
 * Comprueba quien se guarda, cuando se publica y, sobre todo, cuando NO.
 */
class ReportesServicioTest {

    @TempDir
    Path carpetaFotos;

    private ReporteRepositorio repositorio;
    private ReporteConsultas consultas;
    private ClasificadorIaCliente ia;
    private PublicadorEventos publicador;
    private ReportesServicio servicio;
    private final ObjectMapper json = new ObjectMapper();

    @BeforeEach
    void preparar() {
        ReportesPropiedades propiedades = new ReportesPropiedades();
        propiedades.setRutaFotos(carpetaFotos.toString());
        propiedades.setTamanoMaximoFotoMb(8);
        propiedades.getIa().setConfianzaMinima(0.55);

        AlmacenFotos almacen = new AlmacenFotos(propiedades);
        almacen.prepararCarpeta();

        repositorio = Mockito.mock(ReporteRepositorio.class);
        consultas = Mockito.mock(ReporteConsultas.class);
        ia = Mockito.mock(ClasificadorIaCliente.class);
        publicador = Mockito.mock(PublicadorEventos.class);
        when(repositorio.save(any(ReporteDocumento.class)))
            .thenAnswer(invocacion -> invocacion.getArgument(0));

        servicio = new ReportesServicio(repositorio, consultas, almacen, ia, publicador,
            propiedades, json);
    }

    @Test
    void ayudaYViaBloqueadaNoSeConfirmanConSoloUnaFoto() {
        when(ia.clasificar(any(), any(), any())).thenReturn(ResultadoIa.ok(Fixtures.respuestaConfirmable()));
        for (String categoria : java.util.List.of("ayuda", "via_bloqueada")) {
            var d = datos();
            var r = servicio.crear(new DatosReporteNuevo(d.ciudad(), d.tipoRiesgo(), d.lat(), d.lon(),
                d.descripcion(), d.usuarioId(), d.foto(), d.nombreOriginalFoto(), categoria));
            assertThat(r.getEstado()).isEqualTo(EstadoReporte.PENDIENTE);
            assertThat(r.getCategoria()).isEqualTo(categoria);
            assertThat(r.getEventoPendiente()).isNull();
        }
        verify(publicador, never()).publicar(anyString(), anyString(), anyString(), any(), anyString());
    }

    private DatosReporteNuevo datos() {
        return new DatosReporteNuevo(Ciudad.SANTO_DOMINGO, TipoRiesgo.SOCAVON,
            -0.253040, -79.175290, "Se abrio un hueco.", Fixtures.USUARIO_ID,
            Fixtures.jpeg(), "camara.jpg");
    }

    @Test
    @DisplayName("confirmacion valida: estado confirmado, evento publicado y bandeja vacia")
    void confirmacionValidaPublicaElEvento() {
        when(ia.clasificar(any(), any(), any())).thenReturn(ResultadoIa.ok(Fixtures.respuestaConfirmable()));
        when(publicador.publicar(anyString(), anyString(), anyString(), any(), anyString()))
            .thenReturn(true);

        ReporteDocumento reporte = servicio.crear(datos());

        assertThat(reporte.getEstado()).isEqualTo(EstadoReporte.CONFIRMADO);
        assertThat(reporte.getClasificacion()).isNotNull();
        assertThat(reporte.getConfirmadoPor()).isEqualTo("ia");
        assertThat(reporte.getEventoPendiente()).isNull();
        assertThat(reporte.getEventoPublicadoEn()).isNotNull();

        ArgumentCaptor<String> sobre = ArgumentCaptor.forClass(String.class);
        verify(publicador).publicar(eq("riesgo.reporte_confirmado"), eq("reporte_confirmado"),
            anyString(), any(Instant.class), sobre.capture());

        JsonNode nodo = leer(sobre.getValue());
        assertThat(nodo.get("tipo").asText()).isEqualTo("reporte_confirmado");
        assertThat(nodo.get("origen").asText()).isEqualTo("reportes-spring");
        assertThat(nodo.get("datos").get("confirmado_por").asText()).isEqualTo("ia");
        assertThat(nodo.get("datos").get("clasificacion").get("clase").asText()).isEqualTo("hundimiento");
    }

    @Test
    @DisplayName("IA caida: 201 con estado pendiente, clasificacion null y sin evento")
    void iaCaidaNoPublicaNada() {
        when(ia.clasificar(any(), any(), any())).thenReturn(ResultadoIa.fallo("ia_unavailable"));

        ReporteDocumento reporte = servicio.crear(datos());

        assertThat(reporte.getEstado()).isEqualTo(EstadoReporte.PENDIENTE);
        assertThat(reporte.getClasificacion()).isNull();
        assertThat(reporte.getMotivoNoConfirmado()).isEqualTo("ia_unavailable");
        assertThat(reporte.getEventoPendiente()).isNull();
        verify(publicador, never()).publicar(anyString(), anyString(), anyString(), any(), anyString());
    }

    @Test
    @DisplayName("clase otro: pendiente y sin evento")
    void claseOtroNoPublicaNada() {
        when(ia.clasificar(any(), any(), any())).thenReturn(
            ResultadoIa.ok(Fixtures.respuesta(Clase.CLASE_OTRO, 0.99f, true, 2)));

        ReporteDocumento reporte = servicio.crear(datos());

        assertThat(reporte.getEstado()).isEqualTo(EstadoReporte.PENDIENTE);
        assertThat(reporte.getMotivoNoConfirmado()).isEqualTo("clase_otro");
        verify(publicador, never()).publicar(anyString(), anyString(), anyString(), any(), anyString());
    }

    @Test
    @DisplayName("confianza baja: pendiente y sin evento")
    void confianzaBajaNoPublicaNada() {
        when(ia.clasificar(any(), any(), any())).thenReturn(
            ResultadoIa.ok(Fixtures.respuesta(Clase.CLASE_GRIETA, 0.30f, false, 1)));

        ReporteDocumento reporte = servicio.crear(datos());

        assertThat(reporte.getEstado()).isEqualTo(EstadoReporte.PENDIENTE);
        assertThat(reporte.getMotivoNoConfirmado()).isEqualTo("umbral_no_superado");
        verify(publicador, never()).publicar(anyString(), anyString(), anyString(), any(), anyString());
    }

    @Test
    @DisplayName("detecciones vacias: pendiente y sin evento")
    void sinDeteccionesNoPublicaNada() {
        when(ia.clasificar(any(), any(), any())).thenReturn(
            ResultadoIa.ok(Fixtures.respuesta(Clase.CLASE_AGUA_ESTANCADA, 0.92f, true, 0)));

        ReporteDocumento reporte = servicio.crear(datos());

        assertThat(reporte.getEstado()).isEqualTo(EstadoReporte.PENDIENTE);
        assertThat(reporte.getMotivoNoConfirmado()).isEqualTo("sin_detecciones");
        verify(publicador, never()).publicar(anyString(), anyString(), anyString(), any(), anyString());
    }

    @Test
    @DisplayName("RabbitMQ falla tras guardar: el reporte queda confirmado y el evento pendiente")
    void falloDeRabbitDejaElEventoPendiente() {
        when(ia.clasificar(any(), any(), any())).thenReturn(ResultadoIa.ok(Fixtures.respuestaConfirmable()));
        when(publicador.publicar(anyString(), anyString(), anyString(), any(), anyString()))
            .thenReturn(false);

        ReporteDocumento reporte = servicio.crear(datos());

        assertThat(reporte.getEstado()).isEqualTo(EstadoReporte.CONFIRMADO);
        assertThat(reporte.getEventoPendiente()).isNotNull();
        assertThat(reporte.getEventoPendiente().getEventoId()).isNotBlank();
        assertThat(reporte.getEventoPendiente().getRoutingKey()).isEqualTo("riesgo.reporte_confirmado");
        assertThat(reporte.getEventoPendiente().getIntentos()).isEqualTo(1);
        assertThat(reporte.getEventoPublicadoEn()).isNull();
        // El sobre guardado es el que se reintentara, con su evento_id estable.
        JsonNode guardado = leer(reporte.getEventoPendiente().getSobreJson());
        assertThat(guardado.get("evento_id").asText())
            .isEqualTo(reporte.getEventoPendiente().getEventoId());
    }

    @Test
    @DisplayName("la foto se guarda con nombre del servidor y el reporte nace pendiente")
    void fotoYEstadoInicial() {
        when(ia.clasificar(any(), any(), any())).thenReturn(ResultadoIa.fallo("ia_unavailable"));

        ReporteDocumento reporte = servicio.crear(datos());

        assertThat(reporte.getFoto().getNombreArchivo()).isEqualTo(reporte.getId() + ".jpg");
        assertThat(carpetaFotos.resolve(reporte.getId() + ".jpg")).exists();
        assertThat(reporte.getUsuarioId()).isEqualTo(Fixtures.USUARIO_ID);

        // Se guarda ANTES de hablar con la IA: dos save (pendiente y motivo).
        verify(repositorio, Mockito.atLeast(2)).save(any(ReporteDocumento.class));
    }

    private JsonNode leer(String texto) {
        try {
            return json.readTree(texto);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }
}

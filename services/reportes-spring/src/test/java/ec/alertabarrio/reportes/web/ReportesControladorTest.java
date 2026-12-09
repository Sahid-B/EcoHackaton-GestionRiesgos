package ec.alertabarrio.reportes.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import ec.alertabarrio.reportes.Fixtures;
import ec.alertabarrio.reportes.config.ReportesPropiedades;
import ec.alertabarrio.reportes.dominio.ClaseFoto;
import ec.alertabarrio.reportes.dominio.ClasificacionGuardada;
import ec.alertabarrio.reportes.dominio.EstadoReporte;
import ec.alertabarrio.reportes.dominio.ReporteDocumento;
import ec.alertabarrio.reportes.repositorio.ReporteConsultas;
import ec.alertabarrio.reportes.servicio.ReportesServicio;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

/**
 * Capa web: codigos HTTP, cuerpo problem+json, filtros, paginacion y la regla
 * de que la identidad solo sale de la cabecera del Gateway.
 */
@WebMvcTest(controllers = {ReportesControlador.class, SaludControlador.class})
@Import({ManejadorErrores.class, ReportesControladorTest.Configuracion.class})
class ReportesControladorTest {

    @TestConfiguration
    static class Configuracion {
        @Bean
        ReportesPropiedades propiedades() {
            return new ReportesPropiedades();
        }
    }

    @Autowired
    MockMvc mvc;

    @MockitoBean
    ReportesServicio servicio;

    private MockMultipartFile foto() {
        return new MockMultipartFile("foto", "camara.jpg", "image/jpeg", Fixtures.jpeg());
    }

    private ReporteDocumento reporteConfirmado() {
        ReporteDocumento r = Fixtures.reportePendiente();
        r.setEstado(EstadoReporte.CONFIRMADO);
        r.setClasificacion(new ClasificacionGuardada(
            ClaseFoto.HUNDIMIENTO, 0.87, "yolo-alertabarrio-v1", Fixtures.CLASIFICADO_EN));
        return r;
    }

    @Test
    @DisplayName("201 con el cuerpo del esquema Reporte y la cabecera Location")
    void creaReporte() throws Exception {
        when(servicio.crear(any())).thenReturn(reporteConfirmado());

        mvc.perform(multipart("/reportes")
                .file(foto())
                .param("tipo_riesgo", "socavon")
                .param("ciudad", "santo-domingo")
                .param("lat", "-0.253040")
                .param("lon", "-79.175290")
                .param("descripcion", "Se abrio un hueco junto a la alcantarilla.")
                .header("X-Usuario-Id", Fixtures.USUARIO_ID))
            .andExpect(status().isCreated())
            .andExpect(header().string("Location", "/api/reportes/" + Fixtures.REPORTE_ID))
            .andExpect(content().contentTypeCompatibleWith("application/json"))
            .andExpect(jsonPath("$.reporte_id").value(Fixtures.REPORTE_ID))
            .andExpect(jsonPath("$.estado").value("confirmado"))
            .andExpect(jsonPath("$.ciudad").value("santo-domingo"))
            .andExpect(jsonPath("$.tipo_riesgo").value("socavon"))
            .andExpect(jsonPath("$.lat").value(-0.253040))
            .andExpect(jsonPath("$.foto_url").value("/api/reportes/" + Fixtures.REPORTE_ID + "/foto"))
            .andExpect(jsonPath("$.clasificacion.clase").value("hundimiento"))
            .andExpect(jsonPath("$.clasificacion.confianza").value(0.87))
            .andExpect(jsonPath("$.creado_en").value("2026-12-08T14:35:01.902Z"));
    }

    @Test
    @DisplayName("un reporte pendiente responde 201 con clasificacion null explicito")
    void reportePendienteDevuelveNull() throws Exception {
        when(servicio.crear(any())).thenReturn(Fixtures.reportePendiente());

        mvc.perform(multipart("/reportes")
                .file(foto())
                .param("tipo_riesgo", "socavon")
                .param("ciudad", "santo-domingo")
                .param("lat", "-0.253040")
                .param("lon", "-79.175290"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.estado").value("pendiente"))
            .andExpect(jsonPath("$.clasificacion").isEmpty())
            .andExpect(content().string(org.hamcrest.Matchers.containsString("\"clasificacion\":null")));
    }

    @Test
    @DisplayName("la identidad sale de X-Usuario-Id, nunca del cuerpo")
    void identidadSoloDeLaCabecera() throws Exception {
        when(servicio.crear(any())).thenReturn(Fixtures.reportePendiente());
        String suplantado = "00000000-0000-4000-8000-000000000000";

        mvc.perform(multipart("/reportes")
                .file(foto())
                .param("tipo_riesgo", "socavon")
                .param("ciudad", "santo-domingo")
                .param("lat", "-0.253040")
                .param("lon", "-79.175290")
                // El cliente intenta colar su propia identidad y su propio rol.
                .param("usuario_id", suplantado)
                .param("rol", "autoridad")
                .header("X-Usuario-Id", Fixtures.USUARIO_ID))
            .andExpect(status().isCreated());

        ArgumentCaptor<DatosReporteNuevo> datos = ArgumentCaptor.forClass(DatosReporteNuevo.class);
        verify(servicio).crear(datos.capture());
        assertThat(datos.getValue().usuarioId()).isEqualTo(Fixtures.USUARIO_ID);
        assertThat(datos.getValue().usuarioId()).isNotEqualTo(suplantado);
    }

    @Test
    @DisplayName("sin cabecera del Gateway el reporte es anonimo, aunque el cuerpo traiga usuario_id")
    void sinCabeceraEsAnonimo() throws Exception {
        when(servicio.crear(any())).thenReturn(Fixtures.reportePendiente());

        mvc.perform(multipart("/reportes")
                .file(foto())
                .param("tipo_riesgo", "socavon")
                .param("ciudad", "santo-domingo")
                .param("lat", "-0.253040")
                .param("lon", "-79.175290")
                .param("usuario_id", "00000000-0000-4000-8000-000000000000"))
            .andExpect(status().isCreated());

        ArgumentCaptor<DatosReporteNuevo> datos = ArgumentCaptor.forClass(DatosReporteNuevo.class);
        verify(servicio).crear(datos.capture());
        assertThat(datos.getValue().usuarioId()).isNull();
    }

    @Test
    @DisplayName("falta la foto -> 400 problem+json solicitud_invalida")
    void sinFoto() throws Exception {
        mvc.perform(multipart("/reportes")
                .param("tipo_riesgo", "socavon")
                .param("ciudad", "santo-domingo")
                .param("lat", "-0.253040")
                .param("lon", "-79.175290"))
            .andExpect(status().isBadRequest())
            .andExpect(content().contentTypeCompatibleWith("application/problem+json"))
            .andExpect(jsonPath("$.type").value("https://alertabarrio.ec/errores/solicitud_invalida"))
            .andExpect(jsonPath("$.title").value("Solicitud invalida"))
            .andExpect(jsonPath("$.status").value(400))
            .andExpect(jsonPath("$.detail").isString())
            .andExpect(jsonPath("$.instance").value("/api/reportes"))
            .andExpect(jsonPath("$.codigo").value("solicitud_invalida"))
            .andExpect(jsonPath("$.ocurrido_en").isString())
            .andExpect(jsonPath("$.errores[0].campo").value("foto"))
            // Nunca los nombres del contrato antiguo.
            .andExpect(jsonPath("$.mensaje").doesNotExist())
            .andExpect(jsonPath("$.detalle").doesNotExist());

        verify(servicio, never()).crear(any());
    }

    @Test
    @DisplayName("coordenada fuera de Ecuador -> 422 fuera_de_cobertura y no se guarda nada")
    void fueraDeCobertura() throws Exception {
        mvc.perform(multipart("/reportes")
                .file(foto())
                .param("tipo_riesgo", "inundacion")
                .param("ciudad", "guayaquil")
                .param("lat", "40.416775")
                .param("lon", "-3.703790"))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.codigo").value("fuera_de_cobertura"))
            .andExpect(jsonPath("$.status").value(422));

        verify(servicio, never()).crear(any());
    }

    @Test
    @DisplayName("ciudad desconocida -> 422 valor_no_aceptable")
    void ciudadDesconocida() throws Exception {
        mvc.perform(multipart("/reportes")
                .file(foto())
                .param("tipo_riesgo", "inundacion")
                .param("ciudad", "quito")
                .param("lat", "-2.170998")
                .param("lon", "-79.922359"))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.codigo").value("valor_no_aceptable"))
            .andExpect(jsonPath("$.errores[0].campo").value("ciudad"));
    }

    @Test
    @DisplayName("tipo_riesgo desconocido -> 422 valor_no_aceptable")
    void tipoRiesgoDesconocido() throws Exception {
        mvc.perform(multipart("/reportes")
                .file(foto())
                .param("tipo_riesgo", "tsunami")
                .param("ciudad", "guayaquil")
                .param("lat", "-2.170998")
                .param("lon", "-79.922359"))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.codigo").value("valor_no_aceptable"))
            .andExpect(jsonPath("$.errores[0].campo").value("tipo_riesgo"));
    }

    @Test
    @DisplayName("descripcion de mas de 500 caracteres -> 422")
    void descripcionDemasiadoLarga() throws Exception {
        mvc.perform(multipart("/reportes")
                .file(foto())
                .param("tipo_riesgo", "inundacion")
                .param("ciudad", "guayaquil")
                .param("lat", "-2.170998")
                .param("lon", "-79.922359")
                .param("descripcion", "x".repeat(501)))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.errores[0].campo").value("descripcion"));
    }

    @Test
    @DisplayName("GET /reportes pasa los filtros al servicio y devuelve la pagina del contrato")
    void listaConFiltros() throws Exception {
        when(servicio.listar(any())).thenReturn(new ReporteConsultas.Pagina(
            List.of(reporteConfirmado()), 2, 5, 37));

        mvc.perform(get("/reportes")
                .param("ciudad", "santo-domingo")
                .param("tipo_riesgo", "socavon")
                .param("estado", "confirmado")
                .param("desde", "2026-12-08T00:00:00.000Z")
                .param("pagina", "2")
                .param("por_pagina", "5"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.items", org.hamcrest.Matchers.hasSize(1)))
            .andExpect(jsonPath("$.items[0].reporte_id").value(Fixtures.REPORTE_ID))
            .andExpect(jsonPath("$.pagina").value(2))
            .andExpect(jsonPath("$.por_pagina").value(5))
            .andExpect(jsonPath("$.total").value(37));
    }

    @Test
    @DisplayName("por_pagina fuera de 1..100 y pagina < 1 -> 422")
    void paginacionInvalida() throws Exception {
        mvc.perform(get("/reportes").param("por_pagina", "0"))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.errores[0].campo").value("por_pagina"));

        mvc.perform(get("/reportes").param("por_pagina", "101"))
            .andExpect(status().isUnprocessableEntity());

        mvc.perform(get("/reportes").param("pagina", "0"))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.errores[0].campo").value("pagina"));
    }

    @Test
    @DisplayName("desde con formato invalido -> 422; estado desconocido -> 422")
    void filtrosInvalidos() throws Exception {
        mvc.perform(get("/reportes").param("desde", "ayer"))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.errores[0].campo").value("desde"));

        mvc.perform(get("/reportes").param("estado", "revisado"))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.errores[0].campo").value("estado"));
    }

    @Test
    @DisplayName("GET /reportes/{id}/foto devuelve la imagen con su tipo")
    void descargaFoto() throws Exception {
        when(servicio.descargarFoto(Fixtures.REPORTE_ID))
            .thenReturn(new ReportesServicio.FotoDescargada(Fixtures.jpeg(), "image/jpeg"));

        mvc.perform(get("/reportes/" + Fixtures.REPORTE_ID + "/foto"))
            .andExpect(status().isOk())
            .andExpect(content().contentType("image/jpeg"))
            .andExpect(content().bytes(Fixtures.jpeg()));
    }

    @Test
    @DisplayName("foto de un reporte inexistente -> 404 problem+json")
    void fotoNoEncontrada() throws Exception {
        when(servicio.descargarFoto(any()))
            .thenThrow(new ErrorApi(CodigoError.NO_ENCONTRADO,
                "No existe un reporte con ese identificador."));

        mvc.perform(get("/reportes/9d2f1c3b-4a5e-4f60-9b71-c2d3e4f5a6b7/foto"))
            .andExpect(status().isNotFound())
            .andExpect(content().contentTypeCompatibleWith("application/problem+json"))
            .andExpect(jsonPath("$.codigo").value("no_encontrado"))
            .andExpect(jsonPath("$.title").value("No encontrado"))
            .andExpect(jsonPath("$.status").value(404));
    }

    @Test
    @DisplayName("un reporte_id que no es UUID -> 404, sin consultar MongoDB")
    void idMalFormado() throws Exception {
        mvc.perform(get("/reportes/no-es-un-uuid/foto"))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.codigo").value("no_encontrado"));

        verify(servicio, never()).descargarFoto(any());
    }

    @Test
    @DisplayName("GET /salud responde lo que espera el healthcheck de Compose")
    void salud() throws Exception {
        mvc.perform(get("/salud"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.estado").value("ok"))
            .andExpect(jsonPath("$.servicio").value("reportes-spring"))
            .andExpect(jsonPath("$.version").isString());
    }

    @Test
    @DisplayName("una ruta inexistente -> 404 problem+json, no 500")
    void rutaInexistente() throws Exception {
        mvc.perform(get("/reportes//foto"))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.codigo").value("no_encontrado"));
    }

    @Test
    void jsonEnLugarDeMultipartEs415() throws Exception {
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/reportes")
                .contentType("application/json").content("{}"))
            .andExpect(status().isUnsupportedMediaType())
            .andExpect(content().contentTypeCompatibleWith("application/problem+json"))
            .andExpect(jsonPath("$.codigo").value("formato_no_admitido"));
    }
}

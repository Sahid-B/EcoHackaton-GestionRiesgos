package ec.alertabarrio.reportes.eventos;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import ec.alertabarrio.reportes.Fixtures;
import ec.alertabarrio.reportes.dominio.ClaseFoto;
import ec.alertabarrio.reportes.dominio.ClasificacionGuardada;
import ec.alertabarrio.reportes.dominio.EstadoReporte;
import ec.alertabarrio.reportes.dominio.ReporteDocumento;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * El sobre publicado tiene que coincidir campo por campo con
 * docs/eventos.md §2 y §4 y con docs/ejemplos/eventos/reporte_confirmado.json.
 */
class SobreEventoTest {

    private final ObjectMapper json = new ObjectMapper();

    private JsonNode sobreConfirmadoPorIa() {
        ReporteDocumento reporte = Fixtures.reportePendiente();
        reporte.setEstado(EstadoReporte.CONFIRMADO);
        reporte.setClasificacion(new ClasificacionGuardada(
            ClaseFoto.HUNDIMIENTO, 0.87, "yolo-alertabarrio-v1", Fixtures.CLASIFICADO_EN));

        return SobreEvento.reporteConfirmado(json, reporte,
            "1b4e28ba-2fa1-4d3b-a2e1-3f5a6b7c8d90", "ia", Fixtures.CLASIFICADO_EN, "/api");
    }

    @Test
    @DisplayName("el sobre comun lleva los seis campos obligatorios")
    void sobreComun() {
        JsonNode sobre = sobreConfirmadoPorIa();

        assertThat(sobre.get("evento_id").asText()).isEqualTo("1b4e28ba-2fa1-4d3b-a2e1-3f5a6b7c8d90");
        assertThat(sobre.get("tipo").asText()).isEqualTo("reporte_confirmado");
        assertThat(sobre.get("version").asInt()).isEqualTo(1);
        assertThat(sobre.get("ocurrido_en").asText()).isEqualTo("2026-12-08T14:35:02.418Z");
        assertThat(sobre.get("origen").asText()).isEqualTo("reportes-spring");
        assertThat(sobre.get("datos").isObject()).isTrue();
    }

    @Test
    @DisplayName("`datos` lleva exactamente los campos del contrato")
    void camposDeDatos() {
        JsonNode datos = sobreConfirmadoPorIa().get("datos");

        assertThat(datos.fieldNames()).toIterable().containsExactly(
            "reporte_id", "usuario_id", "ciudad", "tipo_riesgo", "lat", "lon",
            "clasificacion", "confirmado_por", "descripcion", "foto_url", "creado_en");

        assertThat(datos.get("reporte_id").asText()).isEqualTo(Fixtures.REPORTE_ID);
        assertThat(datos.get("usuario_id").asText()).isEqualTo(Fixtures.USUARIO_ID);
        assertThat(datos.get("ciudad").asText()).isEqualTo("santo-domingo");
        assertThat(datos.get("tipo_riesgo").asText()).isEqualTo("socavon");
        assertThat(datos.get("confirmado_por").asText()).isEqualTo("ia");
        assertThat(datos.get("creado_en").asText()).isEqualTo("2026-12-08T14:35:01.902Z");
        assertThat(datos.get("foto_url").asText())
            .isEqualTo("/api/reportes/" + Fixtures.REPORTE_ID + "/foto");
    }

    @Test
    @DisplayName("coordenadas en grados decimales con 6 decimales, lat y lon explicitos")
    void unidadesDeCoordenadas() {
        JsonNode datos = sobreConfirmadoPorIa().get("datos");

        assertThat(datos.get("lat").asText()).isEqualTo("-0.253040");
        assertThat(datos.get("lon").asText()).isEqualTo("-79.175290");
        assertThat(datos.get("lat").isNumber()).isTrue();
        assertThat(datos.get("lon").isNumber()).isTrue();
    }

    @Test
    @DisplayName("la confianza viaja como fraccion 0.0-1.0 y la clase nunca es `otro`")
    void clasificacionDelEvento() {
        JsonNode clasificacion = sobreConfirmadoPorIa().get("datos").get("clasificacion");

        assertThat(clasificacion.fieldNames()).toIterable()
            .containsExactly("clase", "confianza", "modelo", "clasificado_en");
        assertThat(clasificacion.get("clase").asText()).isEqualTo("hundimiento");
        assertThat(clasificacion.get("clase").asText()).isNotEqualTo("otro");
        assertThat(clasificacion.get("confianza").asDouble()).isEqualTo(0.87);
        assertThat(clasificacion.get("confianza").asDouble()).isBetween(0.0, 1.0);
        assertThat(clasificacion.get("modelo").asText()).isEqualTo("yolo-alertabarrio-v1");
        assertThat(clasificacion.get("clasificado_en").asText()).isEqualTo("2026-12-08T14:35:02.418Z");
    }

    @Test
    @DisplayName("un reporte anonimo y sin descripcion manda null explicito, no cadena vacia")
    void nulosExplicitos() {
        ReporteDocumento reporte = Fixtures.reportePendiente();
        reporte.setUsuarioId(null);
        reporte.setDescripcion(null);
        reporte.setClasificacion(new ClasificacionGuardada(
            ClaseFoto.GRIETA, 0.61, "yolo-alertabarrio-v1", Fixtures.CLASIFICADO_EN));

        JsonNode datos = SobreEvento.reporteConfirmado(json, reporte,
            "0f8fad5b-d9cb-469f-a165-70867728950e", "ia", Fixtures.CLASIFICADO_EN, "/api").get("datos");

        assertThat(datos.get("usuario_id").isNull()).isTrue();
        assertThat(datos.get("descripcion").isNull()).isTrue();
    }

    @Test
    @DisplayName("el ejemplo del repositorio y el sobre generado tienen las mismas claves")
    void coincideConElEjemploDelRepositorio() throws Exception {
        JsonNode ejemplo = json.readTree(
            java.nio.file.Files.readString(java.nio.file.Path.of(
                "..", "..", "docs", "ejemplos", "eventos", "reporte_confirmado.json")));

        JsonNode generado = sobreConfirmadoPorIa();

        assertThat(claves(generado)).isEqualTo(claves(ejemplo));
        assertThat(claves(generado.get("datos"))).isEqualTo(claves(ejemplo.get("datos")));
        assertThat(claves(generado.get("datos").get("clasificacion")))
            .isEqualTo(claves(ejemplo.get("datos").get("clasificacion")));
        // Y los valores del caso que el ejemplo documenta.
        assertThat(generado.get("datos").get("ciudad")).isEqualTo(ejemplo.get("datos").get("ciudad"));
        assertThat(generado.get("datos").get("confirmado_por"))
            .isEqualTo(ejemplo.get("datos").get("confirmado_por"));
    }

    private static List<String> claves(JsonNode nodo) {
        List<String> nombres = new java.util.ArrayList<>();
        nodo.fieldNames().forEachRemaining(nombres::add);
        java.util.Collections.sort(nombres);
        return nombres;
    }
}

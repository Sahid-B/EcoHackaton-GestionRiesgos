package ec.alertabarrio.reportes.servicio;

import static org.assertj.core.api.Assertions.assertThat;

import ec.alertabarrio.ia.v1.Clase;
import ec.alertabarrio.ia.v1.ClasificarRespuesta;
import ec.alertabarrio.reportes.Fixtures;
import ec.alertabarrio.reportes.dominio.ClaseFoto;
import ec.alertabarrio.reportes.grpc.ResultadoIa;
import java.time.Instant;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Tabla exhaustiva de docs/api.md §3.1: solo una fila confirma.
 * Prueba con dobles (no necesita MongoDB, RabbitMQ ni gRPC).
 */
class DecisionConfirmacionTest {

    private static final double UMBRAL = 0.55;
    private static final Instant RECIBIDO = Instant.parse("2026-12-08T14:35:03.000Z");

    private DecisionConfirmacion.Decision evaluar(ClasificarRespuesta respuesta) {
        return DecisionConfirmacion.evaluar(ResultadoIa.ok(respuesta), UMBRAL, RECIBIDO);
    }

    @Test
    @DisplayName("OK + clase concreta + supera_umbral + 1 deteccion -> confirma")
    void confirmaConLasCuatroCondiciones() {
        DecisionConfirmacion.Decision d = evaluar(Fixtures.respuestaConfirmable());

        assertThat(d.confirmar()).isTrue();
        assertThat(d.motivo()).isNull();
        assertThat(d.clasificacion()).isNotNull();
        assertThat(d.clasificacion().getClase()).isEqualTo(ClaseFoto.HUNDIMIENTO);
        assertThat(d.clasificacion().getConfianza()).isEqualTo(0.87f);
        assertThat(d.clasificacion().getModelo()).isEqualTo("yolo-alertabarrio-v1");
        assertThat(d.clasificacion().getClasificadoEn()).isEqualTo(Fixtures.CLASIFICADO_EN);
    }

    @Test
    @DisplayName("clase otro con confianza altisima -> NO confirma")
    void claseOtroNoConfirma() {
        DecisionConfirmacion.Decision d = evaluar(
            Fixtures.respuesta(Clase.CLASE_OTRO, 0.99f, true, 3));

        assertThat(d.confirmar()).isFalse();
        assertThat(d.motivo()).isEqualTo("clase_otro");
        assertThat(d.clasificacion()).isNull();
    }

    @Test
    @DisplayName("clase no especificada -> NO confirma")
    void claseNoEspecificadaNoConfirma() {
        DecisionConfirmacion.Decision d = evaluar(
            Fixtures.respuesta(Clase.CLASE_NO_ESPECIFICADA, 0.95f, true, 2));

        assertThat(d.confirmar()).isFalse();
        assertThat(d.motivo()).isEqualTo("clase_no_especificada");
    }

    @Test
    @DisplayName("clase desconocida para este .proto (UNRECOGNIZED) -> NO confirma")
    void claseDesconocidaNoConfirma() {
        // Un servidor con un .proto mas nuevo puede enviar un numero de clase
        // que este contrato no conoce: llega como UNRECOGNIZED.
        ClasificarRespuesta respuesta = ClasificarRespuesta.newBuilder(Fixtures.respuestaConfirmable())
            .setClaseValue(99)
            .build();

        DecisionConfirmacion.Decision d = evaluar(respuesta);

        assertThat(d.confirmar()).isFalse();
        assertThat(d.motivo()).isEqualTo("clase_no_especificada");
    }

    @Test
    @DisplayName("detecciones vacias -> NO confirma, aunque supera_umbral sea true")
    void sinDeteccionesNoConfirma() {
        DecisionConfirmacion.Decision d = evaluar(
            Fixtures.respuesta(Clase.CLASE_AGUA_ESTANCADA, 0.91f, true, 0));

        assertThat(d.confirmar()).isFalse();
        assertThat(d.motivo()).isEqualTo("sin_detecciones");
    }

    @Test
    @DisplayName("supera_umbral false -> NO confirma")
    void umbralNoSuperadoNoConfirma() {
        DecisionConfirmacion.Decision d = evaluar(
            Fixtures.respuesta(Clase.CLASE_GRIETA, 0.80f, false, 2));

        assertThat(d.confirmar()).isFalse();
        assertThat(d.motivo()).isEqualTo("umbral_no_superado");
    }

    @Test
    @DisplayName("confianza por debajo del umbral aunque supera_umbral sea true -> NO confirma")
    void noSeFiaDeSuperaUmbral() {
        // El servidor miente o se equivoca: dice que supera el umbral con 0.20.
        DecisionConfirmacion.Decision d = evaluar(
            Fixtures.respuesta(Clase.CLASE_GRIETA, 0.20f, true, 1));

        assertThat(d.confirmar()).isFalse();
        assertThat(d.motivo()).isEqualTo("confianza_insuficiente");
    }

    @Test
    @DisplayName("confianza en porcentaje (87 en vez de 0.87) -> NO confirma")
    void confianzaFueraDeRangoNoConfirma() {
        DecisionConfirmacion.Decision d = evaluar(
            Fixtures.respuesta(Clase.CLASE_HUNDIMIENTO, 87f, true, 1));

        assertThat(d.confirmar()).isFalse();
        assertThat(d.motivo()).isEqualTo("confianza_fuera_de_rango");
    }

    @Test
    @DisplayName("sin `modelo` -> NO confirma: es obligatorio en el evento")
    void sinModeloNoConfirma() {
        ClasificarRespuesta respuesta = ClasificarRespuesta.newBuilder(Fixtures.respuestaConfirmable())
            .clearModelo()
            .build();

        DecisionConfirmacion.Decision d = evaluar(respuesta);

        assertThat(d.confirmar()).isFalse();
        assertThat(d.motivo()).isEqualTo("modelo_no_informado");
    }

    @Test
    @DisplayName("llamada gRPC fallida -> NO confirma y conserva el motivo")
    void falloGrpcNoConfirma() {
        DecisionConfirmacion.Decision d = DecisionConfirmacion.evaluar(
            ResultadoIa.fallo("ia_deadline_exceeded"), UMBRAL, RECIBIDO);

        assertThat(d.confirmar()).isFalse();
        assertThat(d.motivo()).isEqualTo("ia_deadline_exceeded");
    }

    @Test
    @DisplayName("confianza justo en el umbral -> confirma")
    void confianzaExactamenteEnElUmbralConfirma() {
        DecisionConfirmacion.Decision d = evaluar(
            Fixtures.respuesta(Clase.CLASE_GRIETA, 0.55f, true, 1));

        assertThat(d.confirmar()).isTrue();
    }

    @Test
    @DisplayName("sin `clasificado_en` se usa la hora de recepcion, no el epoch")
    void sinClasificadoEnUsaRecepcion() {
        ClasificarRespuesta respuesta = ClasificarRespuesta.newBuilder(Fixtures.respuestaConfirmable())
            .clearClasificadoEn()
            .build();

        DecisionConfirmacion.Decision d = evaluar(respuesta);

        assertThat(d.confirmar()).isTrue();
        assertThat(d.clasificacion().getClasificadoEn()).isEqualTo(RECIBIDO);
    }
}

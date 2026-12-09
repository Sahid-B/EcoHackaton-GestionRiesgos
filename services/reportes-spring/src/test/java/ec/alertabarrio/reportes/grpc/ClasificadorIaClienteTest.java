package ec.alertabarrio.reportes.grpc;

import static org.assertj.core.api.Assertions.assertThat;

import ec.alertabarrio.reportes.Fixtures;
import ec.alertabarrio.reportes.config.ReportesPropiedades;
import ec.alertabarrio.reportes.servicio.TipoImagen;
import io.grpc.ManagedChannel;
import io.grpc.ManagedChannelBuilder;
import io.grpc.Status;
import java.io.IOException;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Cliente gRPC contra un servidor de prueba (doble). Cubre la llamada buena,
 * el timeout, la IA caida y un error del servidor.
 */
class ClasificadorIaClienteTest {

    private ReportesPropiedades propiedades(String destino, long timeoutMs) {
        ReportesPropiedades p = new ReportesPropiedades();
        p.getIa().setDestino(destino);
        p.getIa().setTimeoutMs(timeoutMs);
        p.getIa().setConfianzaMinima(0.55);
        return p;
    }

    private ManagedChannel canal(String destino) {
        return ManagedChannelBuilder.forTarget(destino).usePlaintext().disableRetry().build();
    }

    /**
     * Fuerza la conexion antes de medir. Sin esto, un deadline corto puede
     * agotarse mientras se abre el socket y la peticion no llega al servidor:
     * la prueba quedaria a merced de la maquina.
     */
    private void esperarConexion(ManagedChannel canal) {
        canal.getState(true);
        long limite = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
        while (canal.getState(false) != io.grpc.ConnectivityState.READY) {
            if (System.nanoTime() > limite) {
                throw new IllegalStateException("el canal no llego a READY");
            }
            try {
                Thread.sleep(20);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                return;
            }
        }
    }

    @Test
    @DisplayName("llamada correcta: devuelve la respuesta y envia los campos del contrato")
    void llamadaCorrecta() throws IOException {
        try (ServidorIaDePrueba servidor = new ServidorIaDePrueba(p -> Fixtures.respuestaConfirmable())) {
            ManagedChannel canal = canal(servidor.destino());
            try {
                ClasificadorIaCliente cliente = new ClasificadorIaCliente(
                    canal, propiedades(servidor.destino(), 3000));

                ResultadoIa resultado = cliente.clasificar(
                    Fixtures.reportePendiente(), Fixtures.jpeg(), TipoImagen.JPEG);

                assertThat(resultado.llamadaOk()).isTrue();
                assertThat(resultado.respuesta().getClase().name()).isEqualTo("CLASE_HUNDIMIENTO");

                var peticion = servidor.ultimaPeticion();
                assertThat(peticion.getReporteId()).isEqualTo(Fixtures.REPORTE_ID);
                assertThat(peticion.getCiudad()).isEqualTo("santo-domingo");
                assertThat(peticion.getTipoRiesgoDeclarado()).isEqualTo("socavon");
                assertThat(peticion.getUbicacion().getLat()).isEqualTo(-0.253040);
                assertThat(peticion.getUbicacion().getLon()).isEqualTo(-79.175290);
                assertThat(peticion.getImagen().getContenido().size()).isEqualTo(Fixtures.jpeg().length);
                assertThat(peticion.getImagen().getFormato().name()).isEqualTo("FORMATO_IMAGEN_JPEG");
                assertThat(peticion.getConfianzaMinima()).isEqualTo(0.55f);
                // El nombre que viaja es el del servidor, no el del cliente.
                assertThat(peticion.getImagen().getNombreArchivo())
                    .isEqualTo(Fixtures.REPORTE_ID + ".jpg");
            } finally {
                canal.shutdownNow();
            }
        }
    }

    @Test
    @org.junit.jupiter.api.Timeout(10)
    @DisplayName("deadline sin respuesta: un intento, sin depender de sockets ni sleeps")
    void timeout() throws IOException {
        String nombre = io.grpc.inprocess.InProcessServerBuilder.generateName();
        var llamadas = new java.util.concurrent.atomic.AtomicInteger();
        var servidor = io.grpc.inprocess.InProcessServerBuilder.forName(nombre).directExecutor()
            .addService(new ec.alertabarrio.ia.v1.ClasificadorFotosGrpc.ClasificadorFotosImplBase() {
                @Override public void clasificar(ec.alertabarrio.ia.v1.ClasificarPeticion peticion,
                        io.grpc.stub.StreamObserver<ec.alertabarrio.ia.v1.ClasificarRespuesta> observer) {
                    llamadas.incrementAndGet(); // Se recibe; deliberadamente no se responde.
                }
            }).build().start();
        var canal = io.grpc.inprocess.InProcessChannelBuilder.forName(nombre)
            .directExecutor().disableRetry().build();
        try {
            var cliente = new ClasificadorIaCliente(canal, propiedades(nombre, 300));
            var resultado = cliente.clasificar(Fixtures.reportePendiente(), Fixtures.jpeg(), TipoImagen.JPEG);
            assertThat(resultado.llamadaOk()).isFalse();
            assertThat(resultado.motivoFallo()).isEqualTo("ia_deadline_exceeded");
            assertThat(llamadas.get()).isEqualTo(1);
        } finally {
            canal.shutdownNow();
            servidor.shutdownNow();
        }
    }

    @Test
    void respuestaDeOtroReporteNoConfirma() throws IOException {
        try (var servidor = new ServidorIaDePrueba(p -> Fixtures.respuestaConfirmable().toBuilder()
                .setReporteId(java.util.UUID.randomUUID().toString()).build())) {
            var canal = canal(servidor.destino());
            try {
                var cliente = new ClasificadorIaCliente(canal, propiedades(servidor.destino(), 3000));
                var resultado = cliente.clasificar(Fixtures.reportePendiente(), Fixtures.jpeg(), TipoImagen.JPEG);
                assertThat(resultado.llamadaOk()).isFalse();
                assertThat(resultado.motivoFallo()).isEqualTo("ia_reporte_id_incorrecto");
            } finally {
                canal.shutdownNow();
            }
        }
    }

    @Test
    @DisplayName("la IA no existe: fallo UNAVAILABLE y el reporte podra seguir adelante")
    void iaCaida() {
        // Puerto cerrado: nadie escucha.
        String destino = "localhost:1";
        ManagedChannel canal = canal(destino);
        try {
            ClasificadorIaCliente cliente = new ClasificadorIaCliente(canal, propiedades(destino, 1000));

            ResultadoIa resultado = cliente.clasificar(
                Fixtures.reportePendiente(), Fixtures.jpeg(), TipoImagen.JPEG);

            assertThat(resultado.llamadaOk()).isFalse();
            assertThat(resultado.motivoFallo()).startsWith("ia_");
            assertThat(resultado.respuesta()).isNull();
        } finally {
            canal.shutdownNow();
        }
    }

    @Test
    @DisplayName("la IA devuelve INVALID_ARGUMENT: se convierte en fallo, no en excepcion")
    void errorDelServidor() throws IOException {
        try (ServidorIaDePrueba servidor = new ServidorIaDePrueba(p -> {
            throw Status.INVALID_ARGUMENT.withDescription("imagen vacia").asRuntimeException();
        })) {
            ManagedChannel canal = canal(servidor.destino());
            try {
                ClasificadorIaCliente cliente = new ClasificadorIaCliente(
                    canal, propiedades(servidor.destino(), 3000));

                ResultadoIa resultado = cliente.clasificar(
                    Fixtures.reportePendiente(), Fixtures.jpeg(), TipoImagen.JPEG);

                assertThat(resultado.llamadaOk()).isFalse();
                assertThat(resultado.motivoFallo()).isEqualTo("ia_invalid_argument");
            } finally {
                canal.shutdownNow();
            }
        }
    }
}

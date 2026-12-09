package ec.alertabarrio.reportes.grpc;

import ec.alertabarrio.ia.v1.ClasificadorFotosGrpc;
import ec.alertabarrio.ia.v1.ClasificarPeticion;
import ec.alertabarrio.ia.v1.ClasificarRespuesta;
import io.grpc.Server;
import io.grpc.ServerBuilder;
import io.grpc.Status;
import io.grpc.stub.StreamObserver;
import java.io.IOException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Function;

/**
 * Servidor gRPC de prueba. NO es una implementacion del servicio de Sahid: es
 * un doble que solo devuelve lo que la prueba le indique, para poder ejercitar
 * el cliente y las reglas de confirmacion sin ia-python.
 */
public class ServidorIaDePrueba implements AutoCloseable {

    /** Devuelve la respuesta, o lanza StatusRuntimeException para simular un fallo. */
    public interface Comportamiento extends Function<ClasificarPeticion, ClasificarRespuesta> { }

    private final Server servidor;
    private final AtomicInteger llamadas = new AtomicInteger();
    private volatile ClasificarPeticion ultimaPeticion;

    public ServidorIaDePrueba(Comportamiento comportamiento) throws IOException {
        this.servidor = ServerBuilder.forPort(0)
            .addService(new ClasificadorFotosGrpc.ClasificadorFotosImplBase() {
                @Override
                public void clasificar(ClasificarPeticion peticion,
                                       StreamObserver<ClasificarRespuesta> observador) {
                    llamadas.incrementAndGet();
                    ultimaPeticion = peticion;
                    try {
                        observador.onNext(comportamiento.apply(peticion));
                        observador.onCompleted();
                    } catch (RuntimeException e) {
                        observador.onError(Status.fromThrowable(e).asRuntimeException());
                    }
                }
            })
            .maxInboundMessageSize(16 * 1024 * 1024)
            .build()
            .start();
    }

    public String destino() {
        return "localhost:" + servidor.getPort();
    }

    public int llamadas() {
        return llamadas.get();
    }

    public ClasificarPeticion ultimaPeticion() {
        return ultimaPeticion;
    }

    @Override
    public void close() {
        servidor.shutdownNow();
        try {
            servidor.awaitTermination(5, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}

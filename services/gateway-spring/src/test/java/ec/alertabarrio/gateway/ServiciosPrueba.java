package ec.alertabarrio.gateway;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

/** Backends HTTP reales de prueba: no sustituye los servicios de los compañeros. */
final class ServiciosPrueba implements AutoCloseable {
    private final Map<String, HttpServer> servidores = new LinkedHashMap<>();
    private final java.util.concurrent.ExecutorService pool = Executors.newCachedThreadPool(r -> {
        Thread thread = new Thread(r, "backend-prueba"); thread.setDaemon(true); return thread;
    });
    final AtomicInteger llamadas = new AtomicInteger();
    ServiciosPrueba() {
        try {
            for (String nombre : new String[] {"usuarios", "riesgo", "reportes", "alertas", "cuantico", "monitoreo"}) {
                HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
                server.setExecutor(pool);
                server.createContext("/", ex -> {
                    llamadas.incrementAndGet();
                    try {
                        if ("lento=1".equals(ex.getRequestURI().getRawQuery())) Thread.sleep(10_000);
                        byte[] body = ex.getRequestBody().readAllBytes();
                        var json = new LinkedHashMap<String, Object>();
                        json.put("servicio", nombre);
                        json.put("metodo", ex.getRequestMethod());
                        json.put("ruta", ex.getRequestURI().getRawPath());
                        json.put("query", ex.getRequestURI().getRawQuery());
                        json.put("usuario_id", ex.getRequestHeaders().getFirst("X-Usuario-Id"));
                        json.put("rol", ex.getRequestHeaders().getFirst("X-Usuario-Rol"));
                        json.put("authorization", ex.getRequestHeaders().getFirst("Authorization"));
                        json.put("operador_cuantico", ex.getRequestHeaders().getFirst("X-Cuantico-Operador"));
                        json.put("solicitud_id", ex.getRequestHeaders().getFirst("X-Solicitud-Id"));
                        json.put("correlacion", ex.getRequestHeaders().getFirst("X-Correlacion-Id"));
                        json.put("bytes", body.length);
                        json.put("sha256", HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(body)));
                        byte[] response = new ObjectMapper().writeValueAsBytes(json);
                        ex.getResponseHeaders().set("Content-Type", "application/json");
                        ex.getResponseHeaders().set("Location", "/api/reportes/ejemplo");
                        ex.sendResponseHeaders(200, response.length);
                        ex.getResponseBody().write(response);
                    } catch (InterruptedException e) {
                        Thread.currentThread().interrupt();
                    } catch (java.security.NoSuchAlgorithmException e) {
                        throw new IllegalStateException(e);
                    } finally { ex.close(); }
                });
                server.start();
                servidores.put(nombre, server);
            }
        } catch (IOException e) { close(); throw new IllegalStateException(e); }
    }
    String url(String nombre) { return "http://127.0.0.1:" + servidores.get(nombre).getAddress().getPort(); }
    @Override public void close() {
        servidores.values().forEach(s -> s.stop(0));
        pool.shutdownNow();
    }
}

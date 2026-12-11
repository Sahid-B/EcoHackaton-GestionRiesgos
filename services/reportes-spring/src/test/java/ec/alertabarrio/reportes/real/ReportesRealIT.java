package ec.alertabarrio.reportes.real;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import ec.alertabarrio.ia.v1.Clase;
import ec.alertabarrio.reportes.Fixtures;
import ec.alertabarrio.reportes.config.ReportesPropiedades;
import ec.alertabarrio.reportes.dominio.EventoPendiente;
import ec.alertabarrio.reportes.dominio.ReporteDocumento;
import ec.alertabarrio.reportes.eventos.PublicadorEventos;
import ec.alertabarrio.reportes.eventos.ReintentoEventos;
import ec.alertabarrio.reportes.grpc.ServidorIaDePrueba;
import ec.alertabarrio.reportes.repositorio.ReporteRepositorio;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.time.Instant;
import java.util.UUID;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.TestInstance;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.BindingBuilder;
import org.springframework.amqp.core.Queue;
import org.springframework.amqp.core.TopicExchange;
import org.springframework.amqp.rabbit.core.RabbitAdmin;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.data.mongodb.core.MongoTemplate;

/**
 * PRUEBA REAL: arranca el servicio completo contra el MongoDB y el RabbitMQ de
 * `docker compose`, con HTTP de verdad sobre un puerto aleatorio.
 *
 * <p>Lo unico que es un doble aqui es el servidor gRPC de IA, porque ia-python
 * es de Sahid y todavia no existe (IA-001 #15).
 *
 * <p>Se ejecuta con:
 * <pre>
 *   docker compose up -d mongo rabbitmq
 *   mvn verify -Preal
 * </pre>
 * Requiere `MONGO_URI` y `RABBITMQ_URL`. Usa una base, exchange, cola y carpeta
 * exclusivos para no borrar datos ni consumir eventos del equipo.
 */
@Tag("real")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ReportesRealIT {

    private static final String SUFIJO = UUID.randomUUID().toString().replace("-", "");
    private static final String BASE_PRUEBA = "reportes_it_" + SUFIJO;
    private static final String EXCHANGE = "alertabarrio.it." + SUFIJO;
    private static final String COLA = "reportes.it." + SUFIJO;
    private static final String ROUTING_KEY = "riesgo.reporte_confirmado";

    private static final ServidorIaDePrueba SERVIDOR_IA;
    private static volatile Clase claseQueDevuelveLaIa = Clase.CLASE_HUNDIMIENTO;
    private static volatile float confianzaQueDevuelveLaIa = 0.87f;
    private static volatile int deteccionesQueDevuelveLaIa = 1;

    static {
        try {
            SERVIDOR_IA = new ServidorIaDePrueba(peticion -> Fixtures.respuesta(
                claseQueDevuelveLaIa, confianzaQueDevuelveLaIa,
                confianzaQueDevuelveLaIa >= 0.55f, deteccionesQueDevuelveLaIa)
                .toBuilder().setReporteId(peticion.getReporteId()).build());
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /**
     * Las cadenas de `.env` apuntan a los nombres de servicio de Docker
     * (`mongo`, `rabbitmq`). Desde el equipo hay que usar los puertos
     * publicados en 127.0.0.1 (docs/infraestructura.md).
     */
    @DynamicPropertySource
    static void propiedades(DynamicPropertyRegistry registro) {
        registro.add("spring.data.mongodb.uri", () -> mongoAislado(System.getenv("MONGO_URI")));
        registro.add("spring.rabbitmq.addresses", () -> desdeDocker(System.getenv("RABBITMQ_URL")));
        registro.add("reportes.eventos.exchange", () -> EXCHANGE);
        registro.add("reportes.ia.destino", SERVIDOR_IA::destino);
        registro.add("reportes.ia.timeout-ms", () -> "3000");
        registro.add("reportes.ruta-fotos", () -> CARPETA_FOTOS);
        // El reintento automatico se desactiva: la prueba lo invoca a mano.
        registro.add("reportes.eventos.reintento-ms", () -> "3600000");
    }

    private static final String CARPETA_FOTOS = carpetaTemporal();

    private static String carpetaTemporal() {
        try {
            return Files.createTempDirectory("reportes-it-").toString();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static String mongoAislado(String url) {
        String host = desdeDocker(url);
        if (host == null) throw new IllegalStateException("-Preal requiere MONGO_URI");
        int query = host.indexOf('?');
        String parametros = query < 0 ? "" : host.substring(query);
        String base = query < 0 ? host : host.substring(0, query);
        int path = base.indexOf('/', base.indexOf("://") + 3);
        return (path < 0 ? base : base.substring(0, path)) + "/" + BASE_PRUEBA + parametros;
    }

    private static String desdeDocker(String url) {
        if (url == null) return null;
        // 127.0.0.1 y no "localhost": en Windows "localhost" resuelve primero a
        // ::1 y Docker publica estos puertos solo en 127.0.0.1.
        return url.replace("@mongo:27017", "@127.0.0.1:"+System.getenv().getOrDefault("PUERTO_MONGO","27017"))
            .replace("@rabbitmq:5672", "@127.0.0.1:"+System.getenv().getOrDefault("RABBITMQ_PUERTO","5672"));
    }

    @Autowired TestRestTemplate http;
    @Autowired ReporteRepositorio repositorio;
    @Autowired RabbitTemplate rabbit;
    @Autowired RabbitAdmin admin;
    @Autowired ReintentoEventos reintento;
    @Autowired ReportesPropiedades propiedades;
    @Autowired MongoTemplate mongo;
    @Autowired ec.alertabarrio.reportes.servicio.IncidentesServicio incidentes;

    private final ObjectMapper json = new ObjectMapper();

    @BeforeEach
    void limpiar() {
        assertThat(mongo.getDb().getName()).isEqualTo(BASE_PRUEBA);
        admin.declareQueue(new Queue(COLA, false, false, false,
            java.util.Map.of("x-expires", 3_600_000)));
        admin.declareBinding(BindingBuilder.bind(new Queue(COLA)).to(new TopicExchange(EXCHANGE))
            .with(ROUTING_KEY));
        claseQueDevuelveLaIa = Clase.CLASE_HUNDIMIENTO;
        confianzaQueDevuelveLaIa = 0.87f;
        deteccionesQueDevuelveLaIa = 1;
        admin.purgeQueue(COLA, true);
        // Solo se limpia la base UUID de esta ejecución, nunca reportes.
        repositorio.deleteAll();
    }

    @AfterAll
    void cerrar() throws IOException {
        try {
            assertThat(mongo.getDb().getName()).isEqualTo(BASE_PRUEBA);
            mongo.getDb().drop();
            admin.deleteQueue(COLA);
            admin.deleteExchange(EXCHANGE);
        } finally {
            SERVIDOR_IA.close();
            try (var archivos = Files.walk(Path.of(CARPETA_FOTOS))) {
                for (Path p : archivos.sorted(java.util.Comparator.reverseOrder()).toList()) {
                    Files.deleteIfExists(p);
                }
            }
        }
    }

    private ResponseEntity<String> enviarReporte(byte[] foto, String nombre, String tipoContenido,
                                                 String ciudad, String tipoRiesgo,
                                                 String lat, String lon, String usuarioId) {
        MultiValueMap<String, Object> cuerpo = new LinkedMultiValueMap<>();
        ByteArrayResource archivo = new ByteArrayResource(foto) {
            @Override public String getFilename() { return nombre; }
        };
        HttpHeaders cabecerasFoto = new HttpHeaders();
        cabecerasFoto.setContentType(MediaType.parseMediaType(tipoContenido));
        cuerpo.add("foto", new HttpEntity<>(archivo, cabecerasFoto));
        cuerpo.add("ciudad", ciudad);
        cuerpo.add("tipo_riesgo", tipoRiesgo);
        cuerpo.add("lat", lat);
        cuerpo.add("lon", lon);
        cuerpo.add("descripcion", "Prueba real de integracion.");

        HttpHeaders cabeceras = new HttpHeaders();
        cabeceras.setContentType(MediaType.MULTIPART_FORM_DATA);
        if (usuarioId != null) {
            cabeceras.set("X-Usuario-Id", usuarioId);
        }
        return http.postForEntity("/reportes", new HttpEntity<>(cuerpo, cabeceras), String.class);
    }

    @Test
    @DisplayName("REAL: confirmacion valida -> 201, documento en MongoDB y evento en la cola")
    void confirmacionRealPublicaEnRabbit() throws Exception {
        ResponseEntity<String> respuesta = enviarReporte(Fixtures.jpeg(), "camara.jpg", "image/jpeg",
            "santo-domingo", "socavon", "-0.253040", "-79.175290", Fixtures.USUARIO_ID);

        assertThat(respuesta.getStatusCode().value()).isEqualTo(201);
        JsonNode cuerpo = json.readTree(respuesta.getBody());
        String reporteId = cuerpo.get("reporte_id").asText();
        assertThat(cuerpo.get("estado").asText()).isEqualTo("confirmado");
        assertThat(cuerpo.get("clasificacion").get("clase").asText()).isEqualTo("hundimiento");

        // 1. El documento esta de verdad en MongoDB.
        ReporteDocumento guardado = repositorio.findById(reporteId).orElseThrow();
        assertThat(guardado.getEstado().slug()).isEqualTo("confirmado");
        assertThat(guardado.getConfirmadoPor()).isEqualTo("ia");
        assertThat(guardado.getEventoPendiente()).isNull();
        assertThat(guardado.getEventoPublicadoEn()).isNotNull();

        // 2. El evento esta de verdad en la cola que consume riesgo-net.
        Message mensaje = rabbit.receive(COLA, 5000);
        assertThat(mensaje).as("mensaje en la cola " + COLA).isNotNull();
        assertThat(mensaje.getMessageProperties().getContentType()).isEqualTo("application/json");
        assertThat(mensaje.getMessageProperties().getReceivedRoutingKey()).isEqualTo(ROUTING_KEY);
        assertThat(mensaje.getMessageProperties().getAppId()).isEqualTo("reportes-spring");
        assertThat(mensaje.getMessageProperties().getType()).isEqualTo("reporte_confirmado");
        assertThat(mensaje.getMessageProperties().getReceivedDeliveryMode().name())
            .isEqualTo("PERSISTENT");

        JsonNode sobre = json.readTree(new String(mensaje.getBody(), java.nio.charset.StandardCharsets.UTF_8));
        assertThat(sobre.get("tipo").asText()).isEqualTo("reporte_confirmado");
        assertThat(sobre.get("version").asInt()).isEqualTo(1);
        assertThat(sobre.get("origen").asText()).isEqualTo("reportes-spring");
        assertThat(mensaje.getMessageProperties().getMessageId()).isEqualTo(sobre.get("evento_id").asText());
        JsonNode datos = sobre.get("datos");
        assertThat(datos.get("reporte_id").asText()).isEqualTo(reporteId);
        assertThat(datos.get("ciudad").asText()).isEqualTo("santo-domingo");
        assertThat(datos.get("confirmado_por").asText()).isEqualTo("ia");
        assertThat(datos.get("clasificacion").get("confianza").asDouble()).isBetween(0.0, 1.0);
        assertThat(datos.get("foto_url").asText()).isEqualTo("/api/reportes/" + reporteId + "/foto");

        // 3. La foto se puede descargar y es byte a byte la enviada.
        ResponseEntity<byte[]> foto = http.getForEntity("/reportes/" + reporteId + "/foto", byte[].class);
        assertThat(foto.getStatusCode().value()).isEqualTo(200);
        assertThat(foto.getHeaders().getContentType()).isEqualTo(MediaType.IMAGE_JPEG);
        assertThat(foto.getBody()).isEqualTo(Fixtures.jpeg());
    }

    @Test
    @DisplayName("REAL: la IA responde `otro` -> 201 pendiente y la cola sigue vacia")
    void claseOtroNoPublicaEnRabbit() throws Exception {
        claseQueDevuelveLaIa = Clase.CLASE_OTRO;
        confianzaQueDevuelveLaIa = 0.99f;

        ResponseEntity<String> respuesta = enviarReporte(Fixtures.png(), "foto.png", "image/png",
            "esmeraldas", "deslave", "0.968670", "-79.651730", null);

        assertThat(respuesta.getStatusCode().value()).isEqualTo(201);
        JsonNode cuerpo = json.readTree(respuesta.getBody());
        assertThat(cuerpo.get("estado").asText()).isEqualTo("pendiente");
        assertThat(cuerpo.get("clasificacion").isNull()).isTrue();
        // Sin cabecera del Gateway, el reporte es anonimo.
        assertThat(cuerpo.get("usuario_id").isNull()).isTrue();

        ReporteDocumento guardado = repositorio.findById(cuerpo.get("reporte_id").asText()).orElseThrow();
        assertThat(guardado.getMotivoNoConfirmado()).isEqualTo("clase_otro");

        assertThat(rabbit.receive(COLA, 1500)).as("no debe haber evento").isNull();
    }

    @Test
    @DisplayName("REAL: un PDF con nombre .jpg -> 415 problem+json")
    void formatoRealNoAdmitido() throws Exception {
        ResponseEntity<String> respuesta = enviarReporte(Fixtures.pdf(), "foto.jpg", "image/jpeg",
            "guayaquil", "inundacion", "-2.170998", "-79.922359", null);

        assertThat(respuesta.getStatusCode().value()).isEqualTo(415);
        assertThat(respuesta.getHeaders().getContentType().toString())
            .startsWith("application/problem+json");
        JsonNode error = json.readTree(respuesta.getBody());
        assertThat(error.get("codigo").asText()).isEqualTo("formato_no_admitido");
        assertThat(error.get("status").asInt()).isEqualTo(415);
        assertThat(error.get("title").asText()).isNotBlank();
        assertThat(error.get("detail").asText()).isNotBlank();
    }

    @Test
    @DisplayName("REAL: seguimiento atómico, persistencia y resolución sin datos en la base pública")
    void seguimientoPersistenteReal() {
        var d=Fixtures.reportePendiente();
        d.setId(UUID.randomUUID().toString());
        var antiguo=Instant.now().minus(java.time.Duration.ofDays(20)).truncatedTo(java.time.temporal.ChronoUnit.MILLIS);
        d.setCreadoEn(antiguo);d.setActualizadoEn(antiguo);repositorio.save(d);
        assertThat(incidentes.listar(ec.alertabarrio.reportes.dominio.Ciudad.SANTO_DOMINGO,1,false).items()).hasSize(1);
        var revision=new ec.alertabarrio.reportes.web.DatosSeguimiento("confirmado","activo","Prueba en base aislada","Fuente de prueba","https://ejemplo.test/evidencia",antiguo.toString(),"Lugar de prueba",antiguo.toString());
        incidentes.revisar(d.getId(),revision,Fixtures.USUARIO_ID);
        var guardado=repositorio.findById(d.getId()).orElseThrow();
        assertThat(guardado.isRevisionHumana()).isTrue();assertThat(guardado.getSeguimiento()).hasSize(1);
        assertThat(guardado.getEventoPendiente()).isNull();assertThat(guardado.getEventoPublicadoEn()).isNotNull();
        org.assertj.core.api.Assertions.assertThatThrownBy(()->incidentes.revisar(d.getId(),revision,Fixtures.USUARIO_ID)).isInstanceOf(ec.alertabarrio.reportes.web.ErrorApi.class);
        var cerrar=new ec.alertabarrio.reportes.web.DatosSeguimiento("confirmado","resuelto","Resolución de prueba","Fuente de prueba","https://ejemplo.test/resolucion",Instant.now().toString(),"Lugar de prueba",guardado.getActualizadoEn().toString());
        incidentes.revisar(d.getId(),cerrar,Fixtures.USUARIO_ID);
        assertThat(incidentes.listar(ec.alertabarrio.reportes.dominio.Ciudad.SANTO_DOMINGO,1,false).items()).isEmpty();
        var resueltos=incidentes.listar(ec.alertabarrio.reportes.dominio.Ciudad.SANTO_DOMINGO,1,true).items();
        assertThat(resueltos).hasSize(1);assertThat(resueltos.get(0).getSeguimiento()).hasSize(2);
        assertThat(resueltos.get(0).getCreadoEn()).isEqualTo(antiguo);
    }

    @Test
    @DisplayName("REAL: filtros y paginacion sobre MongoDB")
    void consultaConFiltrosReales() throws Exception {
        String ciudad = "babahoyo";
        for (int i = 0; i < 3; i++) {
            enviarReporte(Fixtures.jpeg(), "a.jpg", "image/jpeg",
                ciudad, "inundacion", "-1.801540", "-79.534370", null);
        }

        ResponseEntity<String> pagina1 = http.getForEntity(
            "/reportes?ciudad=" + ciudad + "&tipo_riesgo=inundacion&estado=confirmado"
            + "&pagina=1&por_pagina=2", String.class);

        assertThat(pagina1.getStatusCode().value()).isEqualTo(200);
        JsonNode cuerpo = json.readTree(pagina1.getBody());
        assertThat(cuerpo.get("por_pagina").asInt()).isEqualTo(2);
        assertThat(cuerpo.get("pagina").asInt()).isEqualTo(1);
        assertThat(cuerpo.get("items").size()).isEqualTo(2);
        assertThat(cuerpo.get("total").asInt()).isGreaterThanOrEqualTo(3);
        for (JsonNode item : cuerpo.get("items")) {
            assertThat(item.get("ciudad").asText()).isEqualTo(ciudad);
            assertThat(item.get("estado").asText()).isEqualTo("confirmado");
        }

        // Orden: del mas reciente al mas antiguo.
        String primero = cuerpo.get("items").get(0).get("creado_en").asText();
        String segundo = cuerpo.get("items").get(1).get("creado_en").asText();
        assertThat(primero.compareTo(segundo)).isGreaterThanOrEqualTo(0);

        // Un filtro que no cuadra devuelve pagina vacia, no error.
        JsonNode vacia = json.readTree(http.getForEntity(
            "/reportes?ciudad=" + ciudad + "&tipo_riesgo=socavon", String.class).getBody());
        assertThat(vacia.get("items").size()).isZero();
    }

    @Test
    @DisplayName("REAL: un exchange inexistente no confirma la publicacion (fallo de RabbitMQ)")
    void publicacionFallidaContraRabbitReal() {
        ReportesPropiedades otras = new ReportesPropiedades();
        otras.getEventos().setExchange(EXCHANGE + ".ausente");
        otras.getEventos().setConfirmacionTimeoutMs(3000);
        PublicadorEventos publicadorRoto = new PublicadorEventos(rabbit, otras);

        boolean publicado = publicadorRoto.publicar(ROUTING_KEY, "reporte_confirmado",
            UUID.randomUUID().toString(), Instant.now(), "{\"prueba\":true}");

        assertThat(publicado).isFalse();
    }

    @Test
    @DisplayName("REAL: un evento pendiente en MongoDB se recupera y llega a la cola")
    void recuperaEventoPendiente() throws Exception {
        // Se simula el estado en el que queda un reporte si RabbitMQ estaba
        // caido: confirmado en MongoDB con su evento en la bandeja de salida.
        String reporteId = UUID.randomUUID().toString();
        String eventoId = UUID.randomUUID().toString();
        ReporteDocumento reporte = Fixtures.reportePendiente();
        reporte.setId(reporteId);
        reporte.setEstado(ec.alertabarrio.reportes.dominio.EstadoReporte.CONFIRMADO);
        reporte.setConfirmadoPor("ia");
        reporte.setEventoPendiente(new EventoPendiente(eventoId, "reporte_confirmado", ROUTING_KEY,
            "{\"evento_id\":\"" + eventoId + "\",\"tipo\":\"reporte_confirmado\",\"version\":1,"
            + "\"origen\":\"reportes-spring\",\"datos\":{\"reporte_id\":\"" + reporteId + "\"}}",
            Instant.now()));
        repositorio.save(reporte);

        int publicados = reintento.publicarPendientes();

        assertThat(publicados).isGreaterThanOrEqualTo(1);
        assertThat(repositorio.findById(reporteId).orElseThrow().getEventoPendiente()).isNull();
        assertThat(repositorio.findById(reporteId).orElseThrow().getEventoPublicadoEn()).isNotNull();

        Message mensaje = rabbit.receive(COLA, 5000);
        assertThat(mensaje).isNotNull();
        JsonNode sobre = json.readTree(new String(mensaje.getBody(), java.nio.charset.StandardCharsets.UTF_8));
        // El reintento conserva el evento_id: el consumidor puede descartar duplicados.
        assertThat(sobre.get("evento_id").asText()).isEqualTo(eventoId);
        assertThat(mensaje.getMessageProperties().getMessageId()).isEqualTo(eventoId);
    }

    @Test
    @DisplayName("REAL: sin binding conserva el evento, y al restaurarlo recupera el mismo evento_id")
    void mensajeSinRutaNoSePierde() throws Exception {
        var binding = BindingBuilder.bind(new Queue(COLA)).to(new TopicExchange(EXCHANGE))
            .with(ROUTING_KEY);
        admin.removeBinding(binding);
        try {
            ResponseEntity<String> respuesta = enviarReporte(Fixtures.png(), "foto.png", "image/png",
                "guayaquil", "inundacion", "-2.170998", "-79.922359", Fixtures.USUARIO_ID);
            assertThat(respuesta.getStatusCode().value()).isEqualTo(201);
            String id = json.readTree(respuesta.getBody()).get("reporte_id").asText();
            var guardado = repositorio.findById(id).orElseThrow();
            assertThat(guardado.getEventoPendiente()).isNotNull();
            String eventoId = guardado.getEventoPendiente().getEventoId();
            assertThat(guardado.getEventoPublicadoEn()).isNull();
            admin.declareBinding(binding);
            assertThat(reintento.publicarPendientes()).isEqualTo(1);
            Message recibido = rabbit.receive(COLA, 5000);
            assertThat(recibido).isNotNull();
            assertThat(recibido.getMessageProperties().getMessageId()).isEqualTo(eventoId);
            assertThat(repositorio.findById(id).orElseThrow().getEventoPendiente()).isNull();
        } finally {
            admin.declareBinding(binding);
        }
    }
}

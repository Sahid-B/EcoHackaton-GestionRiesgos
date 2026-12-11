package ec.alertabarrio.gateway;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Instant;
import java.util.HexFormat;
import java.util.List;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.reactive.server.WebTestClient;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class GatewayTest {
    private static final ServiciosPrueba BACKENDS = new ServiciosPrueba();
    @LocalServerPort int puerto;
    WebTestClient http;
    @DynamicPropertySource static void properties(DynamicPropertyRegistry r) {
        r.add("gateway.jwt-secreto", () -> TokensPrueba.SECRETO);
        for (String name : List.of("usuarios", "riesgo", "reportes", "alertas", "cuantico", "monitoreo")) {
            r.add("gateway." + name, () -> BACKENDS.url(name));
        }
        r.add("spring.cloud.gateway.server.webflux.httpclient.response-timeout", () -> "2s");
    }
    @BeforeEach void reset() {
        BACKENDS.llamadas.set(0);
        http = WebTestClient.bindToServer().baseUrl("http://127.0.0.1:" + puerto).build();
    }
    @AfterAll static void close() { BACKENDS.close(); }

    @Test void laboratorioConservaClaveOperadorSinInterpretarlaComoJwt() {
        http.post().uri("/laboratorio-api/trabajos")
            .header("X-Cuantico-Operador", "operador-de-prueba")
            .header("X-Solicitud-Id", "86d2732a-9b9b-4988-9de5-e3f0a1230021")
            .exchange().expectStatus().isOk()
            .expectHeader().valueEquals("Cache-Control", "no-store")
            .expectBody().jsonPath("$.servicio").isEqualTo("cuantico")
            .jsonPath("$.ruta").isEqualTo("/laboratorio-api/trabajos")
            .jsonPath("$.operador_cuantico").isEqualTo("operador-de-prueba")
            .jsonPath("$.solicitud_id").isEqualTo("86d2732a-9b9b-4988-9de5-e3f0a1230021");
        http.get().uri("/laboratorio-api/administracion").exchange().expectStatus().isNotFound();
    }

    @ParameterizedTest
    @CsvSource({
        "POST,/api/usuarios/auth/registro,usuarios,/auth/registro",
        "GET,/laboratorio-api/salud,cuantico,/laboratorio-api/salud",
        "POST,/laboratorio-api/simulaciones,cuantico,/laboratorio-api/simulaciones",
        "POST,/api/rutas/reparto-cuantico,cuantico,/api/rutas/reparto-cuantico",
        "GET,/laboratorio-api/trabajos/id,cuantico,/laboratorio-api/trabajos/id",
        "POST,/api/usuarios/auth/login,usuarios,/auth/login",
        "GET,/api/riesgo,riesgo,/riesgo",
        "GET,/api/riesgo/ruta-evacuacion,riesgo,/riesgo/ruta-evacuacion",
        "GET,/api/riesgo/hundimientos/santo-domingo,riesgo,/riesgo/hundimientos/santo-domingo",
        "GET,/api/monitoreo/tiempo-actual/santo-domingo,monitoreo,/tiempo-actual/santo-domingo",
        "GET,/api/riesgo/capas/guayaquil/inundacion,riesgo,/capas/guayaquil/inundacion",
        "POST,/api/riesgo/simulacion,riesgo,/riesgo/simulacion",
        "GET,/api/monitoreo/estaciones/santo-domingo,monitoreo,/estaciones/santo-domingo",
        "GET,/api/monitoreo/incidentes-oficiales/santo-domingo,monitoreo,/incidentes-oficiales/santo-domingo",
        "GET,/api/reportes/incidentes,reportes,/reportes/incidentes",
        "GET,/api/reportes,reportes,/reportes",
        "GET,/api/reportes/id,reportes,/reportes/id",
        "GET,/api/reportes/id/foto,reportes,/reportes/id/foto"
    })
    void rutasPublicas(String metodo, String ruta, String servicio, String interna) {
        http.method(HttpMethod.valueOf(metodo)).uri(ruta)
            .header("X-USUARIO-ID", "atacante", "duplicado")
            .header("x-usuario-rol", "autoridad")
            .exchange().expectStatus().isOk().expectBody()
            .jsonPath("$.servicio").isEqualTo(servicio).jsonPath("$.ruta").isEqualTo(interna)
            .jsonPath("$.usuario_id").isEmpty().jsonPath("$.rol").isEmpty();
    }

    @ParameterizedTest
    @CsvSource({
        "POST,/api/reportes,reportes,/reportes,ciudadano",
        "POST,/api/reportes,reportes,/reportes,autoridad",
        "GET,/api/usuarios/auth/yo,usuarios,/auth/yo,ciudadano",
        "POST,/api/alertas/suscripciones,alertas,/suscripciones,ciudadano",
        "GET,/api/alertas/suscripciones/yo,alertas,/suscripciones/yo,ciudadano",
        "DELETE,/api/alertas/suscripciones/id,alertas,/suscripciones/id,ciudadano",
        "PATCH,/api/reportes/id/seguimiento,reportes,/reportes/id/seguimiento,autoridad",
        "POST,/api/reportes/incidentes,reportes,/reportes/incidentes,autoridad",
        "PATCH,/api/reportes/id/estado,reportes,/reportes/id/estado,autoridad"
    })
    void rutasProtegidas(String metodo, String ruta, String servicio, String interna, String rol) {
        http.method(HttpMethod.valueOf(metodo)).uri(ruta)
            .headers(h -> h.setBearerAuth(TokensPrueba.token(rol)))
            .header("X-Usuario-Id", "falso").header("X-Usuario-Rol", "rol_falso")
            .exchange().expectStatus().isOk().expectBody()
            .jsonPath("$.servicio").isEqualTo(servicio).jsonPath("$.ruta").isEqualTo(interna)
            .jsonPath("$.usuario_id").isEqualTo(TokensPrueba.USUARIO)
            .jsonPath("$.rol").isEqualTo(rol).jsonPath("$.authorization").isEmpty();
    }

    @ParameterizedTest
    @CsvSource({"POST,/api/reportes", "GET,/api/usuarios/auth/yo",
        "PATCH,/api/reportes/id/estado", "POST,/api/alertas/suscripciones",
        "GET,/api/alertas/suscripciones/yo", "DELETE,/api/alertas/suscripciones/id"})
    void sinTokenNoLlegaAlBackend(String metodo, String ruta) {
        http.method(HttpMethod.valueOf(metodo)).uri(ruta).header("X-Usuario-Rol", "autoridad")
            .exchange().expectStatus().isUnauthorized()
            .expectHeader().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
            .expectHeader().exists(HttpHeaders.WWW_AUTHENTICATE)
            .expectBody().jsonPath("$.codigo").isEqualTo("no_autenticado");
        assertThat(BACKENDS.llamadas.get()).isZero();
    }

    @ParameterizedTest
    @ValueSource(strings = {"expirado", "firma", "issuer", "audiencia", "sin_exp", "sin_iat", "iat_futuro",
        "nbf_futuro", "sin_rol", "rol_desconocido", "sub_invalido", "HS384", "HS512", "none", "corrupto"})
    void rechazaTokensInvalidos(String caso) {
        var claims = TokensPrueba.claims("ciudadano");
        String algoritmo = "HS256";
        byte[] key = TokensPrueba.CLAVE.clone();
        long ahora = Instant.now().getEpochSecond();
        switch (caso) {
            case "expirado" -> { claims.put("iat", ahora - 7200); claims.put("exp", ahora - 120); }
            case "firma" -> key[0] ^= 1;
            case "issuer" -> claims.put("iss", "otro-emisor");
            case "audiencia" -> claims.put("aud", List.of("otro-servicio"));
            case "sin_exp" -> claims.remove("exp");
            case "sin_iat" -> claims.remove("iat");
            case "iat_futuro" -> claims.put("iat", ahora + 3600);
            case "nbf_futuro" -> claims.put("nbf", ahora + 3600);
            case "sin_rol" -> claims.remove("rol");
            case "rol_desconocido" -> claims.put("rol", "administrador");
            case "sub_invalido" -> claims.put("sub", "no-es-uuid");
            case "HS384", "HS512", "none" -> algoritmo = caso;
            default -> { }
        }
        String token = caso.equals("corrupto") ? "no-es-un-jwt" : TokensPrueba.firmar(claims, algoritmo, key);
        http.post().uri("/api/reportes").headers(h -> h.setBearerAuth(token))
            .exchange().expectStatus().isUnauthorized().expectBody()
            .jsonPath("$.codigo").isEqualTo("no_autenticado");
        assertThat(BACKENDS.llamadas.get()).isZero();
    }

    @Test void ciudadanoNoPuedeConfirmarReportes() {
        http.patch().uri("/api/reportes/id/estado")
            .headers(h -> h.setBearerAuth(TokensPrueba.token("ciudadano")))
            .header("X-Usuario-Rol", "autoridad").exchange().expectStatus().isForbidden()
            .expectBody().jsonPath("$.codigo").isEqualTo("rol_insuficiente");
        assertThat(BACKENDS.llamadas.get()).isZero();
    }
    @Test void tokenInvalidoNoImpideConsultarRiesgoPublico() {
        http.get().uri("/api/riesgo").header(HttpHeaders.AUTHORIZATION, "Bearer inválido")
            .header("X-Usuario-Id", TokensPrueba.USUARIO).exchange().expectStatus().isOk()
            .expectBody().jsonPath("$.usuario_id").isEmpty().jsonPath("$.authorization").isEmpty();
    }
    @Test void multiplesAuthorizationNoSeAceptan() {
        http.post().uri("/api/reportes")
            .header(HttpHeaders.AUTHORIZATION, "Bearer " + TokensPrueba.token("ciudadano"), "Bearer otro")
            .exchange().expectStatus().isUnauthorized();
        assertThat(BACKENDS.llamadas.get()).isZero();
    }
    @Test void conservaQueryCodificada() {
        http.get().uri(java.net.URI.create("http://127.0.0.1:" + puerto + "/api/riesgo?lat=-2.1&lon=-79.9&texto=a%20b"))
            .exchange().expectStatus().isOk().expectBody()
            .jsonPath("$.query").isEqualTo("lat=-2.1&lon=-79.9&texto=a%20b");
    }
    @Test void conservaCorrelacionValida() {
        String id = "0f8fad5b-d9cb-469f-a165-70867728950e";
        http.get().uri("/api/riesgo").header("X-Correlacion-Id", id)
            .exchange().expectStatus().isOk().expectHeader().valueEquals("X-Correlacion-Id", id)
            .expectBody().jsonPath("$.correlacion").isEqualTo(id);
    }
    @Test void generaCorrelacionParaErrores() {
        var r = http.post().uri("/api/reportes").header("X-Correlacion-Id", "falso")
            .exchange().expectStatus().isUnauthorized().expectBody().returnResult();
        assertThat(FiltroCabeceras.uuidValido(r.getResponseHeaders().getFirst("X-Correlacion-Id"))).isTrue();
    }
    @Test void cuerpoGrandeSeEnrutaSinCambiarBytes() throws Exception {
        byte[] body = new byte[512 * 1024];
        new java.util.Random(7).nextBytes(body);
        String hash = HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256").digest(body));
        http.post().uri("/api/reportes").headers(h -> h.setBearerAuth(TokensPrueba.token("ciudadano")))
            .contentType(MediaType.MULTIPART_FORM_DATA).bodyValue(body)
            .exchange().expectStatus().isOk().expectBody()
            .jsonPath("$.bytes").isEqualTo(body.length).jsonPath("$.sha256").isEqualTo(hash);
    }
    @Test void preflightNoNecesitaToken() {
        http.options().uri("/api/reportes").header(HttpHeaders.ORIGIN, "http://localhost:5173")
            .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "POST")
            .header(HttpHeaders.ACCESS_CONTROL_REQUEST_HEADERS, "authorization,content-type,x-correlacion-id")
            .exchange().expectStatus().isOk()
            .expectHeader().valueEquals(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, "http://localhost:5173");
        assertThat(BACKENDS.llamadas.get()).isZero();
    }
    @Test void corsTambienEnErroresDeAutenticacion() {
        http.post().uri("/api/reportes").header(HttpHeaders.ORIGIN, "http://localhost:5173")
            .exchange().expectStatus().isUnauthorized()
            .expectHeader().valueEquals(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, "http://localhost:5173")
            .expectHeader().valueEquals(HttpHeaders.ACCESS_CONTROL_EXPOSE_HEADERS, "Location, X-Correlacion-Id");
    }
    @Test void origenNoPermitidoNoSeEnruta() {
        http.get().uri("/api/riesgo").header(HttpHeaders.ORIGIN, "https://malicioso.example")
            .exchange().expectStatus().isForbidden()
            .expectHeader().doesNotExist(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN)
            .expectBody().jsonPath("$.status").isEqualTo(403);
        assertThat(BACKENDS.llamadas.get()).isZero();
    }
    @Test void preflightConCabeceraDeIdentidadNoSePermite() {
        http.options().uri("/api/reportes").header(HttpHeaders.ORIGIN, "http://localhost:5173")
            .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "POST")
            .header(HttpHeaders.ACCESS_CONTROL_REQUEST_HEADERS, "X-Usuario-Rol")
            .exchange().expectStatus().isForbidden();
    }
    @Test void rutaDesconocidaNoExponeBackend() {
        http.get().uri("/api/usuarios/admin").exchange().expectStatus().isNotFound();
        assertThat(BACKENDS.llamadas.get()).isZero();
    }
    @Test void metodoNoPermitidoEs405() {
        http.put().uri("/api/reportes").exchange().expectStatus().isEqualTo(405)
            .expectHeader().exists(HttpHeaders.ALLOW).expectBody().jsonPath("$.status").isEqualTo(405);
    }
    @ParameterizedTest @ValueSource(strings = {"/api//reportes", "/api/reportes;param=1", "/api/riesgo/capas/a%2Fb/inundacion"})
    void noSeAceptanRutasAmbiguas(String ruta) {
        http.get().uri(java.net.URI.create("http://127.0.0.1:" + puerto + ruta)).exchange().expectStatus().isBadRequest();
        assertThat(BACKENDS.llamadas.get()).isZero();
    }
    @Test void timeoutNoFiltraDetallesDelBackend() {
        http.get().uri("/api/riesgo?lento=1").exchange().expectStatus().isEqualTo(503)
            .expectBody().jsonPath("$.codigo").isEqualTo("dependencia_caida")
            .jsonPath("$.instance").isEqualTo("/api/riesgo");
    }
    @Test void saludSinAutenticacion() {
        http.get().uri("/salud").exchange().expectStatus().isOk()
            .expectBody().jsonPath("$.servicio").isEqualTo("gateway-spring");
    }
    @Test void secretoInvalidoSeRechazaSinImprimirSuValor() {
        assertThatThrownBy(() -> SeguridadConfig.decodificarSecreto("<secreto>"))
            .isInstanceOf(IllegalStateException.class).hasMessageNotContaining("<secreto>");
        assertThatThrownBy(() -> SeguridadConfig.decodificarSecreto("YQ=="))
            .isInstanceOf(IllegalStateException.class);
    }
}

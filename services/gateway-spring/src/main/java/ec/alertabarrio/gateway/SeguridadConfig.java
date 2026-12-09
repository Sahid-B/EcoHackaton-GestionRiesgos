package ec.alertabarrio.gateway;

import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.web.server.ServerHttpSecurity;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtIssuerValidator;
import org.springframework.security.oauth2.jwt.JwtTimestampValidator;
import org.springframework.security.oauth2.jwt.NimbusReactiveJwtDecoder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.security.oauth2.server.resource.web.server.authentication.ServerBearerTokenAuthenticationConverter;
import org.springframework.security.web.server.SecurityWebFilterChain;
import org.springframework.security.web.server.ServerAuthenticationEntryPoint;
import org.springframework.security.web.server.authorization.ServerAccessDeniedHandler;
import org.springframework.security.web.server.context.NoOpServerSecurityContextRepository;
import org.springframework.security.web.server.util.matcher.ServerWebExchangeMatcher;
import reactor.core.publisher.Mono;

@Configuration
public class SeguridadConfig {
    static byte[] decodificarSecreto(String valor) {
        try {
            byte[] key = Base64.getDecoder().decode(valor == null ? "" : valor);
            if (key.length < 32) throw new IllegalArgumentException();
            return key;
        } catch (IllegalArgumentException e) {
            throw new IllegalStateException("JWT_SECRETO debe ser Base64 estándar de al menos 32 bytes decodificados");
        }
    }

    @Bean
    NimbusReactiveJwtDecoder jwtDecoder(GatewayPropiedades propiedades) {
        var key = new SecretKeySpec(decodificarSecreto(propiedades.getJwtSecreto()), "HmacSHA256");
        var decoder = NimbusReactiveJwtDecoder.withSecretKey(key).macAlgorithm(MacAlgorithm.HS256).build();
        OAuth2TokenValidator<Jwt> claims = jwt -> {
            String rol = jwt.getClaimAsString("rol");
            boolean validos = FiltroCabeceras.uuidValido(jwt.getSubject())
                && ("ciudadano".equals(rol) || "autoridad".equals(rol))
                && jwt.getAudience() != null && jwt.getAudience().contains(propiedades.getJwtAudiencia())
                && jwt.getIssuedAt() != null && jwt.getExpiresAt() != null
                && jwt.getExpiresAt().isAfter(jwt.getIssuedAt())
                && !jwt.getIssuedAt().isAfter(Instant.now().plusSeconds(30));
            return validos ? OAuth2TokenValidatorResult.success()
                : OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token", "Claims obligatorios inválidos", null));
        };
        decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(
            new JwtTimestampValidator(Duration.ofSeconds(30)),
            new JwtIssuerValidator(propiedades.getJwtEmisor()), claims));
        return decoder;
    }

    private ServerWebExchangeMatcher matcher(PoliticaRutas politica, PoliticaRutas.Acceso acceso) {
        return exchange -> politica.acceso(exchange) == acceso
            ? ServerWebExchangeMatcher.MatchResult.match() : ServerWebExchangeMatcher.MatchResult.notMatch();
    }

    @Bean
    SecurityWebFilterChain seguridad(ServerHttpSecurity http, NimbusReactiveJwtDecoder decoder,
                                     PoliticaRutas politica, Problemas problemas) {
        ServerAuthenticationEntryPoint entrada = (exchange, error) -> {
            exchange.getResponse().getHeaders().set(HttpHeaders.WWW_AUTHENTICATE, "Bearer realm=\"alertabarrio\"");
            return problemas.responder(exchange, HttpStatus.UNAUTHORIZED, "no_autenticado",
                "Se requiere un token válido y vigente.");
        };
        ServerAccessDeniedHandler denegado = (exchange, error) -> problemas.responder(exchange,
            HttpStatus.FORBIDDEN, "rol_insuficiente", "El rol no permite realizar esta operación.");
        var bearer = new ServerBearerTokenAuthenticationConverter();
        return http
            .csrf(ServerHttpSecurity.CsrfSpec::disable)
            .cors(ServerHttpSecurity.CorsSpec::disable) // FiltroCors ya corre antes de autenticar.
            .httpBasic(ServerHttpSecurity.HttpBasicSpec::disable)
            .formLogin(ServerHttpSecurity.FormLoginSpec::disable)
            .logout(ServerHttpSecurity.LogoutSpec::disable)
            .requestCache(ServerHttpSecurity.RequestCacheSpec::disable)
            .securityContextRepository(NoOpServerSecurityContextRepository.getInstance())
            .exceptionHandling(e -> e.authenticationEntryPoint(entrada).accessDeniedHandler(denegado))
            .authorizeExchange(e -> e
                .matchers(matcher(politica, PoliticaRutas.Acceso.PUBLICO)).permitAll()
                .matchers(matcher(politica, PoliticaRutas.Acceso.AUTORIDAD)).hasAuthority("ROL_autoridad")
                .anyExchange().authenticated())
            .oauth2ResourceServer(o -> o
                .authenticationEntryPoint(entrada).accessDeniedHandler(denegado)
                .bearerTokenConverter(exchange -> {
                    if (politica.acceso(exchange) == PoliticaRutas.Acceso.PUBLICO) return Mono.empty();
                    if (exchange.getRequest().getHeaders().getOrEmpty(HttpHeaders.AUTHORIZATION).size() > 1) {
                        return Mono.error(new org.springframework.security.oauth2.core.OAuth2AuthenticationException("invalid_token"));
                    }
                    return bearer.convert(exchange);
                })
                .jwt(j -> j.jwtDecoder(decoder).jwtAuthenticationConverter(jwt -> Mono.just(
                    new JwtAuthenticationToken(jwt, List.of(new SimpleGrantedAuthority("ROL_" + jwt.getClaimAsString("rol"))))))))
            .build();
    }
}

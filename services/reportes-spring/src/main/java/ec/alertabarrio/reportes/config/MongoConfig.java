package ec.alertabarrio.reportes.config;

import ec.alertabarrio.reportes.dominio.ClaseFoto;
import ec.alertabarrio.reportes.dominio.Ciudad;
import ec.alertabarrio.reportes.dominio.EstadoReporte;
import ec.alertabarrio.reportes.dominio.TipoRiesgo;
import java.util.List;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.convert.converter.Converter;
import org.springframework.data.convert.ReadingConverter;
import org.springframework.data.convert.WritingConverter;
import org.springframework.data.mongodb.core.convert.MongoCustomConversions;

/**
 * Guarda las enumeraciones con su slug del contrato (`santo-domingo`,
 * `alcantarilla_tapada`, ...) y no con el nombre Java. Asi un documento leido
 * desde mongosh usa el mismo vocabulario que la API y los eventos.
 */
@Configuration
public class MongoConfig {

    @Bean
    MongoCustomConversions mongoCustomConversions() {
        return new MongoCustomConversions(List.of(
            new CiudadAString(), new StringACiudad(),
            new TipoRiesgoAString(), new StringATipoRiesgo(),
            new EstadoAString(), new StringAEstado(),
            new ClaseAString(), new StringAClase()
        ));
    }

    @WritingConverter
    static class CiudadAString implements Converter<Ciudad, String> {
        @Override public String convert(Ciudad fuente) { return fuente.slug(); }
    }

    @ReadingConverter
    static class StringACiudad implements Converter<String, Ciudad> {
        @Override public Ciudad convert(String fuente) { return Ciudad.desdeSlug(fuente); }
    }

    @WritingConverter
    static class TipoRiesgoAString implements Converter<TipoRiesgo, String> {
        @Override public String convert(TipoRiesgo fuente) { return fuente.slug(); }
    }

    @ReadingConverter
    static class StringATipoRiesgo implements Converter<String, TipoRiesgo> {
        @Override public TipoRiesgo convert(String fuente) { return TipoRiesgo.desdeSlug(fuente); }
    }

    @WritingConverter
    static class EstadoAString implements Converter<EstadoReporte, String> {
        @Override public String convert(EstadoReporte fuente) { return fuente.slug(); }
    }

    @ReadingConverter
    static class StringAEstado implements Converter<String, EstadoReporte> {
        @Override public EstadoReporte convert(String fuente) { return EstadoReporte.desdeSlug(fuente); }
    }

    @WritingConverter
    static class ClaseAString implements Converter<ClaseFoto, String> {
        @Override public String convert(ClaseFoto fuente) { return fuente.slug(); }
    }

    @ReadingConverter
    static class StringAClase implements Converter<String, ClaseFoto> {
        @Override public ClaseFoto convert(String fuente) {
            for (ClaseFoto c : ClaseFoto.values()) {
                if (c.slug().equals(fuente)) return c;
            }
            return null;
        }
    }
}

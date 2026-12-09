package ec.alertabarrio.reportes;

import ec.alertabarrio.reportes.config.ReportesPropiedades;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.scheduling.annotation.EnableScheduling;

/** Servicio de reportes ciudadanos (BACK-002 #5). */
@SpringBootApplication
@EnableConfigurationProperties(ReportesPropiedades.class)
@EnableScheduling
public class ReportesApplication {

    public static void main(String[] args) {
        SpringApplication.run(ReportesApplication.class, args);
    }
}

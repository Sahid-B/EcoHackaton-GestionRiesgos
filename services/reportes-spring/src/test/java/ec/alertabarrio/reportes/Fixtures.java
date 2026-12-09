package ec.alertabarrio.reportes;

import com.google.protobuf.Timestamp;
import ec.alertabarrio.ia.v1.Clase;
import ec.alertabarrio.ia.v1.ClasificarRespuesta;
import ec.alertabarrio.ia.v1.Deteccion;
import ec.alertabarrio.reportes.comun.Fechas;
import ec.alertabarrio.reportes.dominio.Ciudad;
import ec.alertabarrio.reportes.dominio.EstadoReporte;
import ec.alertabarrio.reportes.dominio.FotoGuardada;
import ec.alertabarrio.reportes.dominio.ReporteDocumento;
import ec.alertabarrio.reportes.dominio.TipoRiesgo;
import java.io.ByteArrayOutputStream;
import java.time.Instant;
import java.awt.image.BufferedImage;
import javax.imageio.ImageIO;
import java.io.IOException;

/** Datos de prueba compartidos. */
public final class Fixtures {

    public static final String REPORTE_ID = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
    public static final String USUARIO_ID = "3f1a2b4c-5d6e-4f70-8a91-b2c3d4e5f607";
    public static final Instant CREADO_EN = Instant.parse("2026-12-08T14:35:01.902Z");
    public static final Instant CLASIFICADO_EN = Instant.parse("2026-12-08T14:35:02.418Z");

    private Fixtures() { }

    /** Imagen real: el validador debe poder decodificarla, no solo ver su firma. */
    public static byte[] jpeg() {
        return imagen("jpeg");
    }

    /** PNG real de un píxel. */
    public static byte[] png() {
        return imagen("png");
    }

    private static byte[] imagen(String formato) {
        ByteArrayOutputStream salida = new ByteArrayOutputStream();
        try {
            if (!ImageIO.write(new BufferedImage(1, 1, BufferedImage.TYPE_INT_RGB), formato, salida)) {
                throw new IllegalStateException("No hay codificador " + formato);
            }
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
        return salida.toByteArray();
    }

    /** Un PDF: formato real distinto del que diga el Content-Type. */
    public static byte[] pdf() {
        return "%PDF-1.7\n1 0 obj\n".getBytes(java.nio.charset.StandardCharsets.US_ASCII);
    }

    public static ReporteDocumento reportePendiente() {
        ReporteDocumento r = new ReporteDocumento();
        r.setId(REPORTE_ID);
        r.setUsuarioId(USUARIO_ID);
        r.setCiudad(Ciudad.SANTO_DOMINGO);
        r.setTipoRiesgo(TipoRiesgo.SOCAVON);
        r.setDescripcion("Se abrio un hueco junto a la alcantarilla.");
        r.setLat(-0.253040);
        r.setLon(-79.175290);
        r.setEstado(EstadoReporte.PENDIENTE);
        r.setFoto(new FotoGuardada(REPORTE_ID + ".jpg", "image/jpeg", 1024, "foto.jpg"));
        r.setCreadoEn(CREADO_EN);
        r.setActualizadoEn(CREADO_EN);
        return r;
    }

    /** Respuesta de IA que SI cumple las cuatro condiciones. */
    public static ClasificarRespuesta respuestaConfirmable() {
        return respuesta(Clase.CLASE_HUNDIMIENTO, 0.87f, true, 1);
    }

    public static ClasificarRespuesta respuesta(Clase clase, float confianza,
                                                boolean superaUmbral, int detecciones) {
        ClasificarRespuesta.Builder b = ClasificarRespuesta.newBuilder()
            .setReporteId(REPORTE_ID)
            .setClase(clase)
            .setConfianza(confianza)
            .setSuperaUmbral(superaUmbral)
            .setModelo("yolo-alertabarrio-v1")
            .setClasificadoEn(Timestamp.newBuilder()
                .setSeconds(CLASIFICADO_EN.getEpochSecond())
                .setNanos(CLASIFICADO_EN.getNano())
                .build())
            .setDuracionMs(142);
        for (int i = 0; i < detecciones; i++) {
            b.addDetecciones(Deteccion.newBuilder()
                .setClase(clase)
                .setConfianza(confianza)
                .setCajaX(10).setCajaY(20).setCajaAncho(100).setCajaAlto(80)
                .build());
        }
        return b.build();
    }

    public static String ahoraIso() {
        return Fechas.iso(Fechas.ahora());
    }
}

package ec.alertabarrio.reportes.servicio;

import ec.alertabarrio.ia.v1.FormatoImagen;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.stream.MemoryCacheImageInputStream;

/**
 * Formatos admitidos para la foto de un reporte: solo JPEG y PNG
 * (docs/openapi.yaml, respuesta 415 de POST /reportes).
 *
 * <p>El formato se deduce de los bytes reales, no del `Content-Type` ni de la
 * extension que mande el cliente: las dos cosas las controla quien sube la
 * foto y por tanto no son de fiar.
 */
public enum TipoImagen {

    JPEG("image/jpeg", "jpg", FormatoImagen.FORMATO_IMAGEN_JPEG),
    PNG("image/png", "png", FormatoImagen.FORMATO_IMAGEN_PNG);

    private final String tipoContenido;
    private final String extension;
    private final FormatoImagen formatoProto;

    TipoImagen(String tipoContenido, String extension, FormatoImagen formatoProto) {
        this.tipoContenido = tipoContenido;
        this.extension = extension;
        this.formatoProto = formatoProto;
    }

    public String tipoContenido() { return tipoContenido; }
    public String extension() { return extension; }
    public FormatoImagen formatoProto() { return formatoProto; }

    /**
     * Reconoce el formato por su firma binaria. Devuelve null si los bytes no
     * son un JPEG ni un PNG (incluido el caso de un fichero renombrado).
     */
    public static TipoImagen deBytes(byte[] datos) {
        if (datos == null) return null;

        TipoImagen tipo = porFirma(datos);
        if (tipo == null) return null;
        // Una firma válida no garantiza que exista una imagen. Se decodifica
        // con muestreo para no reservar el mapa completo de una foto grande.
        try (var input = new MemoryCacheImageInputStream(new ByteArrayInputStream(datos))) {
            var lectores = ImageIO.getImageReaders(input);
            if (!lectores.hasNext()) return null;
            ImageReader lector = lectores.next();
            try {
                lector.setInput(input, true, true);
                int ancho = lector.getWidth(0), alto = lector.getHeight(0);
                if (ancho <= 0 || alto <= 0 || (long) ancho * alto > 100_000_000L) return null;
                var parametros = lector.getDefaultReadParam();
                parametros.setSourceSubsampling(Math.max(1, (ancho + 1023) / 1024),
                    Math.max(1, (alto + 1023) / 1024), 0, 0);
                return lector.read(0, parametros) == null ? null : tipo;
            } finally {
                lector.dispose();
            }
        } catch (IOException | RuntimeException e) {
            return null;
        }
    }

    private static TipoImagen porFirma(byte[] datos) {

        // JPEG: SOI (FF D8 FF) al principio y EOI (FF D9) al final.
        if (datos.length >= 4
                && (datos[0] & 0xFF) == 0xFF
                && (datos[1] & 0xFF) == 0xD8
                && (datos[2] & 0xFF) == 0xFF) {
            return JPEG;
        }

        // PNG: 89 50 4E 47 0D 0A 1A 0A
        byte[] firmaPng = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A};
        if (datos.length >= firmaPng.length) {
            boolean coincide = true;
            for (int i = 0; i < firmaPng.length; i++) {
                if (datos[i] != firmaPng[i]) { coincide = false; break; }
            }
            if (coincide) return PNG;
        }

        return null;
    }

    public static TipoImagen deTipoContenido(String valor) {
        if (valor == null) return null;
        if (JPEG.tipoContenido.equalsIgnoreCase(valor)) return JPEG;
        if (PNG.tipoContenido.equalsIgnoreCase(valor)) return PNG;
        return null;
    }
}

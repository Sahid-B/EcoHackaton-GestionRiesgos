package ec.alertabarrio.reportes.servicio;

import ec.alertabarrio.reportes.config.ReportesPropiedades;
import ec.alertabarrio.reportes.dominio.FotoGuardada;
import ec.alertabarrio.reportes.web.CodigoError;
import ec.alertabarrio.reportes.web.ErrorApi;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * Guarda y lee las fotos en el volumen REPORTES_RUTA_FOTOS.
 *
 * <p>Reglas de seguridad:
 * <ul>
 *   <li>El nombre del archivo lo genera el servidor: {reporte_id}.{jpg|png}.
 *       Nunca se usa el nombre ni la ruta que envia el cliente, asi que no hay
 *       forma de escribir fuera del volumen ni de sobrescribir otra foto.</li>
 *   <li>El formato se comprueba sobre los bytes reales (TipoImagen).</li>
 *   <li>La ruta final se normaliza y se verifica que sigue dentro de la carpeta
 *       base, como segunda barrera.</li>
 * </ul>
 */
@Component
public class AlmacenFotos {

    private static final Logger log = LoggerFactory.getLogger(AlmacenFotos.class);

    private final ReportesPropiedades propiedades;
    private final Path base;

    public AlmacenFotos(ReportesPropiedades propiedades) {
        this.propiedades = propiedades;
        this.base = Path.of(propiedades.getRutaFotos()).toAbsolutePath().normalize();
    }

    /** Crea la carpeta de fotos al arrancar, no en la primera peticion. */
    @jakarta.annotation.PostConstruct
    void prepararCarpeta() {
        try {
            Files.createDirectories(base);
            log.info("Fotos de reportes en {}", base);
        } catch (IOException e) {
            throw new UncheckedIOException("No se pudo crear la carpeta de fotos " + base, e);
        }
    }

    /**
     * Valida y guarda la foto. Lanza ErrorApi con el codigo del contrato:
     * 413 foto_demasiado_grande, 415 formato_no_admitido,
     * 400 solicitud_invalida si viene vacia.
     */
    public FotoGuardada guardar(String reporteId, byte[] datos, String nombreOriginalCliente) {
        if (datos == null || datos.length == 0) {
            throw new ErrorApi(CodigoError.SOLICITUD_INVALIDA, "La foto esta vacia.")
                .conCampo("foto", "Es obligatoria y no puede estar vacia.");
        }
        long maximo = propiedades.tamanoMaximoFotoBytes();
        if (datos.length > maximo) {
            throw new ErrorApi(CodigoError.FOTO_DEMASIADO_GRANDE, String.format(
                "La foto pesa %.1f MB y el maximo es %d MB.",
                datos.length / 1048576.0, propiedades.getTamanoMaximoFotoMb()));
        }
        TipoImagen tipo = TipoImagen.deBytes(datos);
        if (tipo == null) {
            throw new ErrorApi(CodigoError.FORMATO_NO_ADMITIDO,
                "Solo se admiten imagenes JPEG o PNG.")
                .conCampo("foto", "El contenido no es un JPEG ni un PNG.");
        }

        String nombreArchivo = reporteId + "." + tipo.extension();
        Path destino = rutaSegura(nombreArchivo);
        try {
            // Se escribe primero un temporal en la misma carpeta y luego se
            // mueve: si el proceso muere a mitad no queda una foto truncada.
            Path temporal = Files.createTempFile(base, reporteId + "-", ".parcial");
            try {
                Files.write(temporal, datos);
                Files.move(temporal, destino,
                    StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            } catch (IOException e) {
                Files.deleteIfExists(temporal);
                throw e;
            }
        } catch (IOException e) {
            throw new UncheckedIOException("No se pudo guardar la foto " + nombreArchivo, e);
        }

        // El nombre original se guarda solo como dato informativo, recortado,
        // y nunca se usa para construir una ruta.
        String nombreOriginal = limpiarNombreInformativo(nombreOriginalCliente);
        return new FotoGuardada(nombreArchivo, tipo.tipoContenido(), datos.length, nombreOriginal);
    }

    /** Devuelve los bytes de la foto, o null si el archivo ya no esta. */
    public byte[] leer(String nombreArchivo) {
        Path ruta = rutaSegura(nombreArchivo);
        if (!Files.isRegularFile(ruta)) return null;
        try {
            return Files.readAllBytes(ruta);
        } catch (IOException e) {
            throw new UncheckedIOException("No se pudo leer la foto " + nombreArchivo, e);
        }
    }

    public void borrar(String nombreArchivo) {
        try {
            Files.deleteIfExists(rutaSegura(nombreArchivo));
        } catch (IOException e) {
            log.warn("No se pudo borrar la foto {}", nombreArchivo, e);
        }
    }

    public Path carpetaBase() { return base; }

    /**
     * Resuelve el nombre dentro de la carpeta base y comprueba que no se sale
     * de ella. Es defensa en profundidad: los nombres los genera el servidor.
     */
    private Path rutaSegura(String nombreArchivo) {
        if (nombreArchivo == null || nombreArchivo.isBlank()) {
            throw new IllegalArgumentException("nombre de archivo vacio");
        }
        Path ruta = base.resolve(nombreArchivo).normalize();
        if (!ruta.startsWith(base)) {
            throw new IllegalArgumentException("ruta de foto fuera del volumen: " + nombreArchivo);
        }
        return ruta;
    }

    private String limpiarNombreInformativo(String valor) {
        if (valor == null) return null;
        String soloNombre = valor.replace("\\", "/");
        int barra = soloNombre.lastIndexOf('/');
        if (barra >= 0) soloNombre = soloNombre.substring(barra + 1);
        soloNombre = soloNombre.replaceAll("[^A-Za-z0-9._-]", "_");
        if (soloNombre.isBlank()) return null;
        return soloNombre.length() > 120 ? soloNombre.substring(0, 120) : soloNombre;
    }
}

package ec.alertabarrio.reportes.servicio;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import ec.alertabarrio.reportes.Fixtures;
import ec.alertabarrio.reportes.config.ReportesPropiedades;
import ec.alertabarrio.reportes.dominio.FotoGuardada;
import ec.alertabarrio.reportes.web.CodigoError;
import ec.alertabarrio.reportes.web.ErrorApi;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** Validacion de archivos y nombres generados por el servidor. */
class AlmacenFotosTest {

    @TempDir
    Path carpeta;

    private AlmacenFotos almacen;

    @BeforeEach
    void preparar() {
        ReportesPropiedades propiedades = new ReportesPropiedades();
        propiedades.setRutaFotos(carpeta.toString());
        propiedades.setTamanoMaximoFotoMb(1);
        almacen = new AlmacenFotos(propiedades);
        almacen.prepararCarpeta();
    }

    @Test
    @DisplayName("el nombre del archivo lo pone el servidor, no el cliente")
    void nombreGeneradoPorElServidor() {
        String id = UUID.randomUUID().toString();

        FotoGuardada foto = almacen.guardar(id, Fixtures.jpeg(), "../../../etc/passwd");

        assertThat(foto.getNombreArchivo()).isEqualTo(id + ".jpg");
        assertThat(foto.getTipoContenido()).isEqualTo("image/jpeg");
        assertThat(carpeta.resolve(id + ".jpg")).exists();
        // El nombre del cliente se guarda saneado y solo como dato informativo.
        assertThat(foto.getNombreOriginal()).isEqualTo("passwd");
    }

    @Test
    @DisplayName("una ruta en el nombre del cliente no escribe fuera del volumen")
    void nombreDelClienteNoEscapaDelVolumen() throws IOException {
        Path fuera = carpeta.getParent().resolve("escapada.jpg");
        Files.deleteIfExists(fuera);
        String id = UUID.randomUUID().toString();

        almacen.guardar(id, Fixtures.png(), "..\\escapada.jpg");

        assertThat(fuera).doesNotExist();
        assertThat(carpeta.resolve(id + ".png")).exists();
    }

    @Test
    @DisplayName("un PDF con nombre .jpg se rechaza con 415 formato_no_admitido")
    void rechazaFormatoRealNoAdmitido() {
        assertThatThrownBy(() -> almacen.guardar(UUID.randomUUID().toString(), Fixtures.pdf(), "foto.jpg"))
            .isInstanceOf(ErrorApi.class)
            .extracting(e -> ((ErrorApi) e).codigo())
            .isEqualTo(CodigoError.FORMATO_NO_ADMITIDO);
    }

    @Test
    @DisplayName("una foto mayor que el maximo se rechaza con 413")
    void rechazaFotoDemasiadoGrande() {
        byte[] grande = new byte[2 * 1024 * 1024];
        byte[] jpeg = Fixtures.jpeg();
        System.arraycopy(jpeg, 0, grande, 0, jpeg.length);

        assertThatThrownBy(() -> almacen.guardar(UUID.randomUUID().toString(), grande, "grande.jpg"))
            .isInstanceOf(ErrorApi.class)
            .extracting(e -> ((ErrorApi) e).codigo())
            .isEqualTo(CodigoError.FOTO_DEMASIADO_GRANDE);
    }

    @Test
    @DisplayName("una foto vacia se rechaza con 400")
    void rechazaFotoVacia() {
        assertThatThrownBy(() -> almacen.guardar(UUID.randomUUID().toString(), new byte[0], "v.jpg"))
            .isInstanceOf(ErrorApi.class)
            .extracting(e -> ((ErrorApi) e).codigo())
            .isEqualTo(CodigoError.SOLICITUD_INVALIDA);
    }

    @Test
    @DisplayName("se lee de vuelta exactamente lo que se guardo")
    void leeLoGuardado() {
        String id = UUID.randomUUID().toString();
        byte[] original = Fixtures.png();

        FotoGuardada foto = almacen.guardar(id, original, "x.png");

        assertThat(almacen.leer(foto.getNombreArchivo())).isEqualTo(original);
        assertThat(foto.getTamanoBytes()).isEqualTo(original.length);
    }

    @Test
    @DisplayName("leer una foto que no existe devuelve null, no una excepcion")
    void leerInexistenteDevuelveNull() {
        assertThat(almacen.leer(UUID.randomUUID() + ".jpg")).isNull();
    }

    @Test
    @DisplayName("no quedan archivos .parcial tras guardar")
    void noDejaTemporales() throws IOException {
        almacen.guardar(UUID.randomUUID().toString(), Fixtures.jpeg(), "a.jpg");

        try (var flujo = Files.list(carpeta)) {
            assertThat(flujo.map(p -> p.getFileName().toString()))
                .noneMatch(nombre -> nombre.endsWith(".parcial"));
        }
    }
}

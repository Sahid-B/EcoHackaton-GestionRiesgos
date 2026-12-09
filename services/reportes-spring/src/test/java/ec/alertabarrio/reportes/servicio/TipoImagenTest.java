package ec.alertabarrio.reportes.servicio;

import static org.assertj.core.api.Assertions.assertThat;

import ec.alertabarrio.reportes.Fixtures;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** El formato se deduce de los bytes, nunca del Content-Type del cliente. */
class TipoImagenTest {

    @Test
    void reconoceJpeg() {
        assertThat(TipoImagen.deBytes(Fixtures.jpeg())).isEqualTo(TipoImagen.JPEG);
    }

    @Test
    void reconocePng() {
        assertThat(TipoImagen.deBytes(Fixtures.png())).isEqualTo(TipoImagen.PNG);
    }

    @Test
    @DisplayName("no acepta GIF, WEBP, PDF ni basura")
    void rechazaOtrosFormatos() {
        assertThat(TipoImagen.deBytes(Fixtures.pdf())).isNull();
        assertThat(TipoImagen.deBytes("GIF89a".getBytes())).isNull();
        assertThat(TipoImagen.deBytes("RIFF____WEBPVP8 ".getBytes())).isNull();
        assertThat(TipoImagen.deBytes(new byte[] {1, 2, 3, 4, 5, 6, 7, 8, 9})).isNull();
        assertThat(TipoImagen.deBytes(new byte[0])).isNull();
        assertThat(TipoImagen.deBytes(null)).isNull();
    }

    @Test
    @DisplayName("un PNG al que se le cambia un byte de la firma deja de valer")
    void firmaPngExacta() {
        byte[] png = Fixtures.png();
        png[3] = 'X';

        assertThat(TipoImagen.deBytes(png)).isNull();
    }

    @Test
    void rechazaFirmaSinImagenDecodificable() {
        assertThat(TipoImagen.deBytes(new byte[] {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, 0})).isNull();
        assertThat(TipoImagen.deBytes(new byte[] {(byte) 0x89, 'P', 'N', 'G', 13, 10, 26, 10})).isNull();
    }
}

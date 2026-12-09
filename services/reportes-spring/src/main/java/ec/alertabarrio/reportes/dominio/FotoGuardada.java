package ec.alertabarrio.reportes.dominio;

/**
 * Foto ya guardada en el volumen.
 *
 * <p>`nombreArchivo` lo genera siempre el servidor ({reporte_id}.jpg|png).
 * `nombreOriginal` se guarda solo como dato informativo del cliente y NUNCA
 * se usa para construir una ruta.
 */
public class FotoGuardada {

    private String nombreArchivo;
    private String tipoContenido;
    private long tamanoBytes;
    private String nombreOriginal;

    public FotoGuardada() { }

    public FotoGuardada(String nombreArchivo, String tipoContenido, long tamanoBytes, String nombreOriginal) {
        this.nombreArchivo = nombreArchivo;
        this.tipoContenido = tipoContenido;
        this.tamanoBytes = tamanoBytes;
        this.nombreOriginal = nombreOriginal;
    }

    public String getNombreArchivo() { return nombreArchivo; }
    public void setNombreArchivo(String v) { this.nombreArchivo = v; }
    public String getTipoContenido() { return tipoContenido; }
    public void setTipoContenido(String v) { this.tipoContenido = v; }
    public long getTamanoBytes() { return tamanoBytes; }
    public void setTamanoBytes(long v) { this.tamanoBytes = v; }
    public String getNombreOriginal() { return nombreOriginal; }
    public void setNombreOriginal(String v) { this.nombreOriginal = v; }
}

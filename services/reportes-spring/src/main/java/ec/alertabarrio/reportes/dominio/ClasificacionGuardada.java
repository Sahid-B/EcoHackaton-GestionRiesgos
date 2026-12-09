package ec.alertabarrio.reportes.dominio;

import java.time.Instant;

/**
 * Resultado de la IA, solo presente cuando el reporte quedo confirmado.
 * `clase` nunca es `otro` (docs/eventos.md §4).
 */
public class ClasificacionGuardada {

    private ClaseFoto clase;
    private double confianza;
    private String modelo;
    private Instant clasificadoEn;

    public ClasificacionGuardada() { }

    public ClasificacionGuardada(ClaseFoto clase, double confianza, String modelo, Instant clasificadoEn) {
        this.clase = clase;
        this.confianza = confianza;
        this.modelo = modelo;
        this.clasificadoEn = clasificadoEn;
    }

    public ClaseFoto getClase() { return clase; }
    public void setClase(ClaseFoto clase) { this.clase = clase; }
    public double getConfianza() { return confianza; }
    public void setConfianza(double confianza) { this.confianza = confianza; }
    public String getModelo() { return modelo; }
    public void setModelo(String modelo) { this.modelo = modelo; }
    public Instant getClasificadoEn() { return clasificadoEn; }
    public void setClasificadoEn(Instant v) { this.clasificadoEn = v; }
}

package ec.alertabarrio.reportes.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** Configuracion del servicio. Todo llega por variables de entorno. */
@ConfigurationProperties(prefix = "reportes")
public class ReportesPropiedades {

    /** Carpeta donde se guardan las fotos (volumen REPORTES_RUTA_FOTOS). */
    private String rutaFotos = "./datos/fotos";
    private int tamanoMaximoFotoMb = 8;
    private String prefijoPublico = "/api";
    private String version = "1.0.0";
    private Ia ia = new Ia();
    private Eventos eventos = new Eventos();

    public static class Ia {
        private String destino = "localhost:50051";
        private long timeoutMs = 3000;
        private double confianzaMinima = 0.55;
        private int tamanoMaximoMensajeMb = 8;

        public String getDestino() { return destino; }
        public void setDestino(String destino) { this.destino = destino; }
        public long getTimeoutMs() { return timeoutMs; }
        public void setTimeoutMs(long timeoutMs) { this.timeoutMs = timeoutMs; }
        public double getConfianzaMinima() { return confianzaMinima; }
        public void setConfianzaMinima(double confianzaMinima) { this.confianzaMinima = confianzaMinima; }
        public int getTamanoMaximoMensajeMb() { return tamanoMaximoMensajeMb; }
        public void setTamanoMaximoMensajeMb(int v) { this.tamanoMaximoMensajeMb = v; }
    }

    public static class Eventos {
        private String exchange = "alertabarrio.eventos";
        private String routingKeyReporteConfirmado = "riesgo.reporte_confirmado";
        private long reintentoMs = 15000;
        private long confirmacionTimeoutMs = 5000;

        public String getExchange() { return exchange; }
        public void setExchange(String exchange) { this.exchange = exchange; }
        public String getRoutingKeyReporteConfirmado() { return routingKeyReporteConfirmado; }
        public void setRoutingKeyReporteConfirmado(String v) { this.routingKeyReporteConfirmado = v; }
        public long getReintentoMs() { return reintentoMs; }
        public void setReintentoMs(long reintentoMs) { this.reintentoMs = reintentoMs; }
        public long getConfirmacionTimeoutMs() { return confirmacionTimeoutMs; }
        public void setConfirmacionTimeoutMs(long v) { this.confirmacionTimeoutMs = v; }
    }

    /** Tamano maximo de la foto en bytes. */
    public long tamanoMaximoFotoBytes() {
        return (long) tamanoMaximoFotoMb * 1024L * 1024L;
    }

    public String getRutaFotos() { return rutaFotos; }
    public void setRutaFotos(String rutaFotos) { this.rutaFotos = rutaFotos; }
    public int getTamanoMaximoFotoMb() { return tamanoMaximoFotoMb; }
    public void setTamanoMaximoFotoMb(int v) { this.tamanoMaximoFotoMb = v; }
    public String getPrefijoPublico() { return prefijoPublico; }
    public void setPrefijoPublico(String prefijoPublico) { this.prefijoPublico = prefijoPublico; }
    public String getVersion() { return version; }
    public void setVersion(String version) { this.version = version; }
    public Ia getIa() { return ia; }
    public void setIa(Ia ia) { this.ia = ia; }
    public Eventos getEventos() { return eventos; }
    public void setEventos(Eventos eventos) { this.eventos = eventos; }
}

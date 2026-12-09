package ec.alertabarrio.reportes.dominio;

import java.time.Instant;
/**
 * Bandeja de salida de un evento que todavia no se confirmo en RabbitMQ.
 *
 * <p>`eventoId` es estable: el reintento publica el mismo `evento_id`, de modo
 * que un consumidor idempotente (regla 1 de docs/eventos.md §2) descarta el
 * duplicado si el primer envio si habia llegado.
 */
public class EventoPendiente {

    private String eventoId;
    private String tipo;
    private String routingKey;
    /**
     * Sobre completo ya serializado, tal cual se publica. Se guarda como texto
     * para que el reintento envie exactamente los mismos bytes que el primer
     * intento, sin volver a pasar por Jackson.
     */
    private String sobreJson;
    private int intentos;
    private String ultimoError;
    private Instant creadoEn;
    private Instant ultimoIntentoEn;

    public EventoPendiente() { }

    public EventoPendiente(String eventoId, String tipo, String routingKey, String sobreJson, Instant creadoEn) {
        this.eventoId = eventoId;
        this.tipo = tipo;
        this.routingKey = routingKey;
        this.sobreJson = sobreJson;
        this.creadoEn = creadoEn;
        this.intentos = 0;
    }

    public String getEventoId() { return eventoId; }
    public void setEventoId(String eventoId) { this.eventoId = eventoId; }
    public String getTipo() { return tipo; }
    public void setTipo(String tipo) { this.tipo = tipo; }
    public String getRoutingKey() { return routingKey; }
    public void setRoutingKey(String routingKey) { this.routingKey = routingKey; }
    public String getSobreJson() { return sobreJson; }
    public void setSobreJson(String sobreJson) { this.sobreJson = sobreJson; }
    public int getIntentos() { return intentos; }
    public void setIntentos(int intentos) { this.intentos = intentos; }
    public String getUltimoError() { return ultimoError; }
    public void setUltimoError(String ultimoError) { this.ultimoError = ultimoError; }
    public Instant getCreadoEn() { return creadoEn; }
    public void setCreadoEn(Instant creadoEn) { this.creadoEn = creadoEn; }
    public Instant getUltimoIntentoEn() { return ultimoIntentoEn; }
    public void setUltimoIntentoEn(Instant v) { this.ultimoIntentoEn = v; }
}

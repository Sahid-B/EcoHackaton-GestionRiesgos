package ec.alertabarrio.gateway;

import java.net.URI;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties("gateway")
public class GatewayPropiedades {
    private String jwtSecreto;
    private String jwtEmisor;
    private String jwtAudiencia;
    private List<String> corsOrigenes = List.of();
    private URI usuarios;
    private URI riesgo;
    private URI reportes;
    private URI alertas;
    private URI monitoreo = URI.create("http://monitoreo-python:8001");
    private URI cuantico = URI.create("http://localhost:8010");

    public String getJwtSecreto() { return jwtSecreto; }
    public void setJwtSecreto(String v) { jwtSecreto = v; }
    public String getJwtEmisor() { return jwtEmisor; }
    public void setJwtEmisor(String v) { jwtEmisor = v; }
    public String getJwtAudiencia() { return jwtAudiencia; }
    public void setJwtAudiencia(String v) { jwtAudiencia = v; }
    public List<String> getCorsOrigenes() { return corsOrigenes; }
    public void setCorsOrigenes(List<String> v) { corsOrigenes = v; }
    public URI getUsuarios() { return usuarios; }
    public void setUsuarios(URI v) { usuarios = v; }
    public URI getRiesgo() { return riesgo; }
    public void setRiesgo(URI v) { riesgo = v; }
    public URI getReportes() { return reportes; }
    public void setReportes(URI v) { reportes = v; }
    public URI getMonitoreo() { return monitoreo; }
    public URI getCuantico() { return cuantico; }
    public void setCuantico(URI v) { cuantico = v; }
    public void setMonitoreo(URI v) { monitoreo = v; }
    public URI getAlertas() { return alertas; }
    public void setAlertas(URI v) { alertas = v; }
}

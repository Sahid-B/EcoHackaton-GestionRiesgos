package ec.alertabarrio.reportes.web;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import ec.alertabarrio.reportes.Fixtures;
import ec.alertabarrio.reportes.config.ReportesPropiedades;
import ec.alertabarrio.reportes.repositorio.ReporteConsultas;
import ec.alertabarrio.reportes.servicio.IncidentesServicio;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import java.util.List;
@WebMvcTest(IncidentesControlador.class)
@Import({ManejadorErrores.class,IncidentesControladorTest.Configuracion.class})
class IncidentesControladorTest {
 @TestConfiguration static class Configuracion { @Bean ReportesPropiedades propiedades(){return new ReportesPropiedades();} }
 @Autowired MockMvc mvc;
 @MockitoBean IncidentesServicio servicio;
 @Test void lista_publica_incluye_antiguos_sin_exponer_usuario() throws Exception {
  when(servicio.listar(any(),anyInt(),anyBoolean())).thenReturn(new ReporteConsultas.Pagina(List.of(Fixtures.reportePendiente()),1,100,1));
  when(servicio.referenciasGestionadas(any())).thenReturn(List.of());
  mvc.perform(get("/reportes/incidentes").param("ciudad","santo-domingo")).andExpect(status().isOk())
   .andExpect(jsonPath("$.items[0].usuario_id").doesNotExist()).andExpect(jsonPath("$.items[0].observado_en").isEmpty())
   .andExpect(jsonPath("$.items[0].verificacion").value("pendiente"));
 }
 @Test void ciudadano_no_puede_revisar_ni_importar() throws Exception {
  for(String metodo:List.of("seguimiento","fuente")) {
   var req=metodo.equals("seguimiento")?patch("/reportes/"+Fixtures.REPORTE_ID+"/seguimiento"):post("/reportes/incidentes");
   mvc.perform(req.header("X-Usuario-Id",Fixtures.USUARIO_ID).header("X-Usuario-Rol","ciudadano")
    .contentType("application/json").content("{}")).andExpect(status().isForbidden());
  }
  verifyNoInteractions(servicio);
 }
}

package ec.alertabarrio.reportes.repositorio;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import ec.alertabarrio.reportes.dominio.*;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Query;
import java.util.List;
class IncidentesConsultasTest {
 @Test void filtro_no_excluye_incidentes_por_antiguedad_y_pagina_antes_de_limitar() {
  var mongo=mock(MongoTemplate.class);when(mongo.find(any(Query.class),eq(ReporteDocumento.class))).thenReturn(List.of());
  var consultas=new ReporteConsultas(mongo);consultas.incidentes(Ciudad.SANTO_DOMINGO,2,false);
  var q=ArgumentCaptor.forClass(Query.class);verify(mongo).find(q.capture(),eq(ReporteDocumento.class));
  assertThat(q.getValue().getQueryObject().toJson()).contains("resuelto","descartado").doesNotContain("creado_en","$gte");
  assertThat(q.getValue().getSkip()).isEqualTo(100);assertThat(q.getValue().getLimit()).isEqualTo(100);
 }
}

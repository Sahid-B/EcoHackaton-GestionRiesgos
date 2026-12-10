import unittest
from datetime import datetime, timezone, timedelta
from unittest.mock import Mock
from fastapi.testclient import TestClient
from monitoreo.app import crear_app
from monitoreo.dominio import Medicion, crear_pronostico, crear_evento
from monitoreo.servicio import Servicio

class PronosticoTest(unittest.TestCase):
    def setUp(self):
        self.ahora=datetime.now(timezone.utc).replace(minute=0,second=0,microsecond=0)
        self.m=Medicion(ciudad='guayaquil',medido_en=self.ahora,lluvia_mm_1h=0,lluvia_mm_24h=0,lluvia_pronostico_mm_24h=100)
    def test_pronostico_no_inventa_riesgo_medido(self):
        self.assertIsNone(crear_evento(self.m,self.ahora))
        e=crear_pronostico(self.m,self.ahora)
        self.assertEqual(e['tipo'],'pronostico_lluvia')
        self.assertEqual(e['datos']['alcance'],'ciudad')
        self.assertNotIn('zona_id',e['datos'])
    def test_no_emite_datos_vencidos_futuros_o_incompletos(self):
        self.assertIsNone(crear_pronostico(self.m,self.ahora+timedelta(hours=3)))
        self.assertIsNone(crear_pronostico(self.m,self.ahora-timedelta(seconds=1)))
        self.assertIsNone(crear_pronostico(self.m.model_copy(update={'lluvia_pronostico_mm_24h':None}),self.ahora))
        self.assertIsNone(crear_pronostico(self.m.model_copy(update={'lluvia_pronostico_mm_24h':79}),self.ahora))
    def test_outbox_reserva_bloque_seis_horas(self):
        repo=Mock(); repo.eval.return_value=1
        s=Servicio(repo,Mock()); self.assertIsNotNone(s.registrar_pronostico(self.m,self.ahora))
        args=repo.eval.call_args.args
        self.assertIn('pronostico:guayaquil:',args[2]);self.assertEqual(args[-1],21600)
        repo.eval.return_value=0
        self.assertIsNone(s.registrar_pronostico(self.m,self.ahora))
    def test_endpoint_valida_cobertura_y_vigencia(self):
        s=Mock();s.redis.get.return_value=self.m.model_dump_json()
        cliente=TestClient(crear_app(servicio=s,programar=False))
        r=cliente.get('/pronosticos/guayaquil');self.assertEqual(r.status_code,200)
        self.assertTrue(r.json()['aviso_preventivo'])
        self.assertEqual(cliente.get('/pronosticos/desconocida').status_code,422)
        s.redis.get.return_value=self.m.model_copy(update={'medido_en':self.ahora-timedelta(hours=4)}).model_dump_json()
        self.assertEqual(cliente.get('/pronosticos/guayaquil').status_code,503)
if __name__=='__main__':unittest.main()

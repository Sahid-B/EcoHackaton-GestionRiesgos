from datetime import datetime, timedelta, timezone
from unittest.mock import Mock
import httpx
import pytest
from fastapi.testclient import TestClient
from monitoreo.app import crear_app
from monitoreo.tiempo_actual import TiempoActual, leer_tiempo_actual

AHORA = datetime(2026,12,10,22,tzinfo=timezone.utc)

def respuesta(**cambios):
    actual=dict(time=int(AHORA.timestamp()),interval=900,precipitation=0.8,cloud_cover=95,weather_code=61)
    actual.update(cambios)
    return {'current_units':{'precipitation':'mm','cloud_cover':'%'},'current':actual}

def leer(cuerpo):
    with httpx.Client(transport=httpx.MockTransport(lambda r:httpx.Response(200,json=cuerpo))) as c:
        return leer_tiempo_actual(c,'https://ejemplo.test','santo-domingo',AHORA)

def test_no_confunde_acumulado_con_lluvia_actual():
    dato=leer(respuesta())
    assert dato.precipitacion_mm==0.8 and dato.intervalo_s==900
    assert dato.publico()['datos_modelados'] is True
    assert 'no delimita' in dato.publico()['alcance']

@pytest.mark.parametrize('campo,valor',[('precipitation',None),('cloud_cover',None),('weather_code',False),('interval',0),('time',float('inf'))])
def test_no_inventa_datos_ausentes(campo,valor):
    if valor==float('inf'):
        # JSON no admite infinito: se comprueba también a nivel del modelo.
        with pytest.raises(ValueError): TiempoActual(ciudad='guayaquil',lat=0,lon=-79,medido_en=AHORA,consultado_en=AHORA,intervalo_s=900,precipitacion_mm=valor,nubosidad_porcentaje=0,codigo_tiempo=0)
    else:
        with pytest.raises(ValueError): leer(respuesta(**{campo:valor}))

def test_no_usa_caducados_futuros_o_unidades_distintas():
    with pytest.raises(ValueError): leer(respuesta(time=int((AHORA-timedelta(minutes=30)).timestamp())))
    with pytest.raises(ValueError): leer(respuesta(time=int((AHORA+timedelta(minutes=6)).timestamp())))
    r=respuesta();r['current_units']['precipitation']='inch'
    with pytest.raises(ValueError): leer(r)

def test_endpoint_no_devuelve_lluvia_de_otra_ciudad_o_caducada():
    dato=leer(respuesta()); ahora=datetime.now(timezone.utc)
    dato=dato.model_copy(update={'medido_en':ahora,'consultado_en':ahora})
    servicio=Mock(); servicio.redis.get.return_value=dato.model_dump_json()
    with TestClient(crear_app(servicio=servicio,programar=False)) as c:
        assert c.get('/tiempo-actual/santo-domingo').status_code==200
        assert c.get('/tiempo-actual/guayaquil').status_code==503
        assert c.get('/tiempo-actual/quito').status_code==422
        servicio.redis.get.return_value=None
        assert c.get('/tiempo-actual/santo-domingo').status_code==503
        servicio.redis.get.return_value=dato.model_copy(update={'medido_en':ahora-timedelta(hours=1)}).model_dump_json()
        assert c.get('/tiempo-actual/santo-domingo').status_code==503

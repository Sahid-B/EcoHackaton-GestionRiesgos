from datetime import datetime,timedelta,timezone
from unittest.mock import Mock
import httpx
import pytest
from monitoreo.estaciones import catalogo_cercano,lluvia_horaria,lectura_publica,consultar_estaciones

AHORA=datetime(2026,12,10,23,tzinfo=timezone.utc)
def test_catalogo_respeta_radio_y_no_inventa_transmision():
    datos=[dict(id_estacion=1,codigo='M1',latitud='-.25304',longitud='-79.17529',estado_transmision='NO TRANSMITIENDO'),dict(id_estacion=2,codigo='M2',latitud='0',longitud='-78',estado_transmision='TRANSMITIENDO')]
    r=catalogo_cercano(datos,'santo-domingo',AHORA)
    assert len(r)==1 and r[0]['mediciones']==[] and r[0]['estado_transmision']=='NO TRANSMITIENDO'

def serie(valor=.4,fecha='2026-12-10T17:00:00-05:00',ident=1):
    return [{'name':'PRECIPITACION ACUMULADA HORARIA','timer':'h','data':[{'id_estacion':ident,'fecha':fecha,'valor':valor}]}]

def test_lluvia_observada_conserva_unidad_fecha_y_periodo():
    r=lluvia_horaria(serie(),1,AHORA)
    assert r['valor']==.4 and r['unidad']=='mm' and r['reciente']
    assert r['observado_en']=='2026-12-10T22:00:00.000Z'

@pytest.mark.parametrize('valor',[None,True,-1,float('inf'),'sin dato'])
def test_lecturas_invalidas_no_se_convierten_en_cero(valor):
    assert lluvia_horaria(serie(valor),1,AHORA) is None

def test_no_mezcla_diario_con_horario_ni_otra_estacion():
    d=serie();d[0]['timer']='d'
    assert lluvia_horaria(d,1,AHORA) is None
    assert lluvia_horaria(serie(ident=2),1,AHORA) is None
    assert lluvia_horaria(serie(fecha='2026-12-11T17:00:00-05:00'),1,AHORA) is None
    assert lluvia_horaria(serie(fecha='2026-12-10T13:00:00-05:00'),1,AHORA)['reciente'] is False

def test_caduca_consulta_y_recalcula_edad_de_lectura():
    r={'consultado_en':AHORA.isoformat(),'estaciones':[{'mediciones':[lluvia_horaria(serie(),1,AHORA)]}]}
    assert lectura_publica(r,AHORA+timedelta(minutes=30))['estaciones'][0]['mediciones'][0]['reciente'] is True
    with pytest.raises(ValueError):lectura_publica(r,AHORA+timedelta(minutes=31))

def test_no_hace_peticion_de_medicion_a_estacion_sin_transmision():
    respuestas=[dict(id_estacion=1,codigo='M1',latitud='-.25304',longitud='-79.17529',estado_transmision='NO TRANSMITIENDO')]
    c=Mock();c.get.return_value.json.return_value=respuestas
    cache=Mock();cache.get.return_value=None
    r=consultar_estaciones(c,cache,'santo-domingo',AHORA)
    c.post.assert_not_called()
    assert r['estaciones'][0]['mediciones']==[]


def test_nivel_observado_no_es_profundidad_de_inundacion_y_no_usa_maximos():
    from monitoreo.estaciones import nivel_estacion
    d=[{'id_estacion':1,'nemonico':'014101601h','data':[{'fecha_toma_dato':'2026-12-10T22:00:00Z','valor':5.99}]}]
    m=nivel_estacion(d,1,'014101601h','m',AHORA)
    assert m['tipo']=='nivel_agua' and m['valor']==5.99 and 'no es profundidad' in m['periodo']
    assert nivel_estacion(d,1,'014100101h','m',AHORA) is None
    assert nivel_estacion(d,2,'014101601h','m',AHORA) is None
    d[0]['data'][0]['valor']=None
    assert nivel_estacion(d,1,'014101601h','m',AHORA) is None

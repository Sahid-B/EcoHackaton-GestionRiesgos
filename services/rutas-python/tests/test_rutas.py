import json

import networkx as nx
import pytest
from fastapi.testclient import TestClient

from rutas.app import app
from rutas.calculo import SinRuta, calcular

VACIO = {'type': 'FeatureCollection', 'features': []}
ORIGEN, DESTINO = {'lat': 0, 'lon': -79}, {'lat': 0, 'lon': -78.998}


@pytest.fixture
def archivo(tmp_path):
    red = nx.MultiDiGraph(crs='EPSG:4326', network_type='walk', descargado_en='2026-12-09T12:00:00.000Z')
    for n, (x, y) in enumerate([(-79, 0), (-78.999, 0), (-78.998, 0), (-79, .001), (-78.998, .001)]):
        red.add_node(n, x=x, y=y)
    for u, v in [(0, 1), (1, 2), (0, 3), (3, 4), (4, 2)]:
        red.add_edge(u, v)
    ruta = tmp_path / 'red_guayaquil.graphml'
    nx.write_graphml(red, ruta)
    return ruta


def test_recorrido_distancia_tiempo_y_lon_lat(archivo):
    r = calcular(archivo, ORIGEN, DESTINO, VACIO, [])
    assert r['geometry']['type'] == 'LineString'
    assert r['geometry']['coordinates'] == [(-79, 0), (-78.999, 0), (-78.998, 0)]
    p = r['properties']
    assert 220 <= p['distancia_m'] <= 224
    assert p['tiempo_estimado_min'] == 3
    assert p['tramos_evitados'] == 0
    assert 'no verificada' in p['advertencia']


def test_desvia_por_bloqueo_y_respeta_sentido(archivo):
    r = calcular(archivo, ORIGEN, DESTINO, VACIO, [{'lat': 0, 'lon': -78.999}])
    assert (-79, .001) in r['geometry']['coordinates']
    assert r['properties']['tramos_evitados'] == 2
    with pytest.raises(SinRuta):
        calcular(archivo, DESTINO, ORIGEN, VACIO, [])


def test_excluye_poligono_rojo_y_accesos(archivo):
    zonas = {'features': [{'geometry': {'type': 'Polygon', 'coordinates': [[[-78.9992, -.0001], [-78.9988, -.0001], [-78.9988, .0001], [-78.9992, .0001], [-78.9992, -.0001]]]}}]}
    r = calcular(archivo, ORIGEN, DESTINO, zonas, [])
    assert r['properties']['tramos_evitados'] == 2
    with pytest.raises(SinRuta, match='acceso'):
        calcular(archivo, ORIGEN, DESTINO, VACIO, [ORIGEN])


def test_no_hay_ruta_con_todos_los_pasos_bloqueados(archivo):
    with pytest.raises(SinRuta):
        calcular(archivo, ORIGEN, DESTINO, VACIO, [{'lat': 0, 'lon': -78.999}, {'lat': .001, 'lon': -78.999}])


def test_sin_red_y_punto_lejano(archivo):
    with pytest.raises(SinRuta):
        calcular(archivo.parent / 'ausente.graphml', ORIGEN, DESTINO, VACIO, [])
    with pytest.raises(SinRuta, match='100 m'):
        calcular(archivo, {'lat': .1, 'lon': -79}, DESTINO, VACIO, [])


def test_conserva_curvas_y_aristas_paralelas(archivo):
    red = nx.read_graphml(archivo, node_type=int, force_multigraph=True)
    red[0][1][0]['geometry'] = 'LINESTRING (-79 0, -78.9995 0.0004, -78.999 0)'
    red.add_edge(0, 1, geometry='LINESTRING (-79 0, -78.999 0)')
    nx.write_graphml(red, archivo)
    r = calcular(archivo, ORIGEN, DESTINO, VACIO, [{'lat': .0004, 'lon': -78.9995}])
    assert r['properties']['tramos_evitados'] == 1
    assert (-78.9995, .0004) not in r['geometry']['coordinates']


def test_contrato_http_y_errores_sin_rutas_internas(archivo, monkeypatch):
    monkeypatch.setenv('REDES_RUTA', str(archivo.parent))
    cliente = TestClient(app)
    peticion = {'ciudad': 'guayaquil', 'origen': ORIGEN, 'destino': DESTINO, 'zonas_rojas': VACIO, 'bloqueos': []}
    respuesta = cliente.post('/ruta', json=peticion)
    assert respuesta.status_code == 200
    assert respuesta.headers['content-type'].startswith('application/geo+json')
    peticion['ciudad'] = '../../archivo'
    respuesta = cliente.post('/ruta', json=peticion)
    assert respuesta.status_code == 422
    assert respuesta.headers['content-type'].startswith('application/problem+json')
    assert 'traceback' not in json.dumps(respuesta.json()).lower()
    peticion['ciudad'] = 'babahoyo'
    assert cliente.post('/ruta', json=peticion).status_code == 422

import json
from math import asin, cos, radians, sin, sqrt
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from cuantico.app import app
from cuantico.geografia import catalogo, datos_ciudad
from cuantico.modelo import Escenario, analizar, evaluar, preparar


def metros(a, b):
    lat1, lat2 = radians(a[1]), radians(b[1])
    h = sin((lat2 - lat1) / 2) ** 2 + cos(lat1) * cos(lat2) * sin(radians(b[0] - a[0]) / 2) ** 2
    return 6371008.8 * 2 * asin(sqrt(min(1, h)))


@pytest.mark.parametrize('ciudad', ['guayaquil', 'santo-domingo', 'esmeraldas', 'san-vicente', 'babahoyo'])
def test_catalogo_consistente_con_geometrias_y_evidencia(ciudad):
    d, huella = catalogo()
    c = d['ciudades'][ciudad]
    assert len(c['barrios']) == 3 and len(c['refugios']) == 2
    assert len(c['rutas']) == 6
    for r in c['rutas']:
        assert r['perfil'] == 'foot'
        puntos = r['geometry']['coordinates']
        assert r['geometry']['type'] == 'LineString' and len(puntos) > 2
        assert all(-81.2 <= p[0] <= -75 and -5.2 <= p[1] <= 1.5 for p in puntos)
        longitud = sum(metros(a, b) for a, b in zip(puntos, puntos[1:]))
        assert abs(longitud - r['distancia_m']) < max(20, r['distancia_m'] * 0.025)
        for k, p in enumerate([c['barrios'][r['barrio']], c['refugios'][r['refugio']]]):
            extremo = puntos[0 if k == 0 else -1]
            assert metros(extremo, r['extremos_red'][k]) < 2
            assert abs(metros([p['lon'], p['lat']], extremo) - r['accesos_m'][k]) < 4
            assert r['accesos_m'][k] <= (300 if k == 0 else 150)
    raiz = Path(__file__).resolve().parents[3]
    guardada = json.loads((raiz / 'docs/evidencias/cuantico-territorio-simulador.json').read_text(encoding='utf-8'))[ciudad]
    assert guardada['origen'] == 'simulador_local'
    assert guardada['datos']['sha256_catalogo'] == huella
    assert guardada['datos'] == datos_ciudad(ciudad)
    assert guardada['cuantica']['valida']
    assert guardada['cuantica']['costo_persona_m'] == guardada['clasica']['costo_persona_m']
    assert sum(guardada['conteos'].values()) == 1024


def test_optimiza_distancias_reales_en_vez_de_reetiquetar_ejemplo():
    s = Escenario(ciudad='babahoyo', capacidad_a=60, capacidad_b=60)
    d = datos_ciudad(s.ciudad)
    factibles = [evaluar(i, s) for i in range(8) if evaluar(i, s)['valida']]
    mejor = min(factibles, key=lambda x: x['costo_persona_m'])
    assert mejor['costo_persona_m'] != 42750
    assert [a['barrio'] for a in mejor['asignacion']] == d['barrios']
    assert all(a['refugio'] in d['refugios'] for a in mejor['asignacion'])
    assert mejor['ocupacion'] in ([40, 60], [60, 40])


def test_analiza_con_datos_enviados_aunque_cambie_catalogo(monkeypatch):
    from cuantico import modelo
    _, detalle = preparar(Escenario(ciudad='guayaquil', capacidad_a=60, capacidad_b=60))
    original = evaluar(6, Escenario(ciudad='guayaquil', capacidad_a=60, capacidad_b=60))
    monkeypatch.setattr(modelo, 'datos_escenario', lambda _: pytest.fail('No releer el catálogo al analizar un trabajo anterior'))
    resultado = analizar({'110': 1024}, detalle)
    assert resultado['cuantica']['asignacion'] == original['asignacion']
    assert resultado['datos'] == detalle['datos']


def test_api_rechaza_ciudades_ajenas_sin_llamadas_ibm():
    with TestClient(app) as cliente:
        assert cliente.post('/laboratorio-api/simulaciones', json={'ciudad': 'quito'}).status_code == 422
        assert cliente.post('/laboratorio-api/simulaciones', json={'ciudad': 'esmeraldas', 'capacidad_a': 0, 'capacidad_b': 0}).status_code == 422


def test_huella_se_conserva_entre_windows_y_linux(tmp_path, monkeypatch):
    from cuantico import geografia
    archivo = tmp_path / 'catalogo_geografico.json'
    monkeypatch.setattr(geografia, 'Path', lambda _: tmp_path / 'geografia.py')
    try:
        archivo.write_bytes(b'{\n  "version": "v1",\n  "dato": 3\n}\n')
        geografia.catalogo.cache_clear()
        datos, huella = geografia.catalogo()
        archivo.write_bytes(b'{\r\n  "dato": 3,\r\n  "version": "v1"\r\n}\r\n')
        geografia.catalogo.cache_clear()
        assert geografia.catalogo() == (datos, huella)
        archivo.write_text('{"dato":4,"version":"v1"}', encoding='utf-8')
        geografia.catalogo.cache_clear()
        assert geografia.catalogo()[1] != huella
    finally:
        geografia.catalogo.cache_clear()

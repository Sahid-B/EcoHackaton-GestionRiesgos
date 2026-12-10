"""Recorridos orientativos sobre grafos peatonales OSMnx, sin descargas en la consulta."""
import math
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path

import networkx as nx
from pyproj import Transformer
from shapely import wkt
from shapely.geometry import LineString, Point, shape
from shapely.ops import transform
from shapely.strtree import STRtree

ADVERTENCIA = ('Ruta orientativa, no verificada. OpenStreetMap y los reportes pueden estar '
               'incompletos o desactualizados. Sigue las indicaciones de las autoridades.')


class SinRuta(ValueError):
    pass


@lru_cache(maxsize=5)
def cargar_red(archivo: str, modificado_ns: int):
    # La fecha participa en la clave: reemplazar un grafo invalida su copia anterior.
    red = nx.read_graphml(archivo, node_type=int, force_multigraph=True)
    if str(red.graph.get('crs', '')).upper() not in ('EPSG:4326', '4326'):
        raise SinRuta('La red vial no está en WGS84.')
    if red.graph.get('network_type') != 'walk':
        raise SinRuta('La red disponible no está identificada como peatonal.')
    if not red.nodes:
        raise SinRuta('La red vial está vacía.')
    for _, datos in red.nodes(data=True):
        datos['x'], datos['y'] = float(datos['x']), float(datos['y'])
        if not (-81.2 <= datos['x'] <= -75 and -5.2 <= datos['y'] <= 1.5):
            raise SinRuta('La red vial contiene coordenadas fuera de cobertura.')
    for u, v, _, datos in red.edges(keys=True, data=True):
        linea = wkt.loads(datos['geometry']) if 'geometry' in datos else LineString([
            (red.nodes[u]['x'], red.nodes[u]['y']), (red.nodes[v]['x'], red.nodes[v]['y'])])
        if linea.geom_type != 'LineString' or not linea.is_valid:
            raise SinRuta('La red vial contiene un tramo inválido.')
        coords = list(linea.coords)
        inicio = (red.nodes[u]['x'], red.nodes[u]['y'])
        fin = (red.nodes[v]['x'], red.nodes[v]['y'])
        if Point(inicio).distance(Point(coords[-1])) < Point(inicio).distance(Point(coords[0])):
            coords.reverse()
        # No se unen geometrías discontinuas mediante rectas inventadas.
        if Point(inicio).distance(Point(coords[0])) > 1e-6 or Point(fin).distance(Point(coords[-1])) > 1e-6:
            raise SinRuta('La geometría de la red no coincide con sus cruces.')
        datos['linea'] = LineString(coords)
    return nx.freeze(red)


def calcular(archivo: Path, origen: dict, destino: dict, zonas: dict, bloqueos: list):
    if not archivo.is_file():
        raise SinRuta('No hay una red peatonal descargada para esta ciudad.')
    red = cargar_red(str(archivo), archivo.stat().st_mtime_ns)
    huso = int((origen['lon'] + 180) / 6) + 1
    proy = Transformer.from_crs(4326, (32600 if origen['lat'] >= 0 else 32700) + huso, always_xy=True).transform
    obstaculos = []
    for feature in zonas['features']:
        geometria = shape(feature['geometry'])
        if geometria.geom_type not in ('Polygon', 'MultiPolygon') or not geometria.is_valid:
            raise SinRuta('No se pudieron comprobar las zonas rojas.')
        obstaculos.append(transform(proy, geometria))
    # Margen de 30 m por la imprecisión del GPS de un reporte puntual.
    obstaculos.extend(transform(proy, Point(p['lon'], p['lat'])).buffer(30) for p in bloqueos)
    indice = STRtree(obstaculos)

    def cruza(linea):
        return any(linea.intersects(obstaculos[int(i)]) for i in indice.query(linea))

    puntos = {n: transform(proy, Point(d['x'], d['y'])) for n, d in red.nodes(data=True)}
    principio, final = (transform(proy, Point(p['lon'], p['lat'])) for p in (origen, destino))
    salida = min(puntos, key=lambda n: principio.distance(puntos[n]))
    llegada = min(puntos, key=lambda n: final.distance(puntos[n]))
    if principio.distance(puntos[salida]) > 100 or final.distance(puntos[llegada]) > 100:
        raise SinRuta('El origen o el punto seguro está a más de 100 m de la red peatonal.')
    accesos = [LineString([principio, puntos[salida]]), LineString([puntos[llegada], final])]
    if any(cruza(linea) for linea in accesos):
        raise SinRuta('El acceso a la red cruza una zona roja o un bloqueo conocido.')

    util = nx.MultiDiGraph() if red.is_directed() else nx.MultiGraph()
    util.add_nodes_from(red.nodes)
    evitados = 0
    for u, v, clave, datos in red.edges(keys=True, data=True):
        linea = transform(proy, datos['linea'])
        if cruza(linea):
            evitados += 1
            continue
        if math.isfinite(linea.length) and linea.length > 0:
            util.add_edge(u, v, key=clave, peso=linea.length, geometria=datos['linea'])
    try:
        nodos = nx.shortest_path(util, salida, llegada, weight='peso')
    except nx.NetworkXNoPath as ex:
        raise SinRuta('No existe un recorrido en la red que evite los obstáculos conocidos.') from ex
    coordenadas = [(origen['lon'], origen['lat']), (red.nodes[salida]['x'], red.nodes[salida]['y'])]
    distancia = sum(linea.length for linea in accesos)
    for u, v in zip(nodos, nodos[1:]):
        tramo = min(util[u][v].values(), key=lambda d: d['peso'])
        coords = list(tramo['geometria'].coords)
        if Point(coords[0]).distance(Point(coordenadas[-1])) > 1e-6:
            coords.reverse()
        coordenadas.extend(coords[1:])
        distancia += tramo['peso']
    coordenadas.append((destino['lon'], destino['lat']))
    limpias = [coordenadas[0]]
    for p in coordenadas[1:]:
        if p != limpias[-1]:
            limpias.append(p)
    if len(limpias) < 2:
        limpias.append(limpias[0])
    return {'type': 'Feature', 'geometry': {'type': 'LineString', 'coordinates': limpias}, 'properties': {
        'distancia_m': round(distancia), 'tiempo_estimado_min': round(distancia / 75, 1),
        'tramos_evitados': evitados, 'advertencia': ADVERTENCIA, 'fuente': 'OpenStreetMap',
        'red_descargada_en': red.graph.get('descargado_en'),
        'calculado_en': datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z'),
        'accesos_no_verificados_m': round(sum(linea.length for linea in accesos)),
    }}

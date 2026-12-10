"""Actualiza los 30 recorridos públicos de la demo. No recibe ubicaciones personales.

Las coordenadas se curan contra las fuentes indicadas; no geocodificar nombres
automáticamente: hay localidades homónimas fuera de la ciudad y errores de catálogo.
OSRM/FOSSGIS: máximo una consulta por segundo, con caché, solo perfil peatonal.
"""
import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import time
from urllib.request import Request, urlopen

RAIZ = Path(__file__).resolve().parents[1]
SALIDA = RAIZ / 'services/cuantico-python/cuantico/catalogo_geografico.json'


def catalogo():
    # El JSON curado y sus fuentes se versionan. No geocodificar coincidencias
    # ambiguas ni sustituir automáticamente un punto sin revisión geográfica.
    return json.loads(SALIDA.read_text(encoding='utf-8'))


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--servidor', default='https://routing.openstreetmap.de/routed-foot')
    p.add_argument('--ciudad', choices=['guayaquil', 'santo-domingo', 'esmeraldas', 'san-vicente', 'babahoyo'])
    args = p.parse_args()
    datos = catalogo()
    consultado_en = datetime.now(timezone.utc).isoformat(timespec='seconds')
    anterior = json.loads(SALIDA.read_text(encoding='utf-8')) if SALIDA.exists() else {}
    for id, c in datos['ciudades'].items():
        c['personas_ensayo'] = [40, 35, 25]
        c['capacidades_ensayo'] = [60, 60]
        c['rutas'] = anterior.get('ciudades', {}).get(id, {}).get('rutas', [])
        if args.ciudad and args.ciudad != id:
            continue
        for i, origen in enumerate(c['barrios']):
            for j, destino in enumerate(c['refugios']):
                if any(r['barrio'] == i and r['refugio'] == j for r in c['rutas']):
                    continue
                u = f"{args.servidor}/route/v1/driving/{origen['lon']},{origen['lat']};{destino['lon']},{destino['lat']}?overview=full&geometries=geojson&steps=false"
                req = Request(u, headers={'User-Agent': 'AlertaBarrio-AcademicDemo/1.0 (EcoHackaton-GestionRiesgos)'})
                try:
                    with urlopen(req, timeout=25) as res:
                        d = json.load(res)
                    if d.get('code') != 'Ok' or not d.get('routes'):
                        raise ValueError('OSRM no encontró un recorrido peatonal.')
                    r = d['routes'][0]
                    accesos = [w['distance'] for w in d['waypoints']]
                    if accesos[0] > 300 or accesos[1] > 150:
                        raise ValueError(f'Acceso al grafo fuera de límite: {accesos}')
                    c['rutas'].append(dict(barrio=i, refugio=j, distancia_m=round(r['distance']), duracion_s=round(r['duration']), geometry=r['geometry'],
                                           accesos_m=[round(x, 1) for x in accesos], extremos_red=[w['location'] for w in d['waypoints']],
                                           fuente=u, perfil='foot', descargado_en=consultado_en))
                    print(id, i, j, round(r['distance']), 'm', flush=True)
                except Exception as e:
                    print(id, i, j, 'SIN RUTA:', str(e)[:180], flush=True)
                SALIDA.write_text(json.dumps(datos, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
                time.sleep(1.1)
    SALIDA.write_text(json.dumps(datos, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    faltantes = [id for id, c in datos['ciudades'].items() if len(c['rutas']) != 6]
    if faltantes:
        raise SystemExit('No publicar como completo. Faltan recorridos: ' + ', '.join(faltantes))


if __name__ == '__main__':
    main()

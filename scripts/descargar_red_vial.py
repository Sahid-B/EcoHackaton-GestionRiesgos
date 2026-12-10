#!/usr/bin/env python3
"""Descarga por ciudad una instantánea peatonal OSM; no acredita transitabilidad."""
import argparse
import os
from datetime import datetime, timezone
from pathlib import Path

CENTROS = {'guayaquil': (-2.1894, -79.8891), 'santo-domingo': (-0.253, -79.1754),
           'esmeraldas': (0.9682, -79.6517), 'san-vicente': (-0.5958, -80.4097),
           'babahoyo': (-1.8022, -79.5344)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--ciudad', choices=[*CENTROS, 'todas'], default='todas')
    parser.add_argument('--radio-m', type=int, default=16000, help='Cobertura aproximada desde el centro urbano')
    parser.add_argument('--salida', type=Path, default=Path(__file__).resolve().parents[1] / 'data/procesados')
    args = parser.parse_args()
    if not 1000 <= args.radio_m <= 25000:
        parser.error('El radio debe estar entre 1000 y 25000 m.')
    import osmnx as ox
    ox.settings.use_cache = True
    ox.settings.cache_folder = str(args.salida / '.cache-osm')
    ox.settings.requests_timeout = 180
    args.salida.mkdir(parents=True, exist_ok=True)
    for ciudad in CENTROS if args.ciudad == 'todas' else [args.ciudad]:
        red = ox.graph_from_point(CENTROS[ciudad], dist=args.radio_m, network_type='walk', retain_all=True)
        red.graph.update(network_type='walk', ciudad=ciudad, radio_m=args.radio_m,
                         descargado_en=datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z'))
        destino = args.salida / f'red_{ciudad}.graphml'
        temporal = destino.with_suffix('.graphml.tmp')
        ox.io.save_graphml(red, filepath=temporal)
        os.replace(temporal, destino)
        print(f'{ciudad}: {len(red.nodes)} cruces, {len(red.edges)} tramos. {destino}')


if __name__ == '__main__':
    main()

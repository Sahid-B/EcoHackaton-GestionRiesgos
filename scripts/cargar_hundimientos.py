#!/usr/bin/env python3
"""Valida e importa puntos InSAR reales. No convierte esos indicadores en socavones confirmados."""
from __future__ import annotations
import argparse
import json
import math
import os
from datetime import datetime
from pathlib import Path

CIUDADES = {'guayaquil','santo-domingo','esmeraldas','san-vicente','babahoyo'}

def validar(datos):
    if datos.get('type')!='FeatureCollection' or not isinstance(datos.get('features'),list):
        raise ValueError('Se necesita un GeoJSON FeatureCollection.')
    filas=[]
    for f in datos['features']:
        g=f.get('geometry',{});p=f.get('properties',{})
        if f.get('type')!='Feature' or g.get('type')!='Point' or len(g.get('coordinates',[]))!=2:
            raise ValueError('Cada indicador debe ser un punto geográfico.')
        lon,lat=g['coordinates'];v=p.get('velocidad_mm_anio');q=p.get('coherencia')
        if any(isinstance(n,bool) or not isinstance(n,(int,float)) or not math.isfinite(n) for n in (lon,lat,v,q)):
            raise ValueError('Coordenadas, velocidad y coherencia deben ser números finitos.')
        ciudad=str(p.get('ciudad','')).replace('_','-')
        if ciudad not in CIUDADES or not -81.2<=lon<=-75 or not -5.2<=lat<=1.5 or not -10000<=v<=-5 or not .7<=q<=1:
            raise ValueError('Indicador fuera de cobertura, sin hundimiento significativo o de baja coherencia.')
        fuente=p.get('fuente')
        if not isinstance(fuente,str) or not fuente.strip() or any(t in fuente.lower() for t in ('ejemplo','simulado','semilla')):
            raise ValueError('Se requiere la fuente real del producto, separada de los datos de prueba.')
        fecha=datetime.fromisoformat(p.get('actualizado_en','').replace('Z','+00:00'))
        if fecha.tzinfo is None:raise ValueError('La fecha del producto necesita zona horaria.')
        filas.append((ciudad,v,fuente,lon,lat,fecha))
    return filas

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archivo',type=Path)
    parser.add_argument('--probar',action='store_true')
    parser.add_argument('--reemplazar',action='store_true',help='Reemplaza solo la misma ciudad y fuente dentro de una transacción')
    args=parser.parse_args()
    filas=validar(json.loads(args.archivo.read_text(encoding='utf-8-sig')))
    print('Indicadores validados:',len(filas))
    if args.probar or not filas:return
    import psycopg
    url=os.environ.get('DATABASE_URL')
    if not url:raise SystemExit('Falta DATABASE_URL en el entorno local.')
    url=url.replace('postgresql+psycopg://','postgresql://',1)
    with psycopg.connect(url) as c:
        if args.reemplazar:
            for ciudad,fuente in sorted({(f[0],f[2]) for f in filas}):
                c.execute('DELETE FROM hundimientos WHERE ciudad=%s AND fuente=%s',(ciudad,fuente))
        with c.cursor() as cur:
            cur.executemany('''INSERT INTO hundimientos(ciudad,velocidad_mm_ano,fuente,geom,medido_en)
                SELECT %s,%s,%s,ST_SetSRID(ST_MakePoint(%s,%s),4326),%s
                WHERE NOT EXISTS (SELECT 1 FROM hundimientos h WHERE h.ciudad=%s AND h.fuente=%s
                    AND h.geom=ST_SetSRID(ST_MakePoint(%s,%s),4326) AND h.medido_en=%s)''',
                [(*f,f[0],f[2],f[3],f[4],f[5]) for f in filas])
    print('Carga terminada; los puntos se consultan en /api/riesgo/hundimientos/{ciudad}.')

if __name__=='__main__':main()

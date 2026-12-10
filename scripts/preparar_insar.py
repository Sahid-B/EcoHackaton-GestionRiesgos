#!/usr/bin/env python3
"""Prepara o envía hasta ocho pares InSAR conectados. No descarga productos ni ejecuta MintPy."""
from __future__ import annotations
import argparse
import hashlib
import json
import os
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
BBOX = [-79.22, -0.30, -79.12, -0.20]
PROYECTO = 'santo_domingo_insar'


def seleccionar_pares(escenas, max_pares=8, max_dias=48):
    """Una órbita y marco; red conectada reciente con redundancia temporal, no pares dispersos."""
    grupos = defaultdict(dict)
    for e in escenas:
        grupos[tuple(e['grupo'])][e['fecha']] = e
    opciones = []
    for grupo in grupos.values():
        fechas = sorted(grupo.values(), key=lambda e:e['fecha'])
        segmentos = [[]]
        for e in fechas:
            if segmentos[-1] and (e['fecha'] - segmentos[-1][-1]['fecha']).days > max_dias:
                segmentos.append([])
            segmentos[-1].append(e)
        for segmento in segmentos:
            # Dos vecinos por fecha: 2*n-3 pares. Cinco fechas producen siete pares.
            n = min(len(segmento), (max_pares+3)//2)
            if n >= 4:
                seleccion = segmento[-n:]
                pares = [(seleccion[i],seleccion[j]) for i in range(n) for j in range(i+1,min(n,i+3))
                         if (seleccion[j]['fecha']-seleccion[i]['fecha']).days <= max_dias]
                if len(pares) <= max_pares and all(any(a is e or b is e for a,b in pares) for e in seleccion):
                    opciones.append((seleccion,pares))
    if not opciones:
        raise ValueError('No hay al menos cuatro fechas compatibles y conectadas en la zona.')
    seleccion, pares = max(opciones, key=lambda x:(len(x[0]),x[0][-1]['fecha']))
    return seleccion, pares


def preparar(max_pares=8):
    import asf_search as asf
    from shapely.geometry import box, shape
    hoy = datetime.now(timezone.utc).date()
    aoi = box(*BBOX)
    resultados = asf.geo_search(platform=asf.PLATFORM.SENTINEL1, processingLevel=asf.PRODUCT_TYPE.SLC,
        beamMode=asf.BEAMMODE.IW, intersectsWith=aoi.wkt, start=str(hoy-timedelta(days=540)),end=str(hoy))
    escenas=[]
    for producto in resultados:
        f = producto.geojson(); p = f['properties']
        # La misma huella debe cubrir toda el área para que el stack comparta geografía.
        if not shape(f['geometry']).covers(aoi):
            continue
        track = p.get('pathNumber',p.get('relativeOrbit'))
        marco = p.get('frameNumber',p.get('frame'))
        if track is None or marco is None or not p.get('startTime'):
            continue
        granulo = p.get('sceneName') or p.get('granuleName')
        if not granulo:
            continue
        fecha=datetime.fromisoformat(p['startTime'].replace('Z','+00:00'))
        escenas.append(dict(granulo=granulo,fecha=fecha,grupo=[str(track),str(marco),str(p.get('flightDirection')),str(p.get('polarization'))]))
    fechas, pares=seleccionar_pares(escenas,max_pares)
    trabajos=[]
    for a,b in pares:
        clave=hashlib.sha256((a['granulo']+'|'+b['granulo']).encode()).hexdigest()[:12]
        trabajos.append(dict(nombre=PROYECTO+'_'+clave,referencia=a['granulo'],secundaria=b['granulo']))
    return dict(ciudad='santo-domingo',bbox=BBOX,tipo='INSAR_GAMMA',looks='10x2',
        preparado_en=datetime.now(timezone.utc).isoformat(),periodo_inicio=fechas[0]['fecha'].isoformat(),periodo_fin=fechas[-1]['fecha'].isoformat(),
        fechas=len(fechas),creditos_estimados=len(trabajos)*15,trabajos=trabajos,
        advertencia='Red preliminar de fechas conectadas. Los 18 meses son la ventana de búsqueda, no la duración de la serie. No confirma socavones ni constituye una velocidad anual validada.')


def cliente_hyp3():
    from dotenv import dotenv_values
    from hyp3_sdk import HyP3
    valores=dotenv_values(RAIZ/'.env')
    usuario=os.getenv('EARTHDATA_USUARIO') or valores.get('EARTHDATA_USUARIO')
    clave=os.getenv('EARTHDATA_PASSWORD') or valores.get('EARTHDATA_PASSWORD')
    if not usuario or not clave:
        raise ValueError('Configura EARTHDATA_USUARIO y EARTHDATA_PASSWORD en el entorno local.')
    return HyP3(username=usuario,password=clave)


def guardar(ruta, datos):
    ruta.parent.mkdir(parents=True,exist_ok=True)
    temporal=ruta.with_suffix('.tmp')
    temporal.write_text(json.dumps(datos,ensure_ascii=False,indent=2),encoding='utf-8')
    temporal.replace(ruta)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--salida',type=Path,default=RAIZ/'data/crudos/insar/plan_santo_domingo.json')
    parser.add_argument('--enviar',action='store_true',help='Autoriza únicamente el lote preparado, nunca compra créditos')
    parser.add_argument('--estado',action='store_true',help='Solo consulta los trabajos existentes de este proyecto')
    args=parser.parse_args()
    if args.estado:
        h=cliente_hyp3()
        trabajos=h.find_jobs()
        print(json.dumps([dict(id=j.job_id,nombre=j.name,estado=j.status_code) for j in trabajos if (j.name or '').startswith(PROYECTO)]))
        return
    plan=json.loads(args.salida.read_text(encoding='utf-8')) if args.salida.exists() else preparar()
    guardar(args.salida,plan)
    print(json.dumps({k:v for k,v in plan.items() if k!='trabajos'},ensure_ascii=False))
    if not args.enviar:
        print('Plan guardado. No se enviaron trabajos.'); return
    if not 1<=len(plan['trabajos'])<=8 or plan['tipo']!='INSAR_GAMMA' or plan['looks']!='10x2':
        raise ValueError('Plan no permitido: revisa manualmente el lote.')
    h=cliente_hyp3()
    existentes={j.name:j for j in h.find_jobs() if (j.name or '').startswith(PROYECTO)}
    pendientes=[t for t in plan['trabajos'] if t['nombre'] not in existentes]
    saldo=h.check_credits(); coste=len(pendientes)*15
    if saldo is not None and coste>saldo:
        raise ValueError('Saldo insuficiente; no se enviaron trabajos ni se compran créditos.')
    print('Pares nuevos:',len(pendientes),'; créditos previstos:',coste,'; saldo:',saldo)
    for t in plan['trabajos']:
        if t['nombre'] in existentes:
            j=existentes[t['nombre']];t.update(id=j.job_id,estado=j.status_code)
        else:
            if t.get('estado')=='ENVIO_INCIERTO':
                raise ValueError('Un envío anterior no pudo confirmarse; revisa HyP3 antes de reintentar.')
            # Se registra antes de enviar: un corte de red no provoca reenvíos automáticos.
            t['estado']='ENVIO_INCIERTO';guardar(args.salida,plan)
            batch=h.submit_insar_job(t['referencia'],t['secundaria'],name=t['nombre'],looks='10x2',
                include_dem=True,include_look_vectors=True,include_inc_map=True,include_displacement_maps=True,
                include_wrapped_phase=True,apply_water_mask=True)
            if len(batch)!=1: raise ValueError('El proveedor no confirmó un único trabajo.')
            j=batch[0];t.update(id=j.job_id,estado=j.status_code)
        guardar(args.salida,plan)
        print(t['nombre'],t.get('id'),t['estado'])
    print('Lote registrado. Los trabajos continúan en ASF; descarga y MintPy son pasos posteriores.')

if __name__=='__main__':
    try: main()
    except Exception as e:
        # No volcar respuestas de autenticación ni credenciales en registros.
        if type(e).__name__=='AuthenticationError':
            raise SystemExit('ASF requiere autenticar y autorizar la aplicación en Earthdata antes de continuar.')
        raise

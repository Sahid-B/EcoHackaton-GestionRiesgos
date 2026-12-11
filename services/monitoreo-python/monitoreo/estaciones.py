"""Consulta pública INAMHI: mediciones puntuales, sin inferir inundaciones."""
import json
import math
from datetime import datetime, timedelta, timezone
from .dominio import CIUDADES, utc

BASE = "https://inamhi.gob.ec/api_rest/"
VISOR = "https://inamhi.gob.ec/visor/"
RADIO_M = 25000

def distancia(lat, lon, centro):
    a, b = map(math.radians, (lat-centro[0], lon-centro[1]))
    h=math.sin(a/2)**2+math.cos(math.radians(lat))*math.cos(math.radians(centro[0]))*math.sin(b/2)**2
    return 6371000*2*math.asin(math.sqrt(min(1,max(0,h))))

def numero(v):
    if isinstance(v,bool): raise ValueError("Un booleano no es una medición")
    n=float(v)
    if not math.isfinite(n): raise ValueError("Número no finito")
    return n

def fecha(v):
    f=datetime.fromisoformat(v.replace("Z","+00:00"))
    if f.tzinfo is None: raise ValueError("Falta zona horaria")
    return f.astimezone(timezone.utc)

def catalogo_cercano(datos, ciudad, ahora):
    if not isinstance(datos,list): raise ValueError("Catálogo INAMHI no reconocido")
    candidatos=[]
    for d in datos:
        try:
            lat,lon=numero(d["latitud"]),numero(d["longitud"])
            if not (-5.2<=lat<=1.5 and -81.2<=lon<=-75): continue
            metros=distancia(lat,lon,CIUDADES[ciudad])
            if metros>RADIO_M: continue
            codigo=str(d["codigo"])
            if not codigo.startswith(("M","H")): continue
            ident=int(d["id_estacion"])
            if ident<=0: continue
            candidatos.append(dict(id_estacion=ident,codigo=codigo,lat=lat,lon=lon,distancia_m=round(metros),
                estado_transmision=str(d["estado_transmision"]),propietario=str(d.get("propietario") or "No informado"),
                mediciones=[],error_mediciones=None))
        except (ValueError,TypeError,KeyError): continue
    # El catálogo puede contener varios captores del mismo código.
    resultado=[]; vistos=set()
    for d in sorted(candidatos,key=lambda s:(s["distancia_m"],s["id_estacion"])):
        if d["codigo"] not in vistos:
            resultado.append(d);vistos.add(d["codigo"])
    return resultado[:8]

def lluvia_horaria(datos, id_estacion, ahora):
    if not isinstance(datos,list): raise ValueError("Serie INAMHI no reconocida")
    validos=[]
    for serie in datos:
        # El proveedor también devuelve acumulados diarios: nunca mezclarlos.
        if serie.get("timer")!="h" or serie.get("name")!="PRECIPITACION ACUMULADA HORARIA": continue
        for d in serie.get("data",[]):
            try:
                if int(d["id_estacion"])!=id_estacion: continue
                f=fecha(d["fecha"]);v=numero(d["valor"])
                if f>ahora+timedelta(minutes=5) or f<ahora-timedelta(days=7) or not 0<=v<=2000: continue
                validos.append((f,v))
            except (ValueError,TypeError,KeyError): continue
    if not validos: return None
    f,v=max(validos,key=lambda par:par[0])
    return dict(tipo="precipitacion",valor=v,unidad="mm",periodo="Acumulado horario publicado por INAMHI",
        observado_en=utc(f),reciente=timedelta(minutes=-5)<=ahora-f<=timedelta(hours=2))

def nivel_estacion(datos,id_estacion,nemonico,unidad,ahora):
    if isinstance(datos,dict):datos=[datos]
    if not isinstance(datos,list) or unidad not in ("m","cm"):raise ValueError("Nivel o unidad no reconocidos")
    validos=[]
    for serie in datos:
        if serie.get("id_estacion")!=id_estacion or serie.get("nemonico")!=nemonico:continue
        for d in serie.get("data",[]):
            try:
                f=fecha(d["fecha_toma_dato"]);v=numero(d["valor"])
                if f>ahora+timedelta(minutes=5) or f<ahora-timedelta(days=7):continue
                if not -100<=(v if unidad=="m" else v/100)<=2000:continue
                validos.append((f,v))
            except (ValueError,TypeError,KeyError):continue
    if not validos:return None
    f,v=max(validos,key=lambda par:par[0])
    return dict(tipo="nivel_agua",valor=v,unidad=unidad,periodo="Nivel instantáneo en la referencia local de la estación; no es profundidad de agua en calles",
        observado_en=utc(f),reciente=timedelta(minutes=-5)<=ahora-f<=timedelta(hours=2))

def consultar_estaciones(cliente, redis, ciudad, ahora):
    guardado=redis.get("monitoreo:inamhi:catalogo")
    consultado=redis.get("monitoreo:inamhi:catalogo-fecha")
    if guardado and consultado:
        datos=json.loads(guardado)
    else:
        r=cliente.get(BASE+"station_information/estaciones/visores/",params={"id_aplicacion":"vs_1h_inh"})
        r.raise_for_status();datos=r.json()
        if not isinstance(datos,list) or not datos: raise ValueError("Catálogo vacío o no reconocido")
        consultado=utc(ahora)
        redis.set("monitoreo:inamhi:catalogo",json.dumps(datos),ex=21600)
        redis.set("monitoreo:inamhi:catalogo-fecha",consultado,ex=21600)
    estaciones=catalogo_cercano(datos,ciudad,ahora)
    activas=[s for s in estaciones if s["estado_transmision"]=="TRANSMITIENDO"]
    elegidas=[]
    for prefijo in ("M","H"):
        siguiente=next((s for s in activas if s["codigo"].startswith(prefijo)),None)
        if siguiente:elegidas.append(siguiente["id_estacion"])
    for s in activas:
        if len(elegidas)<2 and s["id_estacion"] not in elegidas:elegidas.append(s["id_estacion"])
    for s in estaciones:
        if s["estado_transmision"]!="TRANSMITIENDO":
            s["error_mediciones"]="El catálogo no indica transmisión activa."
            continue
        if s["id_estacion"] not in elegidas:
            s["error_mediciones"]="Lecturas limitadas a dos estaciones activas: se prioriza una meteorológica y una hidrológica."
            continue
        try:
            clave="monitoreo:inamhi:parametros:"+str(s["id_estacion"])
            texto=redis.get(clave)
            if texto: parametros=json.loads(texto)
            else:
                r=cliente.get(BASE+"station_information/parametros/",params={"id_estacion":s["id_estacion"]})
                r.raise_for_status();parametros=r.json()
                if not isinstance(parametros,list): raise ValueError("Parámetros no reconocidos")
                redis.set(clave,json.dumps(parametros),ex=3600)
            lluvia=next((p for p in parametros if p.get("id_param")==17 and p.get("simbolo_unidad")=="mm"),None)
            tablas=[p["nemonico"] for p in (lluvia or {}).get("params",[])
                if p.get("simbolo_unidad")=="mm" and p.get("estadistico")=="SUMA"
                and "1 HORAS" in p.get("descripcion_parametro","")]
            if tablas:
                r=cliente.post(BASE+"station_data_hour/get_precipitation/",json={"id_estacion":s["id_estacion"],"table_names":tablas,"id_aplication":1})
                r.raise_for_status()
                m=lluvia_horaria(r.json(),s["id_estacion"],ahora)
                if m:s["mediciones"].append(m)
            nivel=next((p for p in parametros if p.get("id_param")==14 and p.get("name_param")=="NIVEL DEL AGUA" and p.get("simbolo_unidad") in ("m","cm")),None)
            tabla=next((p for p in (nivel or {}).get("params",[]) if p.get("estadistico")=="INSTANTANEA" and "1 HORAS" in p.get("descripcion_parametro","") and p.get("simbolo_unidad")==nivel["simbolo_unidad"]),None)
            if tabla:
                r=cliente.post(BASE+"station_data_hour/get_data_hour/",json={"id_estacion":s["id_estacion"],"table_names":[tabla["nemonico"]],"id_aplication":1})
                r.raise_for_status()
                m=nivel_estacion(r.json(),s["id_estacion"],tabla["nemonico"],nivel["simbolo_unidad"],ahora)
                if m:s["mediciones"].append(m)
            if not s["mediciones"]:s["error_mediciones"]="Sin lectura de lluvia o nivel compatible de los últimos siete días. No se interpreta como cero."
        except Exception:
            s["error_mediciones"]="No se pudo consultar o validar la lectura de esta estación."
    return dict(ciudad=ciudad,fuente="INAMHI · visor público",fuente_url=VISOR,
        catalogo_consultado_en=consultado,consultado_en=utc(ahora),radio_m=RADIO_M,estaciones=estaciones,
        alcance="Hasta ocho estaciones a 25 km del centro urbano. La lectura corresponde a la estación, no a toda la ciudad. No confirma inundaciones. El nivel se refiere a la referencia local de cada estación; no es profundidad de inundación ni se compara con un umbral sin validar.")

def lectura_publica(datos, ahora):
    if fecha(datos["consultado_en"])>ahora+timedelta(minutes=5) or ahora-fecha(datos["consultado_en"])>timedelta(minutes=30):
        raise ValueError("La consulta de estaciones ya no está vigente")
    for s in datos["estaciones"]:
        for m in s["mediciones"]:
            m["reciente"]=timedelta(minutes=-5)<=ahora-fecha(m["observado_en"])<=timedelta(hours=2)
    return datos

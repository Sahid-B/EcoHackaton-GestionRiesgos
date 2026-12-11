"""Anegamientos registrados por SNGR CZ4; no se supone que continúen activos."""
import hashlib
import uuid
from datetime import datetime,timedelta,timezone
from urllib.parse import urlencode
from .dominio import utc
from .estaciones import numero

CAPA="https://sgrportal.gestionderiesgos.gob.ec/server/rest/services/Hosted/LLUVIAS_CZ4_DASHBOARD/FeatureServer/0"
CANTONES={"santo-domingo":"santo_domingo","san-vicente":"san_vicente"}
# Lista cerrada: nunca solicitamos nombres, teléfonos ni observaciones libres.
CAMPOS="objectid,fecha_reporte,canton,sector,anegamiento,desbordamiento,last_edited_date,created_date"

def enlace(ident):
    return CAPA+"/query?"+urlencode(dict(f="pjson",objectIds=str(ident),outFields=CAMPOS,outSR=4326,returnGeometry="true"))

def instante_ms(v):
    return datetime.fromtimestamp(numero(v)/1000,tz=timezone.utc)

def convertir(feature,ciudad,ahora):
    a=feature["attributes"];g=feature["geometry"]
    if a["canton"]!=CANTONES[ciudad]: return None
    if a.get("anegamiento")!="si" and a.get("desbordamiento")!="si":return None
    observado=instante_ms(a["fecha_reporte"])
    # El campo fecha_reporte solo tiene precisión de día, en Ecuador continental.
    dia=observado.astimezone(timezone(timedelta(hours=-5))).date()
    hoy=ahora.astimezone(timezone(timedelta(hours=-5))).date()
    if not 0<=(hoy-dia).days<=7:return None
    lat,lon=numero(g["y"]),numero(g["x"])
    if not -5.2<=lat<=1.5 or not -81.2<=lon<=-75: return None
    ident=int(a["objectid"])
    if ident<=0:return None
    creado=instante_ms(a["created_date"]);editado=instante_ms(a["last_edited_date"])
    if max(creado,editado)>ahora+timedelta(minutes=5):return None
    fuente=enlace(ident)
    identidad=fuente+"|"+ciudad+"|inundacion|"+f"{lat:.6f}|{lon:.6f}"
    return dict(reporte_id=str(uuid.UUID(bytes=hashlib.md5(identidad.encode()).digest(),version=3)),
        ciudad=ciudad,tipo_riesgo="inundacion",categoria="peligro",lat=lat,lon=lon,
        estado="pendiente",verificacion="registro_oficial",situacion="sin_actualizar",
        lugar=str(a.get("sector") or "Sector no informado")[:160],observado_en=utc(observado),precision_fecha="dia",
        creado_en=utc(creado),actualizado_en=utc(editado),revisado_en=None,
        fuente_nombre="SNGR · monitoreo de lluvias CZ4",fuente_url=fuente,foto_url=None,
        nota_publica="La fuente registra "+("desbordamiento" if a.get("desbordamiento")=="si" else "anegamiento")+
            ". No informa su resolución. La ubicación es la publicada por la fuente. La fecha es la del reporte original, con precisión de día; puede diferir de cuándo ocurrió. Su vigencia necesita comprobarse.")

def consultar(cliente,ciudad,ahora):
    resultado=dict(ciudad=ciudad,fuente="SNGR · monitoreo de lluvias CZ4",fuente_url=CAPA,
        consultado_en=utc(ahora),ventana_dias=7,items=[],hay_mas=False,
        estado_fuente="sin_cobertura",alcance="Esta fuente cubre Santo Domingo y Manabí; no cubre todas las ciudades ni todos los peligros. Los registros no confirman una inundación activa en este momento.")
    if ciudad not in CANTONES:return resultado
    desde=(ahora-timedelta(days=8)).strftime("%Y-%m-%d %H:%M:%S")
    where="canton = '"+CANTONES[ciudad]+"' AND fecha_reporte >= TIMESTAMP '"+desde+"' AND (anegamiento = 'si' OR desbordamiento = 'si')"
    r=cliente.get(CAPA+"/query",params=dict(f="json",where=where,outFields=CAMPOS,
        outSR=4326,returnGeometry="true",orderByFields="fecha_reporte DESC,objectid DESC",resultRecordCount=100))
    r.raise_for_status();datos=r.json()
    if "error" in datos or not isinstance(datos.get("features"),list):raise ValueError("Respuesta SNGR no reconocida")
    rechazados=0
    for feature in datos["features"]:
        try:
            i=convertir(feature,ciudad,ahora)
            if i:resultado["items"].append(i)
            else:rechazados+=1
        except (ValueError,TypeError,KeyError,OverflowError):rechazados+=1
    resultado.update(estado_fuente="consultada",hay_mas=bool(datos.get("exceededTransferLimit")),registros_omitidos= rechazados)
    return resultado

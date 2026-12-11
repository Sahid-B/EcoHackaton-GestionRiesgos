import hmac
import json
import logging
import os
from contextlib import asynccontextmanager
from datetime import datetime, timezone

import httpx
import redis
from apscheduler.schedulers.background import BackgroundScheduler
from fastapi import FastAPI, Header, HTTPException

from .dominio import CIUDADES, Medicion, numero_entorno
from .fuentes import agregar_marea, leer_lluvia
from .servicio import Publicador, Servicio
from .incidentes_oficiales import consultar as consultar_incidentes_oficiales
from .estaciones import consultar_estaciones, lectura_publica
from .tiempo_actual import TiempoActual, leer_tiempo_actual

log = logging.getLogger(__name__)


def crear_app(servicio=None, cliente=None, programar=True):
    servicio = servicio or Servicio(redis.Redis(
        host=os.getenv("REDIS_HOST", "localhost"), port=int(os.getenv("REDIS_PUERTO", "6379")),
        password=os.getenv("REDIS_PASSWORD") or None,
        db=int(os.getenv("REDIS_BD_MONITOREO", "0")), decode_responses=True,
        socket_timeout=5, socket_connect_timeout=5,
    ), Publicador(os.getenv("RABBITMQ_URL", "amqp://guest:guest@localhost:5672/%2F"),
                  os.getenv("RABBITMQ_EXCHANGE", "alertabarrio.eventos")))
    cliente = cliente or httpx.Client(timeout=15)
    scheduler = BackgroundScheduler(timezone="UTC")

    def revisar():
        for ciudad in CIUDADES:
            try:
                ahora = datetime.now(timezone.utc)
                medicion = leer_lluvia(cliente, os.getenv("OPEN_METEO_URL",
                    "https://api.open-meteo.com/v1/forecast"), ciudad, ahora)
                medicion = agregar_marea(medicion, os.getenv("MONITOREO_MAREAS_RUTA", "/app/data/mareas.csv"), ahora)
                servicio.registrar(medicion, ahora)
                servicio.registrar_pronostico(medicion, ahora)
            except Exception:
                log.error("No se pudo actualizar %s; se conserva la medición anterior", ciudad)
        servicio.vaciar()

    def revisar_tiempo_actual():
        # Este trabajo solo actualiza el mapa. No publica alertas ni cambia el semáforo.
        for ciudad in CIUDADES:
            try:
                ahora = datetime.now(timezone.utc)
                estado = leer_tiempo_actual(cliente, os.getenv("OPEN_METEO_URL",
                    "https://api.open-meteo.com/v1/forecast"), ciudad, ahora)
                servicio.redis.set("monitoreo:tiempo-actual:" + ciudad, estado.model_dump_json(), ex=1800)
            except Exception:
                log.warning("Tiempo actual no disponible para %s; no se inventa lluvia", ciudad)

    def revisar_estaciones():
        for ciudad in CIUDADES:
            try:
                datos=consultar_estaciones(cliente,servicio.redis,ciudad,datetime.now(timezone.utc))
                servicio.redis.set("monitoreo:estaciones:"+ciudad,json.dumps(datos),ex=1800)
            except Exception:
                log.warning("No se pudieron actualizar las estaciones de %s",ciudad)

    def revisar_incidentes_oficiales():
        for ciudad in CIUDADES:
            try:
                datos=consultar_incidentes_oficiales(cliente,ciudad,datetime.now(timezone.utc))
                servicio.redis.set("monitoreo:incidentes-oficiales:"+ciudad,json.dumps(datos),ex=1800)
            except Exception:
                log.warning("Fuente oficial de incidentes no disponible para %s",ciudad)

    @asynccontextmanager
    async def vida(app):
        if programar:
            scheduler.add_job(revisar, "interval",
                              minutes=numero_entorno("MONITOREO_CRON_MINUTOS", 60),
                              max_instances=1, coalesce=True, next_run_time=datetime.now(timezone.utc))
            scheduler.add_job(revisar_tiempo_actual, "interval", minutes=10,
                              max_instances=1, coalesce=True, next_run_time=datetime.now(timezone.utc))
            scheduler.add_job(revisar_estaciones, "interval", minutes=10,
                              max_instances=1, coalesce=True, next_run_time=datetime.now(timezone.utc))
            scheduler.add_job(revisar_incidentes_oficiales,"interval",minutes=10,
                              max_instances=1,coalesce=True,next_run_time=datetime.now(timezone.utc))
            scheduler.add_job(servicio.vaciar, "interval", seconds=30, max_instances=1, coalesce=True)
            scheduler.start()
        yield
        if scheduler.running:
            scheduler.shutdown(wait=True)
        cliente.close()
        servicio.redis.close()

    app = FastAPI(title="Monitoreo AlertaBarrio", lifespan=vida)

    @app.get("/salud")
    def salud():
        try:
            servicio.redis.ping()
        except redis.RedisError:
            raise HTTPException(503, "Redis no está disponible")
        return {"estado": "ok", "version": "1.0.0"}

    @app.get("/mediciones/{ciudad}")
    def medicion(ciudad: str):
        if ciudad not in CIUDADES:
            raise HTTPException(422, "Ciudad fuera de cobertura")
        try:
            texto = servicio.redis.get("monitoreo:medicion:" + ciudad)
        except redis.RedisError:
            raise HTTPException(503, "Redis no está disponible")
        if texto is None:
            raise HTTPException(404, "No hay una medición vigente")
        return json.loads(texto)

    @app.get("/pronosticos/{ciudad}")
    def pronostico(ciudad: str):
        datos = medicion(ciudad)
        m = Medicion.model_validate(datos)
        ahora = datetime.now(timezone.utc)
        if not 0 <= (ahora - m.medido_en).total_seconds() < 10800:
            raise HTTPException(503, "El pronóstico guardado ya no está vigente")
        if m.lluvia_pronostico_mm_24h is None:
            raise HTTPException(503, "El proveedor no devolvió un pronóstico completo")
        from datetime import timedelta
        from .dominio import utc
        umbral = numero_entorno("UMBRAL_PRONOSTICO_MM_24H", 80, ciudad)
        return dict(ciudad=ciudad, fuente="Open-Meteo", medido_en=utc(m.medido_en),
            valido_hasta=utc(m.medido_en + timedelta(hours=3)),
            horizonte_hasta=utc(m.medido_en + timedelta(hours=24)),
            lluvia_mm_24h=m.lluvia_mm_24h,
            lluvia_pronostico_mm_24h=m.lluvia_pronostico_mm_24h,
            umbral_mm_24h=umbral, aviso_preventivo=m.lluvia_pronostico_mm_24h >= umbral,
            alcance="Centro urbano; no equivale al riesgo de una calle")

    @app.get("/tiempo-actual/{ciudad}")
    def tiempo_actual(ciudad: str):
        if ciudad not in CIUDADES:
            raise HTTPException(422, "Ciudad fuera de cobertura")
        try:
            texto = servicio.redis.get("monitoreo:tiempo-actual:" + ciudad)
        except redis.RedisError:
            raise HTTPException(503, "El almacenamiento meteorológico no está disponible")
        if texto is None:
            raise HTTPException(503, "Todavía no hay un estado meteorológico reciente para esta ciudad")
        try:
            estado = TiempoActual.model_validate_json(texto)
        except ValueError:
            raise HTTPException(503, "El estado meteorológico guardado está incompleto")
        if estado.ciudad != ciudad or not estado.vigente(datetime.now(timezone.utc)):
            raise HTTPException(503, "El estado meteorológico guardado ya no está vigente")
        return estado.publico()

    @app.get("/incidentes-oficiales/{ciudad}")
    def incidentes_oficiales(ciudad: str):
        if ciudad not in CIUDADES:raise HTTPException(422,"Ciudad fuera de cobertura")
        try:
            texto=servicio.redis.get("monitoreo:incidentes-oficiales:"+ciudad)
            if texto is None:raise ValueError("Sin datos")
            datos=json.loads(texto)
            from .estaciones import fecha
            edad=(datetime.now(timezone.utc)-fecha(datos["consultado_en"])).total_seconds()
            if datos["ciudad"]!=ciudad or not -300<=edad<=1800:raise ValueError("Consulta caducada")
            return datos
        except (ValueError,KeyError,TypeError,redis.RedisError):
            raise HTTPException(503,"No hay una consulta vigente de incidentes oficiales; no equivale a ausencia de peligros")

    @app.get("/estaciones/{ciudad}")
    def estaciones(ciudad: str):
        if ciudad not in CIUDADES: raise HTTPException(422,"Ciudad fuera de cobertura")
        try:
            texto=servicio.redis.get("monitoreo:estaciones:"+ciudad)
            if texto is None: raise ValueError("Sin datos")
            datos=lectura_publica(json.loads(texto),datetime.now(timezone.utc))
            if datos["ciudad"]!=ciudad: raise ValueError("Otra ciudad")
            return datos
        except (ValueError,KeyError,TypeError,redis.RedisError):
            raise HTTPException(503,"No hay una consulta vigente de estaciones INAMHI; no se inventan mediciones")

    @app.post("/simular", status_code=202)
    def simular(medicion: Medicion, x_token_simulacion: str = Header(default="")):
        token = os.getenv("MONITOREO_TOKEN_SIMULACION", "")
        if not token:
            raise HTTPException(404, "Simulación deshabilitada")
        if not hmac.compare_digest(token, x_token_simulacion):
            raise HTTPException(403, "Token de simulación incorrecto")
        try:
            evento_id = servicio.registrar(medicion, simulado=True)
        except redis.RedisError:
            raise HTTPException(503, "Redis no está disponible")
        if evento_id is None:
            raise HTTPException(422, "La medición no supera los umbrales configurados")
        servicio.vaciar()
        return {"evento_id": evento_id, "simulado": True, "estado": "encolado"}

    return app


app = crear_app()

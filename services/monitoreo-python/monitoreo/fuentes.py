"""Lluvia horaria de Open-Meteo y mareas importadas, sin inventar mediciones."""
import csv
from datetime import datetime, timedelta, timezone
from pathlib import Path

import httpx

from .dominio import CIUDADES, COSTA, Medicion


def leer_lluvia(cliente: httpx.Client, url: str, ciudad: str, ahora: datetime) -> Medicion:
    lat, lon = CIUDADES[ciudad]
    respuesta = cliente.get(url, params={
        "latitude": lat, "longitude": lon, "hourly": "precipitation",
        "past_days": 2, "forecast_days": 2, "timezone": "GMT", "timeformat": "unixtime",
        "precipitation_unit": "mm",
    })
    respuesta.raise_for_status()
    cuerpo = respuesta.json()
    if cuerpo.get("hourly_units", {}).get("precipitation") != "mm":
        raise ValueError("Open-Meteo no devolvió precipitación en mm")
    horas, valores = cuerpo["hourly"]["time"], cuerpo["hourly"]["precipitation"]
    if len(horas) != len(valores) or len(set(horas)) != len(horas):
        raise ValueError("Serie horaria incompleta o duplicada")
    serie = dict(zip(horas, valores))
    corte = ahora.astimezone(timezone.utc).replace(minute=0, second=0, microsecond=0)

    def ventana(desplazamientos):
        resultado = []
        for desplazamiento in desplazamientos:
            instante = int((corte + timedelta(hours=desplazamiento)).timestamp())
            dato = serie.get(instante)
            if isinstance(dato, bool) or not isinstance(dato, (float, int)) or not 0 <= dato <= 2000:
                raise ValueError("Falta una hora válida de precipitación; no se sustituye por cero")
            resultado.append(dato)
        return round(sum(resultado), 3)

    return Medicion(ciudad=ciudad, medido_en=corte, lluvia_mm_1h=ventana([0]),
                    lluvia_mm_24h=ventana(range(-23, 1)),
                    lluvia_pronostico_mm_24h=ventana(range(1, 25)))


def agregar_marea(medicion: Medicion, ruta: str, ahora: datetime) -> Medicion:
    if medicion.ciudad not in COSTA or not Path(ruta).is_file():
        return medicion
    # CSV por ciudad: ciudad,fecha_hora,altura_m. Fechas ISO con zona explícita.
    with Path(ruta).open(encoding="utf-8-sig", newline="") as archivo:
        candidatos = []
        for fila in csv.DictReader(archivo):
            if fila.get("ciudad") != medicion.ciudad:
                continue
            fecha = datetime.fromisoformat(fila["fecha_hora"].replace("Z", "+00:00"))
            if fecha.tzinfo is None:
                raise ValueError("La tabla de mareas requiere fechas con zona horaria")
            if abs((fecha - ahora).total_seconds()) <= 1800:
                candidatos.append((abs((fecha - ahora).total_seconds()), float(fila["altura_m"])))
    if candidatos:
        valor = min(candidatos, key=lambda item: item[0])[1]
        return Medicion.model_validate({**medicion.model_dump(), "marea_m": valor, "fuente": "combinado"})
    return medicion

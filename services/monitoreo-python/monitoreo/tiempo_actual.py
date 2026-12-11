"""Estado meteorológico modelado; nunca se presenta como una estación en la calle."""
from datetime import datetime, timedelta, timezone
from math import isfinite

from pydantic import BaseModel, ConfigDict, Field, field_validator

from .dominio import CIUDADES, Ciudad, utc


class TiempoActual(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    ciudad: Ciudad
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)
    medido_en: datetime
    consultado_en: datetime
    intervalo_s: int = Field(ge=60, le=3600)
    precipitacion_mm: float = Field(ge=0, le=2000)
    nubosidad_porcentaje: float = Field(ge=0, le=100)
    codigo_tiempo: int = Field(ge=0, le=99)
    fuente: str = "Open-Meteo"
    datos_modelados: bool = True

    @field_validator("medido_en", "consultado_en")
    @classmethod
    def fecha_con_zona(cls, valor):
        if valor.tzinfo is None:
            raise ValueError("La fecha necesita zona horaria")
        return valor

    def vigente(self, ahora):
        return -300 <= (ahora - self.medido_en).total_seconds() < 1800

    def publico(self):
        return {**self.model_dump(mode="json"), "medido_en": utc(self.medido_en),
                "consultado_en": utc(self.consultado_en),
                "valido_hasta": utc(self.medido_en + timedelta(minutes=30)),
                "alcance": "Estimación del centro urbano; el símbolo no delimita dónde llueve ni confirma una inundación"}


def leer_tiempo_actual(cliente, url, ciudad, ahora):
    lat, lon = CIUDADES[ciudad]
    respuesta = cliente.get(url, params={"latitude": lat, "longitude": lon,
        "current": "precipitation,cloud_cover,weather_code", "timezone": "GMT",
        "timeformat": "unixtime", "precipitation_unit": "mm"})
    respuesta.raise_for_status()
    datos = respuesta.json()
    unidades = datos.get("current_units", {})
    if unidades.get("precipitation") != "mm" or unidades.get("cloud_cover") != "%":
        raise ValueError("Unidades meteorológicas no reconocidas")
    actual = datos["current"]
    campos = ["time", "interval", "precipitation", "cloud_cover", "weather_code"]
    if any(isinstance(actual.get(k), bool) or not isinstance(actual.get(k), (int, float))
           or not isfinite(actual[k]) for k in campos):
        raise ValueError("El estado meteorológico está incompleto; no se sustituye por cero")
    estado = TiempoActual(ciudad=ciudad, lat=lat, lon=lon,
        medido_en=datetime.fromtimestamp(actual["time"], timezone.utc), consultado_en=ahora,
        intervalo_s=actual["interval"], precipitacion_mm=actual["precipitation"],
        nubosidad_porcentaje=actual["cloud_cover"], codigo_tiempo=actual["weather_code"])
    if not estado.vigente(ahora):
        raise ValueError("El estado meteorológico no es reciente")
    return estado

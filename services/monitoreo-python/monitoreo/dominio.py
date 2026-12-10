"""Mediciones y eventos compatibles con docs/eventos.md."""
import math
import os
from datetime import datetime, timezone
from typing import Literal
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

CIUDADES = {
    "guayaquil": (-2.170998, -79.922359),
    "santo-domingo": (-0.253040, -79.175290),
    "esmeraldas": (0.968179, -79.651720),
    "san-vicente": (-0.589000, -80.408000),
    "babahoyo": (-1.802170, -79.534430),
}
COSTA = {"guayaquil", "esmeraldas", "san-vicente"}
Ciudad = Literal["guayaquil", "santo-domingo", "esmeraldas", "san-vicente", "babahoyo"]


def utc(valor: datetime) -> str:
    return valor.astimezone(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def numero_entorno(nombre: str, defecto: float, ciudad: str = "") -> float:
    sufijo = "_" + ciudad.upper().replace("-", "_") if ciudad else ""
    valor = float(os.getenv(nombre + sufijo, os.getenv(nombre, str(defecto))))
    if not math.isfinite(valor) or valor <= 0:
        raise ValueError(f"{nombre}{sufijo} debe ser positivo y finito")
    return valor


class Medicion(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    ciudad: Ciudad
    medido_en: datetime
    lluvia_mm_1h: float = Field(ge=0, le=2000)
    lluvia_mm_24h: float = Field(ge=0, le=5000)
    lluvia_pronostico_mm_24h: float | None = Field(default=None, ge=0, le=5000)
    marea_m: float | None = Field(default=None, ge=-20, le=20)
    marea_alta_en: datetime | None = None
    fuente: Literal["open-meteo", "inocar", "combinado"] = "open-meteo"

    @field_validator("medido_en", "marea_alta_en")
    @classmethod
    def con_zona(cls, valor):
        if valor is not None and (valor.tzinfo is None or valor.utcoffset() is None):
            raise ValueError("Las fechas deben incluir zona horaria")
        return valor

    @model_validator(mode="after")
    def sin_costa(self):
        if self.ciudad not in COSTA:
            self.marea_m = None
            self.marea_alta_en = None
            self.fuente = "open-meteo"
        return self


def crear_evento(medicion: Medicion, ahora: datetime, *, simulado=False) -> dict | None:
    umbrales = {
        "lluvia_mm_1h": numero_entorno("UMBRAL_LLUVIA_MM_1H", 25, medicion.ciudad),
        "lluvia_mm_24h": numero_entorno("UMBRAL_LLUVIA_MM_24H", 80, medicion.ciudad),
        "marea_m": numero_entorno("UMBRAL_MAREA_M", 2.4, medicion.ciudad),
    }
    superados = [campo for campo, valor in umbrales.items()
                 if getattr(medicion, campo) is not None and getattr(medicion, campo) >= valor]
    if not superados:
        return None
    motivos = {"lluvia_mm_1h": "lluvia_1h", "lluvia_mm_24h": "lluvia_24h", "marea_m": "marea"}
    datos = medicion.model_dump(mode="json")
    datos["medido_en"] = utc(medicion.medido_en)
    if medicion.marea_alta_en:
        datos["marea_alta_en"] = utc(medicion.marea_alta_en)
    lat, lon = CIUDADES[medicion.ciudad]
    datos.update(umbral_superado="combinado" if len(superados) > 1 else motivos[superados[0]],
                 umbrales=umbrales, centroide={"lat": lat, "lon": lon})
    evento = dict(evento_id=str(uuid4()), tipo="lluvia_extrema", version=1,
                  ocurrido_en=utc(ahora), origen="monitoreo-python", datos=datos)
    if simulado:
        evento["simulado"] = True
    return evento


def crear_pronostico(medicion: Medicion, ahora: datetime) -> dict | None:
    """Aviso meteorológico por ciudad: no confirma inundaciones ni recalcula riesgo."""
    from datetime import timedelta
    umbral = numero_entorno("UMBRAL_PRONOSTICO_MM_24H", 80, medicion.ciudad)
    lluvia = medicion.lluvia_pronostico_mm_24h
    edad = (ahora - medicion.medido_en).total_seconds()
    if lluvia is None or lluvia < umbral or not 0 <= edad < 10800:
        return None
    return dict(evento_id=str(uuid4()), tipo="pronostico_lluvia", version=1,
        ocurrido_en=utc(ahora), origen="monitoreo-python", datos=dict(
            ciudad=medicion.ciudad, lluvia_pronostico_mm_24h=lluvia,
            umbral_mm_24h=umbral, medido_en=utc(medicion.medido_en),
            expira_en=utc(ahora + timedelta(hours=3)), fuente="open-meteo",
            nivel="naranja", alcance="ciudad"))

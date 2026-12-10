from datetime import datetime, timedelta, timezone

import httpx
import pytest
from pydantic import ValidationError

from monitoreo.dominio import Medicion, crear_evento
from monitoreo.fuentes import agregar_marea, leer_lluvia

AHORA = datetime(2026, 12, 9, 14, tzinfo=timezone.utc)


def medicion(**cambios):
    return Medicion.model_validate(dict(ciudad="guayaquil", medido_en=AHORA,
        lluvia_mm_1h=30, lluvia_mm_24h=90, **cambios))


@pytest.mark.parametrize("ciudad", ["guayaquil", "santo-domingo", "esmeraldas", "san-vicente", "babahoyo"])
def test_evento_cubre_cinco_ciudades(ciudad):
    m = Medicion(ciudad=ciudad, medido_en=AHORA, lluvia_mm_1h=25, lluvia_mm_24h=0, marea_m=3)
    evento = crear_evento(m, AHORA)
    assert evento["datos"]["ciudad"] == ciudad
    assert evento["ocurrido_en"].endswith(".000Z")
    assert evento["datos"]["marea_m"] == (3 if ciudad in {"guayaquil", "esmeraldas", "san-vicente"} else None)
    assert set(evento) == {"evento_id", "tipo", "version", "ocurrido_en", "origen", "datos"}


@pytest.mark.parametrize("valor", [-1, float("nan"), float("inf")])
def test_rechaza_lluvia_invalida(valor):
    with pytest.raises(ValidationError):
        Medicion(ciudad="guayaquil", medido_en=AHORA, lluvia_mm_1h=valor, lluvia_mm_24h=0)


def test_umbrales_por_ciudad(monkeypatch):
    monkeypatch.setenv("UMBRAL_LLUVIA_MM_1H_GUAYAQUIL", "40")
    m = Medicion(ciudad="guayaquil", medido_en=AHORA, lluvia_mm_1h=30, lluvia_mm_24h=0)
    assert crear_evento(m, AHORA) is None
    monkeypatch.setenv("UMBRAL_LLUVIA_MM_1H_GUAYAQUIL", "30")
    assert crear_evento(m, AHORA)["datos"]["umbral_superado"] == "lluvia_1h"


def test_no_alerta_por_pronostico_o_marea_inexistente():
    m = Medicion(ciudad="babahoyo", medido_en=AHORA, lluvia_mm_1h=0,
                 lluvia_mm_24h=0, lluvia_pronostico_mm_24h=300, marea_m=4)
    assert crear_evento(m, AHORA) is None


@pytest.mark.parametrize("faltante", [False, True])
def test_lluvia_ventanas_exactas_y_datos_faltantes(faltante):
    horas = [int((AHORA + timedelta(hours=h)).timestamp()) for h in range(-24, 25)]
    valores = [1.0] * len(horas)
    if faltante:
        valores[10] = None
    def responder(request):
        assert request.url.params["timezone"] == "GMT"
        return httpx.Response(200, json={"hourly_units": {"precipitation": "mm"},
                                        "hourly": {"time": horas, "precipitation": valores}})
    with httpx.Client(transport=httpx.MockTransport(responder)) as cliente:
        if faltante:
            with pytest.raises(ValueError, match="Falta una hora"):
                leer_lluvia(cliente, "https://ejemplo.test", "guayaquil", AHORA)
        else:
            m = leer_lluvia(cliente, "https://ejemplo.test", "guayaquil", AHORA)
            assert (m.lluvia_mm_1h, m.lluvia_mm_24h, m.lluvia_pronostico_mm_24h) == (1, 24, 24)


def test_marea_por_ciudad_y_vigencia(tmp_path):
    ruta = tmp_path / "mareas.csv"
    ruta.write_text("ciudad,fecha_hora,altura_m\nguayaquil,2026-12-09T14:00:00Z,2.7\n"
                    "esmeraldas,2026-12-09T14:00:00Z,1.1\n", encoding="utf-8")
    assert agregar_marea(medicion(), str(ruta), AHORA).marea_m == 2.7
    assert agregar_marea(medicion(), str(ruta), AHORA + timedelta(hours=2)).marea_m is None
    assert agregar_marea(medicion(), str(tmp_path / "ausente"), AHORA).marea_m is None

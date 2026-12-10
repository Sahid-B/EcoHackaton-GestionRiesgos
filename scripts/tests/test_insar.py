import importlib.util
from datetime import datetime,timedelta,timezone
from pathlib import Path
import pytest

def cargar(nombre):
    spec=importlib.util.spec_from_file_location(nombre,Path(__file__).resolve().parents[1]/(nombre+'.py'))
    modulo=importlib.util.module_from_spec(spec);spec.loader.exec_module(modulo);return modulo

insar=cargar('preparar_insar'); importador=cargar('cargar_hundimientos')

def test_red_conectada_y_limitada_no_pares_aislados():
    inicio=datetime(2026,1,1,tzinfo=timezone.utc)
    escenas=[dict(granulo=str(i),fecha=inicio+timedelta(days=12*i),grupo=['1','2']) for i in range(30)]
    fechas,pares=insar.seleccionar_pares(escenas)
    vistos={fechas[0]['granulo']}
    for _ in fechas:
        for a,b in pares:
            if a['granulo'] in vistos or b['granulo'] in vistos:vistos.update([a['granulo'],b['granulo']])
    assert vistos=={e['granulo'] for e in fechas}
    assert len(pares)<=8 and fechas[-1]['fecha']==escenas[-1]['fecha']
    assert all((b['fecha']-a['fecha']).days<=48 for a,b in pares)

def test_no_mezcla_orbitas_ni_segmentos_discontinuos():
    inicio=datetime(2026,1,1,tzinfo=timezone.utc)
    escenas=[dict(granulo=str(i),fecha=inicio+timedelta(days=60*i),grupo=['1','2']) for i in range(10)]
    with pytest.raises(ValueError):insar.seleccionar_pares(escenas)

def punto(**cambios):
    p=dict(ciudad='santo_domingo',velocidad_mm_anio=-8,coherencia=.8,fuente='Sentinel-1 InSAR HyP3 + MintPy',actualizado_en='2026-12-10T22:00:00Z');p.update(cambios)
    return {'type':'FeatureCollection','features':[{'type':'Feature','geometry':{'type':'Point','coordinates':[-79.17,-.25]},'properties':p}]}

def test_importacion_normaliza_la_ciudad_y_exige_confianza():
    assert importador.validar(punto())[0][0]=='santo-domingo'
    with pytest.raises(ValueError):importador.validar(punto(coherencia=.3))
    with pytest.raises(ValueError):importador.validar(punto(velocidad_mm_anio=float('nan')))
    with pytest.raises(ValueError):importador.validar(punto(fuente='Datos simulados'))
    with pytest.raises(ValueError):importador.validar(punto(actualizado_en='2026-12-10T22:00:00'))

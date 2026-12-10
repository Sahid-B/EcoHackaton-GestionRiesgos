"""Datos públicos curados y recorridos peatonales de referencia, sin llamadas de red."""
from functools import lru_cache
import hashlib
import json
from pathlib import Path


@lru_cache(maxsize=1)
def catalogo():
    datos = json.loads(Path(__file__).with_name('catalogo_geografico.json').read_text(encoding='utf-8'))
    # Git puede convertir LF en CRLF en Windows. La evidencia identifica los
    # mismos datos también al ejecutar el servicio desde Docker o Linux.
    canonico = json.dumps(datos, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode('utf-8')
    return datos, hashlib.sha256(canonico).hexdigest()


def datos_ciudad(ciudad):
    catalogo_datos, huella = catalogo()
    c = catalogo_datos['ciudades'][ciudad]
    rutas = {(r['barrio'], r['refugio']): r for r in c['rutas']}
    if len(rutas) != 6 or any((i, j) not in rutas for i in range(3) for j in range(2)):
        raise ValueError('La ciudad no tiene todos los recorridos verificados del catálogo.')
    return {
        'barrios': [b['nombre'] for b in c['barrios']],
        'refugios': [r['nombre'] for r in c['refugios']],
        'personas': c['personas_ensayo'],
        'distancias_m': [[rutas[i, j]['distancia_m'] for j in range(2)] for i in range(3)],
        'ciudad': ciudad, 'version_catalogo': catalogo_datos['version'], 'sha256_catalogo': huella,
        'fuente_distancias': 'OSRM/FOSSGIS · perfil peatonal · OpenStreetMap',
        'rutas_de_referencia': True,
    }

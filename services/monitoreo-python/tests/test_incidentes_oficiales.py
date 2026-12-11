from datetime import datetime,timezone
from unittest.mock import Mock
from monitoreo.incidentes_oficiales import convertir,consultar,CAMPOS
AHORA=datetime(2026,12,10,23,tzinfo=timezone.utc)
def feature(**valores):
    a=dict(objectid=1,canton='santo_domingo',sector='Sector de prueba',fecha_reporte=1796835600000,created_date=1796903366059,last_edited_date=1796903366059,anegamiento='si',desbordamiento='no')
    a.update(valores)
    return dict(attributes=a,geometry={'x':-79.175,'y':-.253})

def test_fuente_oficial_no_es_confirmacion_de_incidente_activo():
    i=convertir(feature(),'santo-domingo',AHORA)
    assert i['verificacion']=='registro_oficial' and i['situacion']=='sin_actualizar' and i['precision_fecha']=='dia'
    assert i['foto_url'] is None and i['revisado_en'] is None
    assert convertir(feature(),'santo-domingo',AHORA)['reporte_id']==i['reporte_id']

def test_no_convierte_lluvia_o_afectacion_vial_en_inundacion():
    assert convertir(feature(anegamiento='no',afectacion_vial='si'),'santo-domingo',AHORA) is None
    assert convertir(feature(anegamiento=None),'santo-domingo',AHORA) is None
    assert convertir(feature(canton='otro'),'santo-domingo',AHORA) is None

def test_excluye_otros_anos_y_fechas_futuras():
    assert convertir(feature(fecha_reporte=1746835600000),'santo-domingo',AHORA) is None
    assert convertir(feature(fecha_reporte=1896835600000),'santo-domingo',AHORA) is None

def test_sin_cobertura_no_inventa_registros_ni_consulta_otro_canton():
    c=Mock();r=consultar(c,'guayaquil',AHORA)
    c.get.assert_not_called()
    assert r['items']==[] and r['estado_fuente']=='sin_cobertura'

def test_lista_cerrada_de_campos_sin_identidades():
    assert all(c not in CAMPOS for c in ['telefono','nombre_reportante','observaciones','created_user','*'])
    c=Mock();c.get.return_value.json.return_value={'features':[feature()], 'exceededTransferLimit':True}
    r=consultar(c,'santo-domingo',AHORA)
    assert r['hay_mas'] and len(r['items'])==1
    assert c.get.call_args.kwargs['params']['outFields']==CAMPOS
    assert "TIMESTAMP '" in c.get.call_args.kwargs['params']['where']

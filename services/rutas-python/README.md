# Recorridos peatonales orientativos

Servicio interno Python, sin puerto publicado. El Gateway solo expone el GET de
Riesgo; nunca este POST `/ruta`. No recibe credenciales, fotos ni nombres de personas.

OSMnx se ejecuta en el procesamiento previo con
`python scripts/descargar_red_vial.py --ciudad <ciudad>`. NetworkX carga GraphML,
Shapely excluye cruces y PyProj mide en UTM. Decisión y límites en
[D17](../../docs/decisiones-pendientes.md#d17--recorridos-orientativos-con-grafo-peatonal-osmnx).
No se requieren pgRouting ni migraciones de base de datos.

Arrancar: `docker compose up -d --build rutas-python riesgo-net`.
La carpeta `data/procesados` se monta en solo lectura. Sustituir cada grafo
atómicamente con el script; su fecha de modificación invalida la caché del proceso.
Solo se aceptan grafos locales del operador, identificados `network_type=walk` y
WGS84. No se cargan ficheros aportados por usuarios.

La ausencia de grafo o de recorrido devuelve 422, nunca una línea recta presentada
como una ruta por calles. Los accesos rectos a los nodos son de hasta 100 m y se
identifican en la respuesta. Las fuentes de obstáculos pueden estar incompletas.
No sustituye un plan municipal ni indicaciones de las autoridades.

Pruebas con grafos sintéticos temporales, sin tráfico a OSM:

```bash
docker compose build rutas-python
docker compose run --rm --no-deps -v ./services/rutas-python/tests:/app/tests:ro rutas-python python -m pytest -q -p no:cacheprovider
```

Las pruebas cubren desvíos, polígonos, sentidos de calles, aristas paralelas,
distancias, errores y contrato HTTP. No validan una red real ni la disponibilidad
de los puntos seguros.

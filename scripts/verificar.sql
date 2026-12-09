-- DATA-003 (#14) · Consultas para comprobar la carga de zonas_riesgo.
-- Uso (Docker):
--   docker compose exec -T postgis psql -U riesgo_app -d riesgo < scripts/verificar.sql
-- Para probar otra coordenada:
--   docker compose exec -T postgis psql -U riesgo_app -d riesgo -v lon=-79.70 -v lat=0.95 < scripts/verificar.sql

\if :{?lon}
\else
\set lon -79.922359
\endif
\if :{?lat}
\else
\set lat -2.170998
\endif

\echo '1) Zonas por ciudad, tipo y nivel'
SELECT ciudad, tipo_riesgo, nivel, count(*) AS zonas,
       round(sum(ST_Area(geom::geography)) / 10000) AS hectareas
FROM zonas_riesgo
GROUP BY ciudad, tipo_riesgo, nivel
ORDER BY ciudad, tipo_riesgo, array_position(ARRAY['verde', 'amarillo', 'naranja', 'rojo'], nivel);

\echo '2) Conteo por ciudad y tipo, separado por fuente'
SELECT ciudad, tipo_riesgo, fuente, count(*) AS zonas
FROM zonas_riesgo
GROUP BY ciudad, tipo_riesgo, fuente
ORDER BY ciudad, tipo_riesgo, fuente;

\echo '3) ¿La coordenada (lon, lat) cae en una zona de riesgo? (ST_Contains)'
SELECT :lon AS lon, :lat AS lat, ciudad, tipo_riesgo, nivel, nombre, fuente
FROM zonas_riesgo
WHERE ST_Contains(geom, ST_SetSRID(ST_MakePoint(:lon, :lat), 4326))
ORDER BY array_position(ARRAY['verde', 'amarillo', 'naranja', 'rojo'], nivel) DESC;

\echo '4) Un punto que seguro cae dentro: el de la zona más grande de cada ciudad y tipo'
SELECT DISTINCT ON (ciudad, tipo_riesgo)
       ciudad, tipo_riesgo, nivel,
       round(ST_X(ST_PointOnSurface(geom))::numeric, 6) AS lon,
       round(ST_Y(ST_PointOnSurface(geom))::numeric, 6) AS lat
FROM zonas_riesgo
ORDER BY ciudad, tipo_riesgo, ST_Area(geom) DESC;

\echo '5) Calidad: geometrías inválidas, SRID distinto de 4326 o zonas fuera del límite de su ciudad (todo debe ser 0)'
SELECT count(*) FILTER (WHERE NOT ST_IsValid(z.geom))                 AS invalidas,
       count(*) FILTER (WHERE ST_SRID(z.geom) <> 4326)                AS srid_distinto,
       count(*) FILTER (WHERE c.slug IS NOT NULL
                          AND NOT ST_Intersects(z.geom, c.limite))     AS fuera_de_ciudad
FROM zonas_riesgo z
LEFT JOIN ciudades c ON c.slug = z.ciudad;

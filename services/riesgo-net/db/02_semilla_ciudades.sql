-- DB-001 (#7) · Semilla de las 5 ciudades (docs/convenciones.md §5).
-- Coordenadas en EPSG:4326; ST_MakeEnvelope(lon_min, lat_min, lon_max, lat_max).
-- shortcut: `limite` es un rectángulo aproximado del área urbana; reemplazar por
-- el polígono oficial (INEC/CONALI) cuando DATA-001/002/003 entreguen límites.

INSERT INTO ciudades (slug, nombre, provincia, tiene_costa, centro, limite) VALUES
    ('guayaquil',     'Guayaquil',     'Guayas',                         true,
        ST_SetSRID(ST_MakePoint(-79.8891, -2.1894), 4326),
        ST_Multi(ST_MakeEnvelope(-80.0500, -2.3000, -79.8500, -2.0300, 4326))),
    ('santo-domingo', 'Santo Domingo', 'Santo Domingo de los Tsáchilas', false,
        ST_SetSRID(ST_MakePoint(-79.1754, -0.2530), 4326),
        ST_Multi(ST_MakeEnvelope(-79.2500, -0.3200, -79.1000, -0.1900, 4326))),
    ('esmeraldas',    'Esmeraldas',    'Esmeraldas',                     true,
        ST_SetSRID(ST_MakePoint(-79.6517,  0.9682), 4326),
        ST_Multi(ST_MakeEnvelope(-79.7200,  0.8800, -79.6000,  1.0100, 4326))),
    ('san-vicente',   'San Vicente',   'Manabí',                         true,
        ST_SetSRID(ST_MakePoint(-80.4097, -0.5958), 4326),
        ST_Multi(ST_MakeEnvelope(-80.4500, -0.6400, -80.3700, -0.5500, 4326))),
    ('babahoyo',      'Babahoyo',      'Los Ríos',                       false,
        ST_SetSRID(ST_MakePoint(-79.5344, -1.8022), 4326),
        ST_Multi(ST_MakeEnvelope(-79.5700, -1.8400, -79.5000, -1.7700, 4326)))
ON CONFLICT (slug) DO UPDATE SET
    nombre      = EXCLUDED.nombre,
    provincia   = EXCLUDED.provincia,
    tiene_costa = EXCLUDED.tiene_costa,
    centro      = EXCLUDED.centro,
    limite      = EXCLUDED.limite;

-- Autocomprobación: falla la carga si falta una ciudad o un centro cae fuera de su límite.
DO $$
BEGIN
    IF (SELECT count(*) FROM ciudades WHERE ST_Contains(limite, centro)) <> 5 THEN
        RAISE EXCEPTION 'Semilla de ciudades incompleta o con centros fuera de su límite';
    END IF;
END $$;

-- Datos ficticios, SOLO en el proyecto Docker desechable de integración.
INSERT INTO zonas_riesgo (zona_id, ciudad, nombre, tipo_riesgo, nivel, nivel_base, fuente, geom)
VALUES ('f139f953-570c-44ab-a215-d6ab74450001', 'guayaquil', 'Zona de prueba aislada',
        'inundacion', 'verde', 'verde', 'prueba automatizada',
        ST_Multi(ST_MakeEnvelope(-79.923, -2.172, -79.921, -2.170, 4326)));
INSERT INTO puntos_seguros (punto_seguro_id, ciudad, nombre, tipo, geom)
VALUES ('f139f953-570c-44ab-a215-d6ab74450002', 'guayaquil', 'REFUGIO SIMULADO - SOLO PRUEBA',
        'albergue', ST_SetSRID(ST_MakePoint(-79.920, -2.169), 4326));

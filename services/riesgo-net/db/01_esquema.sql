-- DB-001 (#7) · Esquema geográfico de riesgo-net sobre PostGIS.
-- Idempotente: se puede ejecutar varias veces sin romper datos.
-- Convenciones: docs/convenciones.md (EPSG:4326, UTC, enums en minúsculas).

CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE IF NOT EXISTS ciudades (
    slug        text PRIMARY KEY
                CHECK (slug IN ('guayaquil', 'santo-domingo', 'esmeraldas', 'san-vicente', 'babahoyo')),
    nombre      text NOT NULL,
    provincia   text NOT NULL,
    tiene_costa boolean NOT NULL,  -- false => marea_m es null
    centro      geometry(Point, 4326) NOT NULL,
    limite      geometry(MultiPolygon, 4326) NOT NULL
);

CREATE TABLE IF NOT EXISTS zonas_riesgo (
    zona_id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    ciudad         text NOT NULL REFERENCES ciudades (slug),
    nombre         text NOT NULL,
    tipo_riesgo    text NOT NULL CHECK (tipo_riesgo IN ('inundacion', 'socavon', 'deslave')),
    nivel          text NOT NULL DEFAULT 'verde'
                   CHECK (nivel IN ('verde', 'amarillo', 'naranja', 'rojo')),
    fuente         text,
    geom           geometry(MultiPolygon, 4326) NOT NULL CHECK (ST_IsValid(geom)),
    actualizado_en timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS hundimientos (
    hundimiento_id   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    ciudad           text NOT NULL REFERENCES ciudades (slug),
    velocidad_mm_ano double precision NOT NULL,  -- negativo = se hunde
    fuente           text,
    geom             geometry(Point, 4326) NOT NULL,
    medido_en        timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS puntos_seguros (
    punto_seguro_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    ciudad          text NOT NULL REFERENCES ciudades (slug),
    nombre          text NOT NULL,
    tipo            text NOT NULL CHECK (tipo IN ('albergue', 'loma', 'escuela', 'cancha', 'otro')),
    geom            geometry(Point, 4326) NOT NULL
);

-- Índices espaciales GIST (ST_Intersects / ST_DWithin / vecino más cercano <->).
CREATE INDEX IF NOT EXISTS ix_ciudades_limite_gist      ON ciudades       USING gist (limite);
CREATE INDEX IF NOT EXISTS ix_zonas_riesgo_geom_gist    ON zonas_riesgo   USING gist (geom);
CREATE INDEX IF NOT EXISTS ix_hundimientos_geom_gist    ON hundimientos   USING gist (geom);
CREATE INDEX IF NOT EXISTS ix_puntos_seguros_geom_gist  ON puntos_seguros USING gist (geom);
-- Para GET /capas/{ciudad}/{tipo}.
CREATE INDEX IF NOT EXISTS ix_zonas_riesgo_ciudad_tipo  ON zonas_riesgo (ciudad, tipo_riesgo);

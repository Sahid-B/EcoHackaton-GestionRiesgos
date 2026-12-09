-- BACK-005 (#10) · Datos que alimentan el recálculo de zonas. Idempotente.

-- Nivel "de fondo" de la zona (el de los datos satelitales). El recálculo parte
-- de él y escribe el resultado en `nivel`. NULL = nunca recalculada: vale `nivel`.
-- Quien recargue capas debe poner nivel_base = NULL (o el nivel nuevo).
ALTER TABLE zonas_riesgo ADD COLUMN IF NOT EXISTS nivel_base text
    CHECK (nivel_base IN ('verde', 'amarillo', 'naranja', 'rojo'));

-- Última medición de lluvia/marea por ciudad (evento lluvia_extrema).
CREATE TABLE IF NOT EXISTS lluvias (
    ciudad         text PRIMARY KEY REFERENCES ciudades (slug),
    lluvia_mm_1h   double precision NOT NULL,
    lluvia_mm_24h  double precision NOT NULL,
    marea_m        double precision,           -- null en ciudades sin costa
    umbral_mm_1h   double precision NOT NULL,
    umbral_mm_24h  double precision NOT NULL,
    umbral_marea_m double precision,
    medido_en      timestamptz NOT NULL
);

-- Reportes ciudadanos confirmados (evento reporte_confirmado).
CREATE TABLE IF NOT EXISTS reportes_confirmados (
    reporte_id    uuid PRIMARY KEY,
    ciudad        text NOT NULL REFERENCES ciudades (slug),
    tipo_riesgo   text NOT NULL CHECK (tipo_riesgo IN ('inundacion', 'socavon', 'deslave')),
    geom          geometry(Point, 4326) NOT NULL,
    confirmado_en timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_reportes_confirmados_geom_gist ON reportes_confirmados USING gist (geom);

-- Idempotencia: un evento_id se procesa una sola vez (en la misma transacción que sus efectos).
CREATE TABLE IF NOT EXISTS eventos_procesados (
    evento_id    uuid PRIMARY KEY,
    procesado_en timestamptz NOT NULL DEFAULT now()
);

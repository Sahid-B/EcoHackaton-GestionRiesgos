-- BACK-006 (#11) · Esquema de usuarios-net sobre PostgreSQL. Idempotente.

CREATE TABLE IF NOT EXISTS usuarios (
    usuario_id    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    correo        text NOT NULL UNIQUE CHECK (correo = lower(correo)),  -- se guarda normalizado
    password_hash text NOT NULL,
    nombre        text NOT NULL,
    ciudad        text NOT NULL
                  CHECK (ciudad IN ('guayaquil', 'santo-domingo', 'esmeraldas', 'san-vicente', 'babahoyo')),
    rol           text NOT NULL DEFAULT 'ciudadano' CHECK (rol IN ('ciudadano', 'autoridad')),
    creado_en     timestamptz NOT NULL DEFAULT now()
);

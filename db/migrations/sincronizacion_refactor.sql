-- DOVI S.A.S. | Actualización del esquema public inspeccionado en Neon.
-- Aplicar en una ventana de mantenimiento, con el rol propietario.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '2min';
SET LOCAL search_path = public, pg_catalog;

-- Serializa ejecuciones de esta migración en la misma base de datos.
SELECT pg_advisory_xact_lock(87429, 1);

-- El código actual usa labor_empleado. Si aparecen asignaciones exclusivas
-- en la tabla antigua, revisarlas antes de conceder acceso a esas labores.
DO $$
BEGIN
  IF to_regclass('public.labor_empleados') IS NOT NULL THEN
    LOCK TABLE public.labor_empleados, public.labor_empleado IN SHARE MODE;
    IF EXISTS (
      SELECT 1
      FROM public.labor_empleados AS antigua
      WHERE NOT EXISTS (
        SELECT 1 FROM public.labor_empleado AS actual
        WHERE actual.id_labor = antigua.labor_id
          AND actual.id_empleado = antigua.empleado_id
      )
    ) THEN
      RAISE EXCEPTION 'Hay asignaciones exclusivas en labor_empleados; conciliar antes de migrar.';
    END IF;
  END IF;
END;
$$;

-- Las fechas históricas que no fueron registradas quedan NULL.
ALTER TABLE public.labores
  ADD COLUMN IF NOT EXISTS fecha_creacion TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS fecha_inicio TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS fecha_completada TIMESTAMPTZ;
ALTER TABLE public.labores
  ALTER COLUMN fecha_creacion SET DEFAULT NOW();

-- Renombrar conserva el estado de lectura, el default y el índice asociado.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_attribute
    WHERE attrelid = 'public.notificaciones'::regclass
      AND attname = 'leido' AND NOT attisdropped
  ) THEN
    IF EXISTS (
      SELECT 1 FROM pg_attribute
      WHERE attrelid = 'public.notificaciones'::regclass
        AND attname = 'leida' AND NOT attisdropped
    ) THEN
      RAISE EXCEPTION 'Coexisten notificaciones.leido y leida; conciliar los estados antes de migrar.';
    END IF;
    ALTER TABLE public.notificaciones RENAME COLUMN leido TO leida;
    IF to_regclass('public.idx_notificaciones_usuario') IS NOT NULL
       AND to_regclass('public.idx_notificaciones_usuario_leida') IS NULL THEN
      ALTER INDEX public.idx_notificaciones_usuario RENAME TO idx_notificaciones_usuario_leida;
    END IF;
  END IF;
END;
$$;

ALTER TABLE public.notificaciones
  ADD COLUMN IF NOT EXISTS tipo VARCHAR(30),
  ADD COLUMN IF NOT EXISTS titulo VARCHAR(120);
ALTER TABLE public.notificaciones ALTER COLUMN enlace TYPE VARCHAR(255);

-- Clasificación genérica para avisos históricos sin metadatos.
UPDATE public.notificaciones SET tipo = 'SISTEMA' WHERE tipo IS NULL;
UPDATE public.notificaciones SET titulo = 'Notificación' WHERE titulo IS NULL;
ALTER TABLE public.notificaciones
  ALTER COLUMN tipo SET NOT NULL,
  ALTER COLUMN titulo SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.notificaciones'::regclass AND conname = 'notificaciones_tipo_check'
  ) THEN
    ALTER TABLE public.notificaciones ADD CONSTRAINT notificaciones_tipo_check
      CHECK (tipo IN ('SOLICITUD_ESTADO', 'LABOR_ASIGNADA', 'LABOR_ESTADO', 'SISTEMA'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.notificaciones'::regclass AND conname = 'notificaciones_titulo_check'
  ) THEN
    ALTER TABLE public.notificaciones ADD CONSTRAINT notificaciones_titulo_check CHECK (BTRIM(titulo) <> '');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.notificaciones'::regclass AND conname = 'notificaciones_mensaje_check'
  ) THEN
    ALTER TABLE public.notificaciones ADD CONSTRAINT notificaciones_mensaje_check CHECK (BTRIM(mensaje) <> '');
  END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS public.labor_novedades (
  id_novedad SERIAL PRIMARY KEY,
  id_labor INTEGER NOT NULL REFERENCES public.labores(id_labor) ON DELETE CASCADE,
  id_empleado INTEGER NOT NULL REFERENCES public.usuarios(id_usuario),
  comentario VARCHAR(255) NOT NULL CHECK (BTRIM(comentario) <> ''),
  fecha_registro TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.password_reset_tokens (
  id_token SERIAL PRIMARY KEY,
  id_usuario INTEGER NOT NULL REFERENCES public.usuarios(id_usuario) ON DELETE CASCADE,
  token_hash VARCHAR(64) NOT NULL UNIQUE,
  expira_en TIMESTAMPTZ NOT NULL,
  usado BOOLEAN NOT NULL DEFAULT FALSE,
  fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notificaciones_usuario_leida
  ON public.notificaciones (id_usuario, leida, fecha_creacion DESC);
CREATE INDEX IF NOT EXISTS idx_labor_novedades_labor
  ON public.labor_novedades (id_labor, id_novedad DESC);
CREATE INDEX IF NOT EXISTS idx_password_reset_usuario
  ON public.password_reset_tokens (id_usuario, usado);
CREATE INDEX IF NOT EXISTS idx_password_reset_expira
  ON public.password_reset_tokens (expira_en);
CREATE INDEX IF NOT EXISTS idx_fincas_cliente ON public.fincas (id_cliente);
CREATE INDEX IF NOT EXISTS idx_solicitudes_cliente ON public.solicitudes (id_cliente, fecha_creacion DESC);
CREATE INDEX IF NOT EXISTS idx_labor_empleado_empleado ON public.labor_empleado (id_empleado);
CREATE INDEX IF NOT EXISTS idx_labores_solicitud ON public.labores (id_solicitud);
-- Si hay duplicados, aborta la transacción completa y conserva todas las filas.
CREATE UNIQUE INDEX IF NOT EXISTS idx_labores_solicitud_activa
  ON public.labores (id_solicitud) WHERE estado_labor <> 'CANCELADA';

COMMIT;

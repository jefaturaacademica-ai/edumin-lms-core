-- Refactorización de tabla `pagos` como fuente única de contratos, créditos, snapshot de paquete y vigencia explícita
-- Paso 1: Aditivo + Backfill completo de registros existentes (sin eliminar columnas legacy aún)

ALTER TABLE public.pagos
  ADD COLUMN IF NOT EXISTS paquete_id text,
  ADD COLUMN IF NOT EXISTS creditos jsonb NOT NULL DEFAULT '{"diplomados": 0, "cursos": 0}'::jsonb,
  ADD COLUMN IF NOT EXISTS fecha_vencimiento date,
  ADD COLUMN IF NOT EXISTS paquete_snapshot jsonb,
  ADD COLUMN IF NOT EXISTS detalle_financiero text;

CREATE INDEX IF NOT EXISTS idx_pagos_paquete_id ON public.pagos (paquete_id);
CREATE INDEX IF NOT EXISTS idx_pagos_fecha_vencimiento ON public.pagos (fecha_vencimiento);

-- 1. Copiar `metodo` -> `detalle_financiero` para todos los registros existentes
UPDATE public.pagos
SET detalle_financiero = metodo
WHERE detalle_financiero IS NULL
  AND metodo IS NOT NULL;

-- 2. Backfill de `paquete_id`, `paquete_snapshot`, `creditos` y `fecha_vencimiento` en contratos reales (excluye CARGO_EXTRA)
WITH contratos AS (
  SELECT
    p.id AS pago_id,
    p.profile_id,
    p.created_at,
    p.metodo,
    CASE
      WHEN p.metodo ~ '^(PAGARE_|CREDITO_).*\|' THEN
        NULLIF(substring(p.metodo FROM '\|(.*)$'), '')::jsonb
      ELSE NULL
    END AS metodo_json,
    pr.paquete_adquirido AS profile_paquete,
    pr.cupos_creditos AS profile_cupos,
    pr.prorroga_hasta AS profile_prorroga,
    ROW_NUMBER() OVER (PARTITION BY p.profile_id ORDER BY p.created_at ASC, p.id ASC) AS rn
  FROM public.pagos p
  LEFT JOIN public.profiles pr ON pr.id = p.profile_id
  WHERE COALESCE(p.metodo, '') NOT LIKE 'CARGO_EXTRA|%'
)
UPDATE public.pagos AS target
SET
  paquete_id = COALESCE(
    target.paquete_id,
    NULLIF(c.metodo_json->>'paquete', ''),
    NULLIF(c.metodo_json->>'paquete_adquirido', ''),
    NULLIF(c.profile_paquete, '')
  ),
  paquete_snapshot = COALESCE(
    target.paquete_snapshot,
    CASE
      WHEN c.rn = 1 AND c.profile_cupos ? 'paquete_snapshot' THEN c.profile_cupos->'paquete_snapshot'
      ELSE NULL
    END
  ),
  creditos = CASE
    WHEN target.creditos <> '{"diplomados": 0, "cursos": 0}'::jsonb THEN target.creditos
    WHEN c.rn = 1 AND c.profile_cupos IS NOT NULL THEN
      jsonb_build_object(
        'diplomados',
          COALESCE((c.profile_cupos->'diplomados'->>'asignados')::int, (c.profile_cupos->'paquete_snapshot'->>'creditosDiplomados')::int, 0)
          + COALESCE((c.profile_cupos->'diplomados'->>'adicionales')::int, 0),
        'cursos',
          COALESCE((c.profile_cupos->'cursos'->>'asignados')::int, (c.profile_cupos->'paquete_snapshot'->>'creditosCursos')::int, 0)
          + COALESCE((c.profile_cupos->'cursos'->>'adicionales')::int, 0),
        'diplomados_renovables',
          COALESCE((c.profile_cupos->'paquete_snapshot'->>'diplomadosRenovables')::boolean, false)
      )
    ELSE target.creditos
  END,
  fecha_vencimiento = COALESCE(
    target.fecha_vencimiento,
    GREATEST(
      (
        COALESCE(
          NULLIF(substring(c.metodo_json->>'fecha_compra' FROM '^\d{4}-\d{2}-\d{2}'), '')::date,
          c.created_at::date,
          CURRENT_DATE
        )
        + (
          COALESCE(
            NULLIF((c.metodo_json->>'duracionMeses')::int, 0),
            NULLIF((c.profile_cupos->'paquete_snapshot'->>'duracionMeses')::int, 0),
            12
          ) || ' months'
        )::interval
      )::date,
      COALESCE(
        NULLIF(substring(c.profile_prorroga::text FROM '^\d{4}-\d{2}-\d{2}'), '')::date,
        '1900-01-01'::date
      )
    )
  )
FROM contratos c
WHERE target.id = c.pago_id;

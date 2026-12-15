-- Actualizar formato oficial de `nro_pagare` a 7 dígitos: `YYYY-XXXXXXX` (ej: 2026-0000001)
-- Preserva el número correlativo de los pagarés ya creados que cumplen `YYYY-N+`, solo agregando los ceros a la izquierda hasta 7 dígitos.

-- 1. Normalizar a 7 dígitos los pagarés ya asignados con formato `YYYY-N+`
UPDATE public.pagos
SET nro_pagare =
  substring(nro_pagare FROM '^(\d{4})') || '-' ||
  LPAD((substring(nro_pagare FROM '-(\d+)$')::bigint)::text, 7, '0')
WHERE COALESCE(detalle_financiero, '') NOT LIKE 'CARGO_EXTRA|%'
  AND nro_pagare ~ '^\d{4}-\d+$'
  AND nro_pagare !~ '^\d{4}-\d{7}$';

-- 2. Asignar correlativo a cualquier fila de pagaré que aún no tenga `nro_pagare` válido
WITH max_por_anio AS (
  SELECT
    substring(nro_pagare FROM '^(\d{4})') AS anio,
    MAX(substring(nro_pagare FROM '-(\d+)$')::bigint) AS max_corr
  FROM public.pagos
  WHERE nro_pagare ~ '^\d{4}-\d{7}$'
  GROUP BY 1
),
faltantes AS (
  SELECT
    p.id,
    TO_CHAR(COALESCE(p.created_at, now()), 'YYYY') AS anio,
    ROW_NUMBER() OVER (
      PARTITION BY TO_CHAR(COALESCE(p.created_at, now()), 'YYYY')
      ORDER BY p.created_at ASC, p.id ASC
    ) AS rn
  FROM public.pagos p
  WHERE COALESCE(p.detalle_financiero, '') NOT LIKE 'CARGO_EXTRA|%'
    AND (p.nro_pagare IS NULL OR p.nro_pagare !~ '^\d{4}-\d{7}$')
),
asignados AS (
  SELECT
    f.id,
    f.anio || '-' || LPAD((COALESCE(m.max_corr, 0) + f.rn)::text, 7, '0') AS nuevo_pagare
  FROM faltantes f
  LEFT JOIN max_por_anio m ON m.anio = f.anio
)
UPDATE public.pagos AS p
SET nro_pagare = a.nuevo_pagare
FROM asignados a
WHERE p.id = a.id;

-- 3. Sincronizar `nro_pagare` dentro del JSON de `detalle_financiero`
UPDATE public.pagos
SET detalle_financiero =
  split_part(detalle_financiero, '|', 1) || '|' ||
  jsonb_set(
    NULLIF(substring(detalle_financiero FROM '\|(.*)$'), '')::jsonb,
    '{nro_pagare}',
    to_jsonb(nro_pagare),
    true
  )::text
WHERE detalle_financiero ~ '^(PAGARE_|CREDITO_).*\|'
  AND nro_pagare IS NOT NULL;

-- 4. Verificación: comprobar que el total de filas de pagarés coincide con las que tienen `YYYY-XXXXXXX`
SELECT
  COUNT(*) AS total_filas_pagares,
  COUNT(*) FILTER (WHERE nro_pagare ~ '^\d{4}-\d{7}$') AS con_pagare_valido_7_digitos,
  COUNT(*) FILTER (WHERE nro_pagare IS NULL OR nro_pagare !~ '^\d{4}-\d{7}$') AS sin_asignar_o_invalido
FROM public.pagos
WHERE COALESCE(detalle_financiero, '') NOT LIKE 'CARGO_EXTRA|%';

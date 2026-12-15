-- Normalizar solo los `nro_pagare` faltantes o con formato inválido, preservando intactos los que ya cumplen `YYYY-XXXXX`.
-- Además renombra `num_credito` -> `num_pagare` dentro del JSON de `detalle_financiero`.

WITH max_por_anio AS (
  SELECT
    substring(nro_pagare FROM '^(\d{4})') AS anio,
    MAX(substring(nro_pagare FROM '-(\d+)$')::int) AS max_corr
  FROM public.pagos
  WHERE nro_pagare ~ '^\d{4}-\d{5}$'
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
    AND (p.nro_pagare IS NULL OR p.nro_pagare !~ '^\d{4}-\d{5}$')
),
asignados AS (
  SELECT
    f.id,
    f.anio || '-' || LPAD((COALESCE(m.max_corr, 0) + f.rn)::text, 5, '0') AS nuevo_pagare
  FROM faltantes f
  LEFT JOIN max_por_anio m ON m.anio = f.anio
)
UPDATE public.pagos AS p
SET nro_pagare = a.nuevo_pagare
FROM asignados a
WHERE p.id = a.id;

-- Sincronizar `nro_pagare` y renombrar `num_credito` -> `num_pagare` en el JSON de `detalle_financiero`
UPDATE public.pagos
SET detalle_financiero =
  'PAGARE_' || COALESCE(
    NULLIF((NULLIF(substring(detalle_financiero FROM '\|(.*)$'), '')::jsonb)->>'num_pagare', ''),
    NULLIF((NULLIF(substring(detalle_financiero FROM '\|(.*)$'), '')::jsonb)->>'num_credito', ''),
    '1'
  ) || '|' || (
    (
      (NULLIF(substring(detalle_financiero FROM '\|(.*)$'), '')::jsonb)
      - 'num_credito'
      - 'creditos_snapshot'
    )
    || jsonb_build_object(
      'num_pagare', COALESCE(
        ((NULLIF(substring(detalle_financiero FROM '\|(.*)$'), '')::jsonb)->>'num_pagare')::int,
        ((NULLIF(substring(detalle_financiero FROM '\|(.*)$'), '')::jsonb)->>'num_credito')::int,
        1
      ),
      'nro_pagare', nro_pagare
    )
  )::text
WHERE detalle_financiero ~ '^(PAGARE_|CREDITO_).*\|'
  AND nro_pagare IS NOT NULL;

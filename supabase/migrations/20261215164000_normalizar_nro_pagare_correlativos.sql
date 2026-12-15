-- Normalizar correlativos de `nro_pagare` en `public.pagos` con formato oficial `YYYY-XXXXX` (00001, 00002, 00003, ...) sin huecos ni nulos
-- Solo aplica a contratos/pagarés (excluye CARGO_EXTRA|...)

WITH pagares_ordenados AS (
  SELECT
    id,
    created_at,
    metodo,
    detalle_financiero,
    TO_CHAR(COALESCE(created_at, now()), 'YYYY') AS anio,
    ROW_NUMBER() OVER (
      PARTITION BY TO_CHAR(COALESCE(created_at, now()), 'YYYY')
      ORDER BY created_at ASC, id ASC
    ) AS correlativo
  FROM public.pagos
  WHERE COALESCE(metodo, '') NOT LIKE 'CARGO_EXTRA|%'
    AND COALESCE(detalle_financiero, '') NOT LIKE 'CARGO_EXTRA|%'
),
pagares_formateados AS (
  SELECT
    id,
    metodo,
    detalle_financiero,
    anio || '-' || LPAD(correlativo::text, 5, '0') AS nuevo_pagare
  FROM pagares_ordenados
)
UPDATE public.pagos AS p
SET
  nro_pagare = pf.nuevo_pagare,
  metodo = CASE
    WHEN pf.metodo ~ '^(PAGARE_|CREDITO_).*\|' THEN
      split_part(pf.metodo, '|', 1) || '|' ||
      jsonb_set(
        NULLIF(substring(pf.metodo FROM '\|(.*)$'), '')::jsonb,
        '{nro_pagare}',
        to_jsonb(pf.nuevo_pagare),
        true
      )::text
    ELSE pf.metodo
  END,
  detalle_financiero = CASE
    WHEN pf.detalle_financiero ~ '^(PAGARE_|CREDITO_).*\|' THEN
      split_part(pf.detalle_financiero, '|', 1) || '|' ||
      jsonb_set(
        NULLIF(substring(pf.detalle_financiero FROM '\|(.*)$'), '')::jsonb,
        '{nro_pagare}',
        to_jsonb(pf.nuevo_pagare),
        true
      )::text
    ELSE pf.detalle_financiero
  END
FROM pagares_formateados pf
WHERE p.id = pf.id;

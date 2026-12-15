-- Convertir `public.pagos.detalle_financiero` de `text` (`PAGARE_X|{...}` / `CARGO_EXTRA|{...}` / texto plano) a `jsonb` puro,
-- eliminando campos redundantes (`num_pagare`, `num_credito`, `nro_pagare`, `paquete`, `paquete_nombre`, `ultimo_pago`, `creditos_snapshot`).

ALTER TABLE public.pagos
  ALTER COLUMN detalle_financiero TYPE jsonb
  USING (
    CASE
      WHEN detalle_financiero IS NULL OR trim(detalle_financiero) = '' THEN NULL
      WHEN detalle_financiero LIKE 'CARGO_EXTRA|%' THEN
        CASE
          WHEN trim(substring(detalle_financiero FROM '\|(.*)$')) LIKE '{%' THEN
            (
              trim(substring(detalle_financiero FROM '\|(.*)$'))::jsonb
              || jsonb_build_object('tipo', 'CARGO_EXTRA')
            )
          ELSE
            jsonb_build_object(
              'tipo', 'CARGO_EXTRA',
              'concepto', COALESCE(NULLIF(trim(substring(detalle_financiero FROM '\|(.*)$')), ''), 'Cargo extra')
            )
        END
      WHEN detalle_financiero ~ '^(PAGARE_|CREDITO_).*\|' THEN
        (
          (
            COALESCE(NULLIF(trim(substring(detalle_financiero FROM '\|(.*)$')), ''), '{}')::jsonb
            - 'num_pagare'
            - 'num_credito'
            - 'nro_pagare'
            - 'paquete'
            - 'paquete_nombre'
            - 'ultimo_pago'
            - 'creditos_snapshot'
          )
          || jsonb_build_object('tipo', 'PAGARE')
        )
      WHEN trim(detalle_financiero) LIKE '{%' THEN
        trim(detalle_financiero)::jsonb
      ELSE
        jsonb_build_object('tipo', 'OTRO', 'texto', detalle_financiero)
    END
  );

-- Normalizar recibos emitidos en `public.pagos` al formato oficial `REC-YYYY-XXXXX` (00001, 00002, 00003, ... por año)
-- Cubre tanto cuotas pagadas en `cuotas_recibos` como cargos extra (`CARGO_EXTRA|...`).

DO $$
DECLARE
  rec RECORD;
  anio_actual text;
  anio_ant text := '';
  corr integer := 0;
  prefijo text;
  json_obj jsonb;
  cuotas_arr jsonb;
  cuotas_rec jsonb;
  nuevo_recibos jsonb;
  idx integer;
  cuota_val text;
  nuevo_recibo text;
  ultimo_recibo text;
BEGIN
  FOR rec IN
    SELECT id, created_at, detalle_financiero
    FROM public.pagos
    WHERE detalle_financiero IS NOT NULL
    ORDER BY TO_CHAR(COALESCE(created_at, now()), 'YYYY') ASC, created_at ASC, id ASC
  LOOP
    anio_actual := TO_CHAR(COALESCE(rec.created_at, now()), 'YYYY');
    IF anio_actual <> anio_ant THEN
      anio_ant := anio_actual;
      corr := 0;
    END IF;

    -- Caso 1: CARGO_EXTRA|{...}
    IF rec.detalle_financiero LIKE 'CARGO_EXTRA|%' THEN
      BEGIN
        json_obj := NULLIF(substring(rec.detalle_financiero FROM '\|(.*)$'), '')::jsonb;
      EXCEPTION WHEN OTHERS THEN
        json_obj := NULL;
      END;

      IF json_obj IS NOT NULL THEN
        corr := corr + 1;
        nuevo_recibo := 'REC-' || anio_actual || '-' || LPAD(corr::text, 5, '0');
        json_obj := json_obj || jsonb_build_object('nro_recibo', nuevo_recibo);
        UPDATE public.pagos
        SET detalle_financiero = 'CARGO_EXTRA|' || json_obj::text
        WHERE id = rec.id;
      END IF;

    -- Caso 2: PAGARE_X|{...} o CREDITO_X|{...}
    ELSIF rec.detalle_financiero ~ '^(PAGARE_|CREDITO_).*\|' THEN
      prefijo := split_part(rec.detalle_financiero, '|', 1);
      BEGIN
        json_obj := NULLIF(substring(rec.detalle_financiero FROM '\|(.*)$'), '')::jsonb;
      EXCEPTION WHEN OTHERS THEN
        json_obj := NULL;
      END;

      IF json_obj IS NOT NULL THEN
        cuotas_arr := COALESCE(json_obj->'cuotas', '[]'::jsonb);
        cuotas_rec := COALESCE(json_obj->'cuotas_recibos', '{}'::jsonb);
        nuevo_recibos := '{}'::jsonb;
        ultimo_recibo := NULL;

        FOR idx IN 0 .. GREATEST(jsonb_array_length(cuotas_arr) - 1, -1) LOOP
          cuota_val := COALESCE(cuotas_arr->>idx, '0');
          IF cuota_val <> 'no corresponde' AND COALESCE(NULLIF(regexp_replace(cuota_val, '[^0-9.]', '', 'g'), '')::numeric, 0) > 0 THEN
            corr := corr + 1;
            nuevo_recibo := 'REC-' || anio_actual || '-' || LPAD(corr::text, 5, '0');
            ultimo_recibo := nuevo_recibo;
            nuevo_recibos := nuevo_recibos || jsonb_build_object(
              idx::text,
              COALESCE(cuotas_rec->(idx::text), '{}'::jsonb) || jsonb_build_object('nro_recibo', nuevo_recibo)
            );
          ELSIF cuotas_rec ? (idx::text) THEN
            nuevo_recibos := nuevo_recibos || jsonb_build_object(idx::text, cuotas_rec->(idx::text));
          END IF;
        END LOOP;

        json_obj := json_obj || jsonb_build_object('cuotas_recibos', nuevo_recibos);
        IF ultimo_recibo IS NOT NULL AND (json_obj ? 'ultimo_pago') THEN
          json_obj := jsonb_set(json_obj, '{ultimo_pago,nro_recibo}', to_jsonb(ultimo_recibo), true);
          json_obj := jsonb_set(json_obj, '{ultimo_pago,comprobante}', to_jsonb(ultimo_recibo), true);
        END IF;

        UPDATE public.pagos
        SET detalle_financiero = prefijo || '|' || json_obj::text
        WHERE id = rec.id;
      END IF;
    END IF;
  END LOOP;
END $$;

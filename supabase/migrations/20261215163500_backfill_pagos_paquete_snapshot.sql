-- Completar `paquete_snapshot` y `creditos` en `public.pagos` desde `public.paquetes` usando `to_jsonb(pk)` (a prueba de columnas opcionales)

WITH datos_paquete AS (
  SELECT
    p.id AS pago_id,
    p.creditos AS cur_creditos,
    COALESCE(p.paquete_id, pr.paquete_adquirido, 'COMPLETO') AS pkg_key,
    to_jsonb(pk) AS pk_json
  FROM public.pagos p
  LEFT JOIN public.profiles pr ON pr.id = p.profile_id
  LEFT JOIN public.paquetes pk
    ON UPPER(TRIM(pk.id)) = UPPER(TRIM(COALESCE(p.paquete_id, pr.paquete_adquirido)))
  WHERE p.paquete_snapshot IS NULL
    AND COALESCE(p.metodo, '') NOT LIKE 'CARGO_EXTRA|%'
)
UPDATE public.pagos AS target
SET
  paquete_id = COALESCE(target.paquete_id, NULLIF(dp.pk_json->>'id', ''), dp.pkg_key),
  paquete_snapshot = jsonb_build_object(
    'id', COALESCE(NULLIF(dp.pk_json->>'id', ''), dp.pkg_key),
    'nombre', COALESCE(NULLIF(dp.pk_json->>'nombre', ''), dp.pkg_key),
    'creditosDiplomados', COALESCE((dp.cur_creditos->>'diplomados')::int, (dp.pk_json->>'creditos_diplomados')::int, 1),
    'creditosCursos', COALESCE((dp.cur_creditos->>'cursos')::int, (dp.pk_json->>'creditos_cursos')::int, 3),
    'duracionMeses', COALESCE((dp.pk_json->>'duracion_meses')::int, 12),
    'diplomadosRenovables', COALESCE((dp.pk_json->>'diplomados_renovables')::boolean, UPPER(COALESCE(dp.pk_json->>'id', dp.pkg_key)) = 'ILIMITADO'),
    'incluyeModulares', COALESCE((dp.pk_json->>'incluye_modulares')::boolean, true),
    'certCip', COALESCE((dp.pk_json->>'cert_cip')::boolean, false),
    'certInternacional', COALESCE((dp.pk_json->>'cert_internacional')::boolean, false),
    'bolsaTrabajoRegular', COALESCE((dp.pk_json->>'bolsa_trabajo_regular')::boolean, true),
    'bolsaTrabajoExclusiva', COALESCE((dp.pk_json->>'bolsa_trabajo_exclusiva')::boolean, false),
    'dreambuilder', COALESCE((dp.pk_json->>'dreambuilder')::boolean, true)
  ),
  creditos = CASE
    WHEN target.creditos = '{"diplomados": 0, "cursos": 0}'::jsonb AND dp.pk_json IS NOT NULL THEN
      jsonb_build_object(
        'diplomados', COALESCE((dp.pk_json->>'creditos_diplomados')::int, 1),
        'cursos', COALESCE((dp.pk_json->>'creditos_cursos')::int, 3),
        'diplomados_renovables', COALESCE((dp.pk_json->>'diplomados_renovables')::boolean, UPPER(COALESCE(dp.pk_json->>'id', dp.pkg_key)) = 'ILIMITADO')
      )
    ELSE target.creditos
  END
FROM datos_paquete dp
WHERE target.id = dp.pago_id;

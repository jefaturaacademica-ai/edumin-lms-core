-- Corregir `creditos` y `paquete_snapshot` en `public.pagos` para todos los contratos (incluyendo `PA2026121401` y cualquier otro estudiante)
-- leyendo los beneficios reales desde `public.paquetes.beneficios` (jsonb) y los créditos propios de cada `paquete_id`.

UPDATE public.pagos AS target
SET
  creditos = jsonb_build_object(
    'diplomados', COALESCE(pk.creditos_diplomados, 0),
    'cursos', COALESCE(pk.creditos_cursos, 0),
    'diplomados_renovables', COALESCE((pk.beneficios->>'diplomados_renovables')::boolean, UPPER(pk.id) = 'ILIMITADO')
  ),
  paquete_snapshot = jsonb_build_object(
    'id', pk.id,
    'nombre', pk.nombre,
    'creditosDiplomados', COALESCE(pk.creditos_diplomados, 0),
    'creditosCursos', COALESCE(pk.creditos_cursos, 0),
    'duracionMeses', COALESCE(pk.duracion_meses, 12),
    'diplomadosRenovables', COALESCE((pk.beneficios->>'diplomados_renovables')::boolean, UPPER(pk.id) = 'ILIMITADO'),
    'incluyeModulares', COALESCE((pk.beneficios->>'incluye_modulares')::boolean, true),
    'certCip', COALESCE((pk.beneficios->>'cert_cip')::boolean, false),
    'certInternacional', COALESCE((pk.beneficios->>'cert_internacional')::boolean, false),
    'bolsaTrabajoRegular', COALESCE((pk.beneficios->>'bolsa_trabajo_regular')::boolean, true),
    'bolsaTrabajoExclusiva', COALESCE((pk.beneficios->>'bolsa_trabajo_exclusiva')::boolean, false),
    'dreambuilder', COALESCE((pk.beneficios->>'dreambuilder')::boolean, true)
  )
FROM public.paquetes AS pk
WHERE UPPER(TRIM(target.paquete_id)) = UPPER(TRIM(pk.id))
  AND COALESCE(target.detalle_financiero->>'tipo', '') <> 'CARGO_EXTRA';

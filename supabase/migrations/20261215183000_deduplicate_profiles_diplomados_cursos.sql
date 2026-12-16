-- Limpiar posibles duplicados existentes en `public.profiles.diplomados` y `public.profiles.cursos` (`jsonb`)
-- Conserva el elemento con mayor avance / completado / nota por título normalizado.

-- 1. Deduplicar `profiles.diplomados`
UPDATE public.profiles p
SET diplomados = (
  SELECT COALESCE(jsonb_agg(elem ORDER BY first_ord), '[]'::jsonb)
  FROM (
    SELECT DISTINCT ON (UPPER(TRIM(COALESCE(e->>'titulo', e->>'nombre', e->>'slug', e->>'id', ''))))
      e AS elem,
      ord AS first_ord
    FROM jsonb_array_elements(p.diplomados) WITH ORDINALITY AS t(e, ord)
    ORDER BY
      UPPER(TRIM(COALESCE(e->>'titulo', e->>'nombre', e->>'slug', e->>'id', ''))),
      COALESCE((e->>'completado')::boolean, false) DESC,
      COALESCE((e->>'avance')::numeric, 0) DESC,
      ord ASC
  ) dedup
)
WHERE jsonb_typeof(p.diplomados) = 'array'
  AND jsonb_array_length(p.diplomados) > 1;

-- 2. Deduplicar `profiles.cursos`
UPDATE public.profiles p
SET cursos = (
  SELECT COALESCE(jsonb_agg(elem ORDER BY first_ord), '[]'::jsonb)
  FROM (
    SELECT DISTINCT ON (UPPER(TRIM(COALESCE(e->>'titulo', e->>'nombre', e->>'codigo', e->>'id', ''))))
      e AS elem,
      ord AS first_ord
    FROM jsonb_array_elements(p.cursos) WITH ORDINALITY AS t(e, ord)
    ORDER BY
      UPPER(TRIM(COALESCE(e->>'titulo', e->>'nombre', e->>'codigo', e->>'id', ''))),
      COALESCE((e->>'completado')::boolean, false) DESC,
      COALESCE((e->>'avance')::numeric, 0) DESC,
      COALESCE((e->>'nota')::numeric, 0) DESC,
      ord ASC
  ) dedup
)
WHERE jsonb_typeof(p.cursos) = 'array'
  AND jsonb_array_length(p.cursos) > 1;

-- 3. Verificación: confirmar que no quedan duplicados en Supabase
SELECT
  COUNT(*) FILTER (
    WHERE jsonb_typeof(diplomados) = 'array'
      AND jsonb_array_length(diplomados) > (
        SELECT COUNT(DISTINCT UPPER(TRIM(COALESCE(e->>'titulo', e->>'nombre', e->>'slug', e->>'id', ''))))
        FROM jsonb_array_elements(diplomados) AS e
      )
  ) AS profiles_con_diplomados_duplicados,
  COUNT(*) FILTER (
    WHERE jsonb_typeof(cursos) = 'array'
      AND jsonb_array_length(cursos) > (
        SELECT COUNT(DISTINCT UPPER(TRIM(COALESCE(e->>'titulo', e->>'nombre', e->>'codigo', e->>'id', ''))))
        FROM jsonb_array_elements(cursos) AS e
      )
  ) AS profiles_con_cursos_duplicados
FROM public.profiles;

-- Convertir `public.profiles.diplomados` y `public.profiles.cursos` de `text` (`DIPLOMADOS_LIST|[...]` / `CURSOS_LIST|[...]`) a `jsonb` puro

ALTER TABLE public.profiles
  ALTER COLUMN diplomados DROP DEFAULT,
  ALTER COLUMN cursos DROP DEFAULT;

ALTER TABLE public.profiles
  ALTER COLUMN diplomados TYPE jsonb
  USING (
    CASE
      WHEN diplomados IS NULL OR trim(diplomados) = '' THEN '[]'::jsonb
      WHEN diplomados LIKE 'DIPLOMADOS_LIST|%' OR diplomados LIKE 'DIPLOMADOS_CONFIG|%' THEN
        COALESCE(NULLIF(trim(substring(diplomados FROM '\|(.*)$')), ''), '[]')::jsonb
      WHEN trim(diplomados) LIKE '[%' THEN
        trim(diplomados)::jsonb
      WHEN trim(diplomados) LIKE '{%' THEN
        COALESCE((trim(diplomados)::jsonb)->'lista', jsonb_build_array(trim(diplomados)::jsonb))
      ELSE '[]'::jsonb
    END
  ),
  ALTER COLUMN cursos TYPE jsonb
  USING (
    CASE
      WHEN cursos IS NULL OR trim(cursos) = '' THEN '[]'::jsonb
      WHEN cursos LIKE 'CURSOS_LIST|%' THEN
        COALESCE(NULLIF(trim(substring(cursos FROM '\|(.*)$')), ''), '[]')::jsonb
      WHEN trim(cursos) LIKE '[%' THEN
        trim(cursos)::jsonb
      WHEN trim(cursos) LIKE '{%' THEN
        COALESCE((trim(cursos)::jsonb)->'lista', jsonb_build_array(trim(cursos)::jsonb))
      ELSE '[]'::jsonb
    END
  );

ALTER TABLE public.profiles
  ALTER COLUMN diplomados SET DEFAULT '[]'::jsonb,
  ALTER COLUMN cursos SET DEFAULT '[]'::jsonb;

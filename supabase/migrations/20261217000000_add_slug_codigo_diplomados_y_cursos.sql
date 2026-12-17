-- Agregar columna slug_codigo (identificador numérico opaco de 8 dígitos) a diplomados_y_cursos
ALTER TABLE public.diplomados_y_cursos
  ADD COLUMN IF NOT EXISTS slug_codigo VARCHAR(16);

-- Poblar registros existentes que aún no tengan slug_codigo con un número aleatorio de 8 dígitos
UPDATE public.diplomados_y_cursos
SET slug_codigo = LPAD((FLOOR(RANDOM() * 90000000 + 10000000))::BIGINT::text, 8, '0')
WHERE slug_codigo IS NULL OR slug_codigo = '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_diplomados_y_cursos_slug_codigo
  ON public.diplomados_y_cursos (slug_codigo)
  WHERE slug_codigo IS NOT NULL;

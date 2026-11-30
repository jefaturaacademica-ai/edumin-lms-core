-- Paso 1: Agregar columna JSONB modulos a diplomados_y_cursos
ALTER TABLE public.diplomados_y_cursos
  ADD COLUMN IF NOT EXISTS modulos jsonb DEFAULT '[]'::jsonb;

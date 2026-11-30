-- Paso 3: Eliminar la columna redundante NombreModulo de public.lecciones
-- (Los nombres de módulo ahora viven centralizados en public.diplomados_y_cursos.modulos)
ALTER TABLE public.lecciones
  DROP COLUMN IF EXISTS "NombreModulo";

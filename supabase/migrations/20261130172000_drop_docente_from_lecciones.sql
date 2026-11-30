-- Eliminar la columna redundante Docente de public.lecciones
-- (El docente por módulo vive en public.diplomados_y_cursos.modulos y el de cursos/talleres en public.diplomados_y_cursos.docente)
ALTER TABLE public.lecciones
  DROP COLUMN IF EXISTS "Docente";

-- Migration: Remove redundant columns from public.modelos_certificados
-- - firmas: not rendered (signatures live in the background template image)
-- - fecha_creacion: redundant with created_at
-- - incluye_qr: stored in diseno_coordenadas->'qr'->>'visible'
-- - horas / creditos: resolved dynamically from diplomados_y_cursos or diseno_coordenadas
ALTER TABLE public.modelos_certificados
  DROP COLUMN IF EXISTS firmas,
  DROP COLUMN IF EXISTS fecha_creacion,
  DROP COLUMN IF EXISTS incluye_qr,
  DROP COLUMN IF EXISTS horas,
  DROP COLUMN IF EXISTS creditos;

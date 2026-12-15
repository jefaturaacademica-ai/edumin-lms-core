-- Paso B: Limpieza final de columnas legacy en `public.pagos` y `public.profiles`
-- IMPORTANTE: Ejecutar solo después de haber ejecutado las migraciones previas de backfill y normalización de pagarés.

ALTER TABLE public.pagos
  DROP COLUMN IF EXISTS metodo;

ALTER TABLE public.profiles
  DROP COLUMN IF EXISTS cupos_creditos,
  DROP COLUMN IF EXISTS paquete_adquirido,
  DROP COLUMN IF EXISTS prorroga_hasta;

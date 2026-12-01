-- Agrega la columna de última conexión a public.profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS ultima_conexion timestamptz;

-- Backfill inicial con la última autenticación registrada en auth.users
UPDATE public.profiles p
SET ultima_conexion = u.last_sign_in_at
FROM auth.users u
WHERE p.id = u.id
  AND p.ultima_conexion IS NULL
  AND u.last_sign_in_at IS NOT NULL;

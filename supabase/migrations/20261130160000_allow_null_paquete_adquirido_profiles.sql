-- Permitir que un estudiante en profiles pueda existir sin paquete asignado (NULL)
ALTER TABLE public.profiles
  ALTER COLUMN paquete_adquirido DROP NOT NULL,
  ALTER COLUMN paquete_adquirido SET DEFAULT NULL;

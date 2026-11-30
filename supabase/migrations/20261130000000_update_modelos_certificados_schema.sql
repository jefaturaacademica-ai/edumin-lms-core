-- Migration: Ensure public.modelos_certificados matches the exact fields used in production
CREATE TABLE IF NOT EXISTS public.modelos_certificados (
  id VARCHAR(100) PRIMARY KEY,
  nombre VARCHAR(255) NOT NULL,
  tipo VARCHAR(50) NOT NULL,
  orientacion VARCHAR(20) NOT NULL DEFAULT 'horizontal',
  horas VARCHAR(100),
  creditos VARCHAR(50),
  firmas TEXT[] DEFAULT ARRAY['Director Académico']::TEXT[],
  incluye_qr BOOLEAN DEFAULT true,
  es_predeterminado BOOLEAN DEFAULT false,
  imagen_fondo_url TEXT,
  asignacion_alcance VARCHAR(50) NOT NULL DEFAULT 'SUPERPLANTILLA_GLOBAL',
  recurso_asignado_nombre VARCHAR(255),
  recurso_asignado_id VARCHAR(100),
  recurso_asignado_codigo VARCHAR(100),
  diseno_coordenadas JSONB,
  fecha_creacion VARCHAR(20),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Si la tabla ya existía con la migración anterior, asegurar columnas faltantes
ALTER TABLE public.modelos_certificados
  ADD COLUMN IF NOT EXISTS creditos VARCHAR(50),
  ADD COLUMN IF NOT EXISTS recurso_asignado_codigo VARCHAR(100),
  ADD COLUMN IF NOT EXISTS diseno_coordenadas JSONB,
  ADD COLUMN IF NOT EXISTS fecha_creacion VARCHAR(20);

-- Habilitar RLS
ALTER TABLE public.modelos_certificados ENABLE ROW LEVEL SECURITY;

-- Lectura pública (necesaria para renderizar certificados de estudiantes y validación)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'modelos_certificados' AND policyname = 'Lectura publica de modelos de certificados'
  ) THEN
    CREATE POLICY "Lectura publica de modelos de certificados"
    ON public.modelos_certificados FOR SELECT
    USING (true);
  END IF;
END $$;

-- Control total solo para usuarios con rol administrativo en profiles.roles
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'modelos_certificados' AND policyname = 'Admin control total modelos_certificados'
  ) THEN
    CREATE POLICY "Admin control total modelos_certificados"
    ON public.modelos_certificados FOR ALL
    USING (
      EXISTS (
        SELECT 1 FROM public.profiles
        WHERE profiles.id = auth.uid()
          AND (profiles.roles->>'administrativo') IS NOT NULL
      )
    );
  END IF;
END $$;

import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

export interface ModeloCertificadoDTO {
  id: string;
  nombre: string;
  tipo: string;
  orientacion: string;
  horas?: string | null;
  creditos?: string | null;
  firmas?: string[];
  incluyeQr: boolean;
  esPredeterminado: boolean;
  imagenFondoUrl?: string | null;
  asignacionAlcance: string;
  recursoAsignadoNombre?: string | null;
  recursoAsignadoId?: string | null;
  recursoAsignadoCodigo?: string | null;
  disenoCoordenadas?: any;
  fechaCreacion?: string | null;
}

/**
 * Convierte una fila de `public.modelos_certificados` (snake_case) o de `audit_logs` (camelCase)
 * al formato unificado esperado por el frontend y las rutas de certificados.
 * Deriva `incluyeQr` desde `diseno_coordenadas.qr.visible` y `fechaCreacion` desde `created_at`.
 */
export function mapDbRowToModelo(row: any): ModeloCertificadoDTO {
  const diseno = row.diseno_coordenadas !== undefined ? row.diseno_coordenadas : row.disenoCoordenadas;
  const qrVisible =
    diseno?.qr?.visible !== undefined
      ? Boolean(diseno.qr.visible)
      : row.incluye_qr !== undefined
        ? Boolean(row.incluye_qr)
        : Boolean(row.incluyeQr ?? true);

  return {
    id: String(row.id),
    nombre: String(row.nombre || ''),
    tipo: String(row.tipo || 'CURSO'),
    orientacion: String(row.orientacion || 'horizontal'),
    horas: row.horas ?? null,
    creditos: row.creditos ?? null,
    firmas: Array.isArray(row.firmas) ? row.firmas : [],
    incluyeQr: qrVisible,
    esPredeterminado:
      row.es_predeterminado !== undefined
        ? Boolean(row.es_predeterminado)
        : Boolean(row.esPredeterminado ?? false),
    imagenFondoUrl: row.imagen_fondo_url !== undefined ? row.imagen_fondo_url : (row.imagenFondoUrl ?? null),
    asignacionAlcance: String(row.asignacion_alcance || row.asignacionAlcance || 'SUPERPLANTILLA_GLOBAL'),
    recursoAsignadoNombre:
      row.recurso_asignado_nombre !== undefined
        ? row.recurso_asignado_nombre
        : (row.recursoAsignadoNombre ?? null),
    recursoAsignadoId:
      row.recurso_asignado_id !== undefined ? row.recurso_asignado_id : (row.recursoAsignadoId ?? null),
    recursoAsignadoCodigo:
      row.recurso_asignado_codigo !== undefined
        ? row.recurso_asignado_codigo
        : (row.recursoAsignadoCodigo ?? null),
    disenoCoordenadas: diseno ?? undefined,
    fechaCreacion:
      row.fecha_creacion !== undefined
        ? row.fecha_creacion
        : (row.fechaCreacion ?? (row.created_at ? String(row.created_at).split('T')[0] : null)),
  };
}

/**
 * Convierte un objeto `ModeloCertificado` del frontend (camelCase) a las columnas limpias
 * de `public.modelos_certificados` (sin `firmas`, `fecha_creacion`, `incluye_qr`, `horas`, `creditos`).
 */
export function mapModeloToDbRow(modelo: any) {
  const rawDiseno = modelo.disenoCoordenadas ?? modelo.diseno_coordenadas ?? null;
  let disenoNormalizado = rawDiseno;
  if (rawDiseno && typeof rawDiseno === 'object') {
    const qrFlag = modelo.incluyeQr ?? modelo.incluye_qr;
    if (qrFlag !== undefined && (!rawDiseno.qr || rawDiseno.qr.visible === undefined)) {
      disenoNormalizado = {
        ...rawDiseno,
        qr: { ...(rawDiseno.qr || {}), visible: Boolean(qrFlag) },
      };
    }
  }

  return {
    id: String(modelo.id),
    nombre: String(modelo.nombre || ''),
    tipo: String(modelo.tipo || 'CURSO'),
    orientacion: String(modelo.orientacion || 'horizontal'),
    es_predeterminado: Boolean(modelo.esPredeterminado ?? modelo.es_predeterminado ?? false),
    imagen_fondo_url: modelo.imagenFondoUrl ?? modelo.imagen_fondo_url ?? null,
    asignacion_alcance: String(modelo.asignacionAlcance || modelo.asignacion_alcance || 'SUPERPLANTILLA_GLOBAL'),
    recurso_asignado_nombre: modelo.recursoAsignadoNombre ?? modelo.recurso_asignado_nombre ?? null,
    recurso_asignado_id: modelo.recursoAsignadoId ?? modelo.recurso_asignado_id ?? null,
    recurso_asignado_codigo: modelo.recursoAsignadoCodigo ?? modelo.recurso_asignado_codigo ?? null,
    diseno_coordenadas: disenoNormalizado,
    updated_at: new Date().toISOString(),
  };
}

/**
 * Obtiene los modelos de certificados desde `public.modelos_certificados`
 * (con respaldo temporal en `audit_logs` mientras la tabla aún no exista o esté vacía).
 * No devuelve modelos arbitrarios hardcodeados.
 */
export async function obtenerModelosCertificados(adminClient?: ReturnType<typeof createAdminClient>) {
  const admin = adminClient ?? createAdminClient();

  const { data: tableData, error: tableErr } = await admin
    .from('modelos_certificados')
    .select('*')
    .order('created_at', { ascending: false });

  if (!tableErr && Array.isArray(tableData) && tableData.length > 0) {
    return {
      modelos: tableData.map(mapDbRowToModelo),
      fuente: 'tabla_dedicada' as const,
      tablaExiste: true,
    };
  }

  const tablaExiste = !tableErr || (tableErr.code !== 'PGRST205' && tableErr.code !== '42P01');

  const { data: logData, error: logErr } = await admin
    .from('audit_logs')
    .select('detalles, created_at')
    .eq('accion', 'CONFIG_MODELOS_CERTIFICADOS')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!logErr && Array.isArray(logData?.detalles?.modelos) && logData.detalles.modelos.length > 0) {
    return {
      modelos: logData.detalles.modelos.map(mapDbRowToModelo),
      fuente: 'supabase_audit_config' as const,
      tablaExiste,
    };
  }

  return {
    modelos: [] as ModeloCertificadoDTO[],
    fuente: 'vacio' as const,
    tablaExiste,
  };
}

/**
 * Verifica que el solicitante tenga sesión activa y rol administrativo en `profiles.roles`.
 */
export async function requireAdminSession() {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { ok: false as const, status: 401, error: 'No autorizado. Inicie sesión.' };
  }

  const admin = createAdminClient();
  let { data: profile } = await admin
    .from('profiles')
    .select('id, email, roles')
    .eq('id', user.id)
    .maybeSingle();

  if (!profile && user.email) {
    const { data: pByEmail } = await admin
      .from('profiles')
      .select('id, email, roles')
      .ilike('email', user.email.trim())
      .maybeSingle();
    profile = pByEmail;
  }

  const rolesObj = profile?.roles && typeof profile.roles === 'object' ? (profile.roles as any) : null;
  if (!rolesObj?.administrativo) {
    return {
      ok: false as const,
      status: 403,
      error: 'Acceso denegado. Se requiere rol administrativo.',
    };
  }

  return {
    ok: true as const,
    user,
    email: profile?.email || user.email || 'admin@edumin.pe',
    admin,
  };
}

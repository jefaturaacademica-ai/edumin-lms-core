import fs from 'fs';
import path from 'path';
import { createAdminClient } from '@/lib/supabase/admin';
import { PaqueteDefinicion, PAQUETES_DEFAULT } from '@/lib/types/paquetes';

export type { PaqueteDefinicion };
export { PAQUETES_DEFAULT };

const FILE_PATH = path.join(process.cwd(), 'lib', 'data', 'paquetesConfig.json');

function rowToPaquete(row: any): PaqueteDefinicion {
  const b = row.beneficios && typeof row.beneficios === 'object' ? row.beneficios : {};
  const id = String(row.id);

  return {
    id,
    nombre: String(row.nombre || id),
    descripcion: String(row.descripcion || ''),
    precioContado: Number(row.precio_contado ?? 0),
    precioCuotas: Number(row.precio_cuotas ?? 0),
    cuotasSugeridas: Number(row.cuotas_sugeridas ?? 1),
    creditosDiplomados: Number(row.creditos_diplomados ?? 1),
    creditosCursos: Number(row.creditos_cursos ?? 0),
    duracionMeses: Number(row.duracion_meses ?? (id === 'ILIMITADO' ? 24 : 12)),
    diplomadosRenovables: Boolean(b.diplomados_renovables ?? row.diplomados_renovables ?? (id === 'ILIMITADO')),
    incluyeModulares: (b.incluye_modulares ?? row.incluye_modulares) !== false,
    certCip: Boolean(b.cert_cip ?? row.cert_cip),
    certInternacional: Boolean(b.cert_internacional ?? row.cert_internacional),
    bolsaTrabajoRegular: (b.bolsa_trabajo_regular ?? row.bolsa_trabajo_regular) !== false,
    bolsaTrabajoExclusiva: Boolean(b.bolsa_trabajo_exclusiva ?? row.bolsa_trabajo_exclusiva),
    dreambuilder: (b.dreambuilder ?? row.dreambuilder) !== false,
    esPersonalizado: !['COMPLETO', 'FULL', 'ILIMITADO'].includes(id),
    ...(row.items_por_defecto ? {
      itemsPorDefecto: row.items_por_defecto,
      cursoPorDefecto: row.items_por_defecto?.cursos?.[0] || null,
    } : row.curso_por_defecto ? {
      cursoPorDefecto: row.curso_por_defecto,
      itemsPorDefecto: { cursos: [row.curso_por_defecto], diplomados: [] },
    } : {}),
  };
}

function getItemsPorDefecto(pkg: PaqueteDefinicion) {
  return pkg.itemsPorDefecto
    ? pkg.itemsPorDefecto
    : pkg.cursoPorDefecto
      ? { cursos: [pkg.cursoPorDefecto], diplomados: [] }
      : null;
}

function paqueteToRow(pkg: PaqueteDefinicion) {
  return {
    id: pkg.id,
    nombre: pkg.nombre,
    descripcion: pkg.descripcion || '',
    precio_contado: Number(pkg.precioContado ?? 0),
    precio_cuotas: Number(pkg.precioCuotas ?? 0),
    cuotas_sugeridas: Number(pkg.cuotasSugeridas ?? 1),
    creditos_diplomados: Number(pkg.creditosDiplomados ?? 1),
    creditos_cursos: Number(pkg.creditosCursos ?? 0),
    duracion_meses: Number(pkg.duracionMeses ?? (pkg.id === 'ILIMITADO' ? 24 : 12)),
    beneficios: {
      diplomados_renovables: Boolean(pkg.diplomadosRenovables ?? (pkg.id === 'ILIMITADO')),
      incluye_modulares: pkg.incluyeModulares !== false,
      cert_cip: Boolean(pkg.certCip),
      cert_internacional: Boolean(pkg.certInternacional),
      bolsa_trabajo_regular: pkg.bolsaTrabajoRegular !== false,
      bolsa_trabajo_exclusiva: Boolean(pkg.bolsaTrabajoExclusiva),
      dreambuilder: pkg.dreambuilder !== false,
    },
    items_por_defecto: getItemsPorDefecto(pkg),
    updated_at: new Date().toISOString(),
  };
}

function paqueteToLegacyRow(pkg: PaqueteDefinicion, orden: number) {
  return {
    id: pkg.id,
    nombre: pkg.nombre,
    descripcion: pkg.descripcion || '',
    precio_contado: Number(pkg.precioContado ?? 0),
    precio_cuotas: Number(pkg.precioCuotas ?? 0),
    cuotas_sugeridas: Number(pkg.cuotasSugeridas ?? 1),
    creditos_diplomados: Number(pkg.creditosDiplomados ?? 1),
    creditos_cursos: Number(pkg.creditosCursos ?? 0),
    duracion_meses: Number(pkg.duracionMeses ?? (pkg.id === 'ILIMITADO' ? 24 : 12)),
    diplomados_renovables: Boolean(pkg.diplomadosRenovables ?? (pkg.id === 'ILIMITADO')),
    incluye_modulares: pkg.incluyeModulares !== false,
    cert_cip: Boolean(pkg.certCip),
    cert_internacional: Boolean(pkg.certInternacional),
    bolsa_trabajo_regular: pkg.bolsaTrabajoRegular !== false,
    bolsa_trabajo_exclusiva: Boolean(pkg.bolsaTrabajoExclusiva),
    dreambuilder: pkg.dreambuilder !== false,
    es_personalizado: Boolean(pkg.esPersonalizado),
    items_por_defecto: getItemsPorDefecto(pkg),
    orden,
    updated_at: new Date().toISOString(),
  };
}

/**
 * Obtiene la lista completa de paquetes configurados
 */
export async function obtenerConfiguracionPaquetes(): Promise<Record<string, PaqueteDefinicion>> {
  const admin = createAdminClient();

  // 1. Intentar desde la tabla dedicada public.paquetes
  try {
    const { data: rows, error } = await admin
      .from('paquetes')
      .select('*')
      .order('created_at', { ascending: true });

    if (!error && Array.isArray(rows) && rows.length > 0) {
      const dict: Record<string, PaqueteDefinicion> = {};
      for (const r of rows) {
        dict[r.id] = rowToPaquete(r);
      }
      return dict;
    }
  } catch (err) {
    console.warn('Tabla public.paquetes aún no disponible, usando respaldo audit_logs:', err);
  }

  // 2. Respaldo desde audit_logs
  try {
    const { data } = await admin
      .from('audit_logs')
      .select('detalles')
      .eq('accion', 'CONFIGURACION_PAQUETES')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (data?.detalles?.paquetes && typeof data.detalles.paquetes === 'object') {
      return { ...PAQUETES_DEFAULT, ...data.detalles.paquetes };
    }
  } catch (err) {
    console.warn('Advertencia al consultar paquetes en Supabase:', err);
  }

  // 3. Fallback a archivo local
  try {
    if (fs.existsSync(FILE_PATH)) {
      const raw = fs.readFileSync(FILE_PATH, 'utf-8');
      const parsed = JSON.parse(raw);
      return { ...PAQUETES_DEFAULT, ...parsed };
    }
  } catch (err) {
    console.error('Error leyendo paquetesConfig.json:', err);
  }

  return { ...PAQUETES_DEFAULT };
}

/**
 * Guarda la configuración de paquetes en public.paquetes, audit_logs y localmente
 */
export async function guardarConfiguracionPaquetes(paquetes: Record<string, PaqueteDefinicion>): Promise<boolean> {
  const admin = createAdminClient();

  // 1. Guardar localmente (en entornos con FS escribible)
  try {
    const dir = path.dirname(FILE_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(FILE_PATH, JSON.stringify(paquetes, null, 2), 'utf-8');
  } catch {
    // En Vercel el filesystem es de solo lectura
  }

  // 2. Sincronizar con la tabla dedicada public.paquetes (upsert + eliminar códigos removidos/renombrados)
  try {
    const lista = Object.values(paquetes);
    const rows = lista.map((pkg) => paqueteToRow(pkg));

    if (rows.length > 0) {
      let { error: upsertErr } = await admin
        .from('paquetes')
        .upsert(rows, { onConflict: 'id' });

      // Compatibilidad durante la transición si la columna `beneficios` aún no se ha creado en Supabase
      if (upsertErr && /beneficios/i.test(upsertErr.message || '')) {
        console.warn('Columna beneficios aún no existe en public.paquetes; usando columnas anteriores.');
        const legacyRows = lista.map((pkg, idx) => paqueteToLegacyRow(pkg, idx + 1));
        const retry = await admin.from('paquetes').upsert(legacyRows, { onConflict: 'id' });
        upsertErr = retry.error;
      }

      // Si la columna items_por_defecto aún no fue agregada en Supabase, reintentar sin ella
      if (upsertErr && /items_por_defecto/i.test(upsertErr.message || '')) {
        console.warn('Columna items_por_defecto no existe en public.paquetes; ejecutando upsert sin ella.');
        const rowsSinItems = rows.map(({ items_por_defecto: _ignored, ...rest }) => rest);
        const retry = await admin.from('paquetes').upsert(rowsSinItems, { onConflict: 'id' });
        upsertErr = retry.error;
      }

      if (!upsertErr) {
        const idsActivos = new Set(lista.map(p => p.id));
        const { data: existentes } = await admin.from('paquetes').select('id');
        const idsABorrar = (existentes || []).map((r: any) => r.id).filter((id: string) => !idsActivos.has(id));
        if (idsABorrar.length > 0) {
          await admin.from('paquetes').delete().in('id', idsABorrar);
        }
      }
    }
  } catch (err) {
    console.warn('Advertencia sincronizando tabla public.paquetes:', err);
  }

  // 3. Guardar también en audit_logs como historial/respaldo
  try {
    await admin.from('audit_logs').insert({
      usuario_email: 'sistema@edumin.pe',
      accion: 'CONFIGURACION_PAQUETES',
      detalles: {
        paquetes,
        actualizado_en: new Date().toISOString()
      }
    });
  } catch (err) {
    console.warn('Advertencia guardando paquetes en Supabase audit_logs:', err);
  }

  return true;
}

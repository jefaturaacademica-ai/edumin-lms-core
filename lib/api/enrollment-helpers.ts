import { SupabaseClient } from '@supabase/supabase-js';

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

export function parseJsonList(raw: unknown, prefix: string): any[] {
  if (Array.isArray(raw)) return raw;
  if (typeof raw !== 'string') return [];
  const clean = raw.startsWith(prefix) ? raw.slice(prefix.length) : raw;
  try {
    const parsed = JSON.parse(clean);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function buildDiplomadoEntry(
  admin: SupabaseClient,
  tituloOrSlug: string,
  fechaInscripcion: string
) {
  const clean = String(tituloOrSlug || '').trim();
  const upper = clean.toUpperCase();
  const slug = slugify(clean);

  const { data: catalogItem } = await admin
    .from('diplomados_y_cursos')
    .select('id, slug, titulo, modulos')
    .or(`slug.eq.${slug},titulo.ilike.${upper}`)
    .limit(1)
    .maybeSingle();

  const rawModulos = Array.isArray(catalogItem?.modulos) ? catalogItem.modulos : [];
  const modulos = rawModulos.map((m: any, idx: number) => ({
    id: m?.id || m?.codigo || `MÓDULO ${String(idx + 1).padStart(2, '0')}`,
    codigo: m?.codigo || m?.id || `MÓDULO ${String(idx + 1).padStart(2, '0')}`,
    nombre: m?.nombre || m?.titulo || `Módulo ${idx + 1}`,
    nota: 0,
    completado: false,
  }));

  return {
    id: catalogItem?.slug || catalogItem?.id || slug,
    slug: catalogItem?.slug || slug,
    titulo: catalogItem?.titulo || upper,
    avance: 0,
    fecha_inscripcion: fechaInscripcion,
    modulos,
  };
}

export async function buildCursoEntry(
  admin: SupabaseClient,
  tituloOrSlug: string,
  fechaInscripcion: string,
  esRegalo = false
) {
  const clean = String(tituloOrSlug || '').trim();
  const upper = clean.toUpperCase();
  const slug = slugify(clean);

  const { data: catalogItem } = await admin
    .from('diplomados_y_cursos')
    .select('id, slug, codigo, titulo, tipo, categoria, horas, duracion')
    .or(`slug.eq.${slug},titulo.ilike.${upper},codigo.ilike.${upper}`)
    .limit(1)
    .maybeSingle();

  return {
    id: catalogItem?.slug || catalogItem?.id || slug,
    slug: catalogItem?.slug || slug,
    codigo: catalogItem?.codigo || slug.toUpperCase(),
    titulo: catalogItem?.titulo || upper,
    tipo: catalogItem?.tipo || 'CURSO',
    categoria: catalogItem?.categoria || 'Curso',
    horas: catalogItem?.horas || '',
    duracion: catalogItem?.duracion || '',
    avance: 0,
    nota: 0,
    completado: false,
    esRegalo,
    fecha_inscripcion: fechaInscripcion,
  };
}

export async function getPaqueteInfo(admin: SupabaseClient, paqueteId: string) {
  const cleanId = String(paqueteId || 'COMPLETO').trim().toUpperCase();
  const { data: pkg } = await admin
    .from('paquetes')
    .select('*')
    .or(`id.eq.${cleanId},nombre.ilike.%${cleanId}%`)
    .limit(1)
    .maybeSingle();

  const duracionMeses = Number(pkg?.duracion_meses ?? pkg?.duracionMeses ?? 12);
  const creditosCursos = Number(pkg?.creditos_cursos ?? pkg?.creditosCursos ?? 0);
  const creditosDiplomados = Number(pkg?.creditos_diplomados ?? pkg?.creditosDiplomados ?? 1);
  const diplomadosRenovables = Boolean(pkg?.diplomados_renovables ?? pkg?.diplomadosRenovables ?? false);

  const snapshot = pkg
    ? {
        id: pkg.id,
        nombre: pkg.nombre || `PAQUETE ${pkg.id}`,
        certCip: Boolean(pkg.cert_cip ?? pkg.certCip),
        dreambuilder: Boolean(pkg.dreambuilder),
        duracionMeses,
        creditosCursos,
        incluyeModulares: Boolean(pkg.incluye_modulares ?? pkg.incluyeModulares),
        certInternacional: Boolean(pkg.cert_internacional ?? pkg.certInternacional),
        creditosDiplomados,
        bolsaTrabajoRegular: Boolean(pkg.bolsa_trabajo_regular ?? pkg.bolsaTrabajoRegular),
        diplomadosRenovables,
        bolsaTrabajoExclusiva: Boolean(pkg.bolsa_trabajo_exclusiva ?? pkg.bolsaTrabajoExclusiva),
      }
    : {
        id: cleanId,
        nombre: `PAQUETE ${cleanId}`,
        duracionMeses,
        creditosCursos,
        creditosDiplomados,
        diplomadosRenovables,
      };

  const creditos = {
    cursos: creditosCursos,
    diplomados: creditosDiplomados,
    diplomados_renovables: diplomadosRenovables,
  };

  const vencimientoDate = new Date();
  vencimientoDate.setMonth(vencimientoDate.getMonth() + duracionMeses);
  const fechaVencimiento = vencimientoDate.toISOString().split('T')[0];

  return {
    paquete_id: snapshot.id,
    paquete_snapshot: snapshot,
    creditos,
    fecha_vencimiento: fechaVencimiento,
  };
}

export function buildDetalleFinanciero(params: {
  tipo?: string;
  programa: string;
  numCuotas: number;
  pagoInicial: number;
  saldoPendiente: number;
  metodoPago?: string;
  nroRecibo?: string;
  nroOperacion?: string | null;
}) {
  const {
    tipo = 'PAGARE',
    programa,
    numCuotas,
    pagoInicial,
    saldoPendiente,
    metodoPago = 'Transferencia / Web',
    nroRecibo,
    nroOperacion = null,
  } = params;

  const clampedCuotas = Math.min(6, Math.max(1, numCuotas));
  const cuotas = Array.from({ length: 6 }, (_, i) => {
    if (i === 0) return String(pagoInicial);
    if (i < clampedCuotas) return '0';
    return 'no corresponde';
  });

  const hoy = new Date();
  const fechas_vencimiento = Array.from({ length: clampedCuotas }, (_, i) => {
    const d = new Date(hoy);
    d.setMonth(d.getMonth() + i);
    return d.toISOString().split('T')[0];
  });

  const cuotas_recibos: Record<string, any> = {};
  if (pagoInicial > 0) {
    cuotas_recibos['0'] = {
      fecha: hoy.toISOString(),
      metodo: metodoPago,
      nro_recibo: nroRecibo || `REC-${hoy.getFullYear()}-API`,
      nro_operacion: nroOperacion,
    };
  }

  return {
    tipo,
    cuotas,
    programa,
    total_deuda: saldoPendiente,
    total_pagado: pagoInicial,
    cuotas_recibos,
    fechas_vencimiento,
  };
}

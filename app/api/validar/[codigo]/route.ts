import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { derivePaymentStateForCredits, evaluarReglasCertificados, parseFechaCertificadoMs } from '@/lib/utils/credits';

function normPrograma(str?: string | null): string {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^diplomado\s+(en\s+)?/i, '')
    .replace(/[^a-z0-9]/g, '');
}

function creditoAsociadoPagado(pagos: any[], programaTitulo?: string | null): boolean | null {
  const targetNorm = normPrograma(programaTitulo);
  if (!targetNorm || !Array.isArray(pagos) || pagos.length === 0) return null;

  for (const pag of pagos) {
    if (!pag || typeof pag.metodo !== 'string' || (!pag.metodo.startsWith('PAGARE_') && !pag.metodo.startsWith('CREDITO_'))) continue;
    try {
      const parsed = JSON.parse(pag.metodo.substring(pag.metodo.indexOf('|') + 1).trim());
      const progNorm = normPrograma(parsed?.programa);
      if (progNorm && (progNorm === targetNorm || progNorm.includes(targetNorm) || targetNorm.includes(progNorm))) {
        const cuotasArr: string[] = Array.isArray(parsed.cuotas) ? parsed.cuotas : [];
        const tienePendiente = cuotasArr.some((c) => c !== 'no corresponde' && Number(c) === 0);
        const deuda = parsed.total_deuda !== undefined ? Number(parsed.total_deuda) : 0;
        return deuda <= 0 && !tienePendiente;
      }
    } catch {
      // ignore
    }
  }
  return null;
}

async function verificarHabilitacionCertificado(admin: ReturnType<typeof createAdminClient>, certData: any): Promise<boolean> {
  if (certData.habilitado === false || certData.estado === 'Retenido_Deuda' || certData.estado === 'Anulado' || certData.estado_financiero_al_dia === false) {
    return false;
  }

  const tipoUpper = String(certData.tipo || '').toUpperCase();
  if (tipoUpper !== 'MODULAR' && tipoUpper !== 'DIPLOMA') {
    return true;
  }

  const docCert = certData.numero_documento || certData.numero_documento;
  if (!docCert) return true;

  try {
    const [{ data: profile }, { data: pagos }] = await Promise.all([
      admin
        .from('profiles')
        .select('id, numero_documento, bloqueado, cuotas_pagadas, paquete_adquirido')
        .eq('numero_documento', docCert)
        .maybeSingle(),
      admin
        .from('pagos')
        .select('*')
        .eq('numero_documento', docCert)
    ]);

    if (!profile) return true;

    const pagadoPorPrograma = creditoAsociadoPagado(pagos || [], certData.programa_titulo);
    if (pagadoPorPrograma === true) return true;

    const paymentState = derivePaymentStateForCredits({
      pagos: pagos || [],
      profile,
    });
    const reglas = evaluarReglasCertificados({
      cuotasPagadas: paymentState.cuotasPagadas,
      cuotasTotales: paymentState.cuotasTotales,
      tipoPago: paymentState.tipoPago,
    });
    if (reglas.sinRestriccionPago) return true;

    if (tipoUpper === 'DIPLOMA') {
      return reglas.cuotasPagadas >= reglas.cuotasTotales;
    }

    // MODULAR: verificar posición cronológica frente al límite habilitado por cuota
    const { data: modularesDni } = await admin
      .from('certificaciones')
      .select('codigo_verificacion, fecha_emision, created_at')
      .eq('numero_documento', docCert)
      .eq('tipo', 'MODULAR');

    if (Array.isArray(modularesDni) && modularesDni.length > 0) {
      const ordenados = [...modularesDni].sort((a: any, b: any) => {
        const msA = parseFechaCertificadoMs(a.created_at || a.fecha_emision) ?? 0;
        const msB = parseFechaCertificadoMs(b.created_at || b.fecha_emision) ?? 0;
        return msA - msB;
      });
      const rank = ordenados.findIndex((m: any) => m.codigo_verificacion === certData.codigo_verificacion);
      if (rank >= 0) {
        return rank < reglas.limiteModularesPorCuota;
      }
    }
  } catch {
    // Si falla la consulta auxiliar, respetar estado_financiero_al_dia ya validado arriba
  }

  return true;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ codigo: string }> }
) {
  try {
    const { codigo } = await params;
    const codigoNormalizado = (codigo || '').trim().toUpperCase();

    if (!codigoNormalizado) {
      return NextResponse.json({ error: 'Código de verificación no proporcionado' }, { status: 400 });
    }

    const admin = createAdminClient();

    // 1. Buscar en la tabla certificaciones en Supabase por código exacto normalizado
    const { data: cert, error } = await admin
      .from('certificaciones')
      .select('*')
      .eq('codigo_verificacion', codigoNormalizado)
      .maybeSingle();

    const enriquecerCertificado = async (certData: any) => {
      let snap = certData.plantilla_snapshot || {};

      if (!snap.imagenFondoUrl || !snap.disenoCoordenadas) {
        try {
          const { data: logData } = await admin
            .from('audit_logs')
            .select('detalles')
            .eq('accion', 'CONFIG_MODELOS_CERTIFICADOS')
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();

          const modelos = logData?.detalles?.modelos || [];
          const tipoNorm = String(certData.tipo || '').toUpperCase();
          const tipoBusqueda = tipoNorm === 'DIPLOMADO' ? 'DIPLOMA' : (tipoNorm === 'TALLER' ? 'CURSO' : tipoNorm);
          const limpiar = (s: string) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
          const titProgNorm = limpiar(certData.programa_titulo || '');

          const modeloMatch = modelos.find((m: any) => {
            if (String(m.tipo).toUpperCase() !== tipoBusqueda || m.asignacionAlcance !== 'PRODUCTO_ESPECIFICO') return false;
            if (m.recursoAsignadoNombre) {
              const nomNorm = limpiar(m.recursoAsignadoNombre);
              if (nomNorm && titProgNorm && (titProgNorm.includes(nomNorm) || nomNorm.includes(titProgNorm))) return true;
            }
            if (m.nombre) {
              const modNomNorm = limpiar(m.nombre);
              if (modNomNorm && titProgNorm && (titProgNorm.includes(modNomNorm) || modNomNorm.includes(titProgNorm))) return true;
            }
            return false;
          }) || modelos.find((m: any) => 
            String(m.tipo).toUpperCase() === tipoBusqueda && (m.asignacionAlcance === 'SUPERPLANTILLA_GLOBAL' || m.esPredeterminado)
          ) || modelos.find((m: any) => String(m.tipo).toUpperCase() === tipoBusqueda);

          if (modeloMatch) {
            snap = {
              modelo_id: snap.modelo_id || modeloMatch.id,
              nombrePlantilla: snap.nombrePlantilla || modeloMatch.nombre,
              horas: snap.horas || certData.horas_lectivas || modeloMatch.horas,
              ciudad: snap.ciudad || 'Arequipa',
              orientacion: snap.orientacion || modeloMatch.orientacion || (tipoBusqueda === 'CURSO' ? 'vertical' : 'horizontal'),
              imagenFondoUrl: snap.imagenFondoUrl || modeloMatch.imagenFondoUrl,
              disenoCoordenadas: snap.disenoCoordenadas || modeloMatch.disenoCoordenadas,
              incluyeQr: snap.incluyeQr !== undefined ? snap.incluyeQr : (modeloMatch.incluyeQr !== false),
              fechaEmision: snap.fechaEmision || certData.fecha_emision
            };
          }
        } catch {
          // Ignorar fallback
        }
      }

      return {
        id: certData.id,
        codigo: certData.codigo_verificacion,
        tipo: certData.tipo,
        estudiante: certData.estudiante_nombre,
        dni: certData.numero_documento || certData.numero_documento,
        numero_documento: certData.numero_documento || certData.numero_documento,
        tipo_documento: certData.tipo_documento || 'DNI',
        programa: certData.programa_titulo,
        modulo: certData.modulo_titulo,
        horas: certData.horas_lectivas || snap.horas || '24 horas académicas',
        nota: Number(certData.nota_final) || 18,
        fecha: certData.fecha_emision ? String(certData.fecha_emision) : '2026-03-15',
        habilitado: certData.estado_financiero_al_dia !== false,
        plantilla_snapshot: snap
      };
    };

    const certEncontrado = cert || (await admin
      .from('certificaciones')
      .select('*')
      .ilike('codigo_verificacion', `%${codigoNormalizado}%`)
      .limit(1)).data?.[0] || null;

    if (certEncontrado) {
      const estaHabilitado = await verificarHabilitacionCertificado(admin, certEncontrado);
      if (!estaHabilitado) {
        return NextResponse.json(
          {
            valido: false,
            bloqueado: true,
            error: 'Este certificado aún se encuentra bloqueado por cuota pendiente y no ha sido habilitado oficialmente.'
          },
          { status: 403 }
        );
      }

      const certificadoCompleto = await enriquecerCertificado(certEncontrado);
      return NextResponse.json({
        valido: true,
        certificado: certificadoCompleto
      });
    }

    return NextResponse.json({ valido: false, error: 'Código de certificado no encontrado' }, { status: 404 });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Error al validar certificado' }, { status: 500 });
  }
}

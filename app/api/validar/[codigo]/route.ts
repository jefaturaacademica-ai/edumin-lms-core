import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { obtenerModelosCertificados } from '@/lib/utils/modelosCertificados';

function verificarHabilitacionCertificado(certData: any): boolean {
  if (
    certData.habilitado === false ||
    certData.estado === 'Retenido_Deuda' ||
    certData.estado === 'Anulado' ||
    certData.estado_financiero_al_dia === false
  ) {
    return false;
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

      const { modelos } = await obtenerModelosCertificados(admin);
      const tipoNorm = String(certData.tipo || '').toUpperCase();
      const tipoBusqueda = tipoNorm === 'DIPLOMADO' ? 'DIPLOMA' : (tipoNorm === 'TALLER' ? 'CURSO' : tipoNorm);
      const limpiar = (s: string) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
      const titProgNorm = limpiar(certData.programa_titulo || '');

      const modeloPorId = snap.modelo_id
        ? modelos.find((m: any) => String(m.id) === String(snap.modelo_id))
        : null;

      const modeloMatch = modeloPorId || modelos.find((m: any) => {
        const mTipo = String(m.tipo).toUpperCase();
        const coincideTipo = mTipo === tipoBusqueda || (tipoNorm === 'TALLER' && mTipo === 'TALLER');
        if (!coincideTipo || m.asignacionAlcance !== 'PRODUCTO_ESPECIFICO') return false;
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
      );

      if (modeloMatch) {
        snap = {
          modelo_id: modeloMatch.id,
          nombrePlantilla: modeloMatch.nombre,
          horas: snap.horas || certData.horas_lectivas || modeloMatch.horas,
          ciudad: snap.ciudad || 'Arequipa',
          orientacion: modeloMatch.orientacion || (tipoBusqueda === 'CURSO' ? 'vertical' : 'horizontal'),
          imagenFondoUrl: modeloMatch.imagenFondoUrl,
          disenoCoordenadas: modeloMatch.disenoCoordenadas,
          incluyeQr: modeloMatch.incluyeQr !== false,
          fechaEmision: snap.fechaEmision || certData.fecha_emision
        };
      }

      if (!snap.imagenFondoUrl || !snap.disenoCoordenadas) {
        throw new Error('La plantilla oficial del certificado no está configurada correctamente.');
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
      const estaHabilitado = verificarHabilitacionCertificado(certEncontrado);
      if (!estaHabilitado) {
        return NextResponse.json(
          {
            valido: false,
            bloqueado: true,
            error: 'Este certificado no se encuentra habilitado para validación oficial.'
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

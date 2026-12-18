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

      if (modeloPorId) {
        snap = {
          modelo_id: modeloPorId.id,
          nombrePlantilla: modeloPorId.nombre,
          horas: snap.horas || certData.horas_lectivas || modeloPorId.horas,
          ciudad: snap.ciudad || undefined,
          orientacion: modeloPorId.orientacion || snap.orientacion || (tipoBusqueda === 'CURSO' ? 'vertical' : 'horizontal'),
          imagenFondoUrl: modeloPorId.imagenFondoUrl,
          disenoCoordenadas: modeloPorId.disenoCoordenadas,
          incluyeQr: modeloPorId.incluyeQr !== false,
          fechaEmision: snap.fechaEmision || certData.fecha_emision
        };
      } else if (snap.modelo_id && (!snap.imagenFondoUrl || !snap.disenoCoordenadas)) {
        throw new Error('La plantilla oficial asociada a este certificado no fue encontrada. Por favor, contacta con el equipo de soporte.');
      }

      if (!snap.imagenFondoUrl || !snap.disenoCoordenadas) {
        throw new Error('No se encontró la configuración oficial de la plantilla de este certificado. Por favor, contacta con el equipo de soporte.');
      }

      const rawHoras = String(certData.horas_lectivas || snap.horas || '').trim();
      const matchCreditosEnHoras = rawHoras.match(/\s+y\s+(\d+(?:[.,]\d+)?(?:\s+cr[eé]ditos?.*)?)$/i);
      const horasLimpias = matchCreditosEnHoras
        ? rawHoras.replace(/\s+y\s+\d+(?:[.,]\d+)?(?:\s+cr[eé]ditos?.*)?$/i, '').trim()
        : rawHoras;
      const creditosRaw = certData.creditos !== null && certData.creditos !== undefined && String(certData.creditos).trim() !== ''
        ? certData.creditos
        : (snap.creditos !== null && snap.creditos !== undefined && String(snap.creditos).trim() !== ''
            ? snap.creditos
            : (matchCreditosEnHoras ? matchCreditosEnHoras[1].trim() : null));

      return {
        id: certData.id,
        codigo: certData.codigo_verificacion,
        tipo: certData.tipo,
        estudiante: certData.estudiante_nombre,
        dni: certData.numero_documento || null,
        numero_documento: certData.numero_documento || null,
        tipo_documento: certData.tipo_documento || null,
        programa: certData.programa_titulo,
        modulo: certData.modulo_titulo,
        horas: horasLimpias,
        creditos: creditosRaw,
        nota: certData.nota_final !== null && certData.nota_final !== undefined ? Number(certData.nota_final) : null,
        fecha: certData.fecha_emision ? String(certData.fecha_emision) : '',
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

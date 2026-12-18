import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { createAdminClient } from '@/lib/supabase/admin';
import { obtenerModelosCertificados, requireAdminSession } from '@/lib/utils/modelosCertificados';
import { generarCodigoUnicoCertificado } from '@/lib/utils/certificateUtils';
import { normalizarTipoDocumento } from '@/lib/utils/documento';

export interface EstudianteExternoInput {
  nombre: string;
  tipo_documento?: string | null;
  numero_documento?: string | null;
  programa?: string | null;
  horas?: string | null;
  creditos?: string | number | null;
  fecha_emision?: string | null;
  nota?: number | null;
}

export async function GET() {
  try {
    const auth = await requireAdminSession();
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const admin = createAdminClient();
    const { data, error } = await admin
      .from('certificaciones')
      .select('id, codigo_verificacion, estudiante_nombre, tipo_documento, numero_documento, tipo, programa_titulo, modulo_titulo, horas_lectivas, creditos, nota_final, fecha_emision, plantilla_snapshot, created_at')
      .contains('plantilla_snapshot', { es_externo: true })
      .order('created_at', { ascending: false })
      .limit(1000);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const lotesMap = new Map<string, any>();
    for (const row of data || []) {
      const snap = (row.plantilla_snapshot || {}) as Record<string, any>;
      const loteId = String(snap.lote_id || 'sin-lote');
      if (!lotesMap.has(loteId)) {
        lotesMap.set(loteId, {
          lote_id: loteId,
          lote_nombre: String(snap.lote_nombre || 'Lote externo sin nombre'),
          modelo_id: snap.modelo_id || null,
          modelo_nombre: snap.nombre || snap.nombrePlantilla || 'Plantilla',
          tipo: row.tipo,
          programa: row.programa_titulo,
          horas: row.horas_lectivas || snap.horas || null,
          creditos: row.creditos ?? snap.creditos ?? null,
          fecha_emision: row.fecha_emision || snap.fechaEmision || null,
          created_at: row.created_at,
          certificados: [],
        });
      }
      lotesMap.get(loteId)!.certificados.push({
        id: row.id,
        codigo: row.codigo_verificacion,
        estudiante: row.estudiante_nombre,
        tipo_documento: row.tipo_documento || null,
        numero_documento: row.numero_documento || null,
        tipo: row.tipo,
        programa: row.programa_titulo,
        modulo: row.modulo_titulo,
        horas: row.horas_lectivas || snap.horas || null,
        creditos: row.creditos ?? snap.creditos ?? null,
        fecha: row.fecha_emision || snap.fechaEmision || null,
        nota: row.nota_final,
        plantilla_snapshot: snap,
      });
    }

    return NextResponse.json({
      success: true,
      lotes: Array.from(lotesMap.values()),
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Error al cargar lotes externos.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireAdminSession();
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await request.json();
    const {
      modelo_id,
      lote_nombre,
      programa_titulo,
      modulo_titulo,
      horas_lectivas,
      creditos,
      fecha_emision,
      estudiantes,
    } = body as {
      modelo_id?: string;
      lote_nombre?: string;
      programa_titulo?: string;
      modulo_titulo?: string | null;
      horas_lectivas?: string | null;
      creditos?: string | number | null;
      fecha_emision?: string;
      estudiantes?: EstudianteExternoInput[];
    };

    if (!modelo_id) {
      return NextResponse.json({ error: 'Selecciona una plantilla de certificado.' }, { status: 400 });
    }
    if (!Array.isArray(estudiantes) || estudiantes.length === 0) {
      return NextResponse.json({ error: 'Agrega al menos un estudiante en la lista.' }, { status: 400 });
    }

    const admin = createAdminClient();
    const { modelos } = await obtenerModelosCertificados(admin);
    const modelo = modelos.find((m) => String(m.id) === String(modelo_id));
    if (!modelo) {
      return NextResponse.json({ error: 'La plantilla seleccionada no existe.' }, { status: 404 });
    }

    const loteId = `lote-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const loteNombreFinal = String(lote_nombre || '').trim() || `Lote ${new Date().toISOString().slice(0, 10)}`;
    const fechaEmisionBase = String(fecha_emision || new Date().toISOString().slice(0, 10)).trim();
    const programaBase = String(
      programa_titulo ||
      (modelo.asignacionAlcance === 'PRODUCTO_ESPECIFICO' ? modelo.recursoAsignadoNombre : '') ||
      modelo.nombre ||
      ''
    ).trim();

    if (!programaBase) {
      return NextResponse.json({ error: 'Indica el programa del certificado.' }, { status: 400 });
    }

    const mostrarDocumento = Boolean(modelo.disenoCoordenadas?.documento?.visible);
    const filasInsertar: any[] = [];
    const codigosGenerados = new Set<string>();

    const generarCodigoLoteUnico = () => {
      let c = generarCodigoUnicoCertificado();
      let tries = 0;
      while (codigosGenerados.has(c) && tries < 20) {
        c = generarCodigoUnicoCertificado();
        tries += 1;
      }
      codigosGenerados.add(c);
      return c;
    };

    for (const est of estudiantes) {
      const nombreLimpio = String(est.nombre || '').trim();
      if (!nombreLimpio) continue;

      const numDoc = String(est.numero_documento || '').trim();
      const tipoDoc = numDoc
        ? normalizarTipoDocumento(est.tipo_documento || (numDoc.length === 8 && /^\d+$/.test(numDoc) ? 'DNI' : 'OTRO'))
        : (est.tipo_documento ? normalizarTipoDocumento(est.tipo_documento) : null);

      const progFila = String(est.programa || programaBase).trim();
      const horasFila = String(est.horas || horas_lectivas || modelo.horas || '').trim() || null;
      const creditosRaw = est.creditos !== undefined && est.creditos !== null && String(est.creditos).trim() !== ''
        ? est.creditos
        : (creditos !== undefined && creditos !== null && String(creditos).trim() !== '' ? creditos : modelo.creditos);
      const creditosNum = creditosRaw !== undefined && creditosRaw !== null && !Number.isNaN(Number(creditosRaw))
        ? Number(creditosRaw)
        : null;
      const fechaFila = String(est.fecha_emision || fechaEmisionBase).trim();
      const notaRaw = est.nota !== undefined && est.nota !== null && String(est.nota).trim() !== ''
        ? Number(String(est.nota).replace(',', '.'))
        : NaN;
      if (Number.isNaN(notaRaw) || notaRaw < 0 || notaRaw > 20) {
        return NextResponse.json(
          { error: `La nota de "${nombreLimpio}" es obligatoria y debe ser un número entre 0 y 20.` },
          { status: 400 }
        );
      }
      const codigoVerificacion = generarCodigoLoteUnico();

      const snapshot = {
        modelo_id: modelo.id,
        nombre: modelo.nombre,
        orientacion: modelo.orientacion || 'horizontal',
        imagenFondoUrl: modelo.imagenFondoUrl || null,
        disenoCoordenadas: modelo.disenoCoordenadas || null,
        incluyeQr: modelo.incluyeQr !== false,
        horas: horasFila,
        creditos: creditosNum,
        fechaEmision: fechaFila,
        estado_tramite: 'EMITIDO',
        es_externo: true,
        lote_id: loteId,
        lote_nombre: loteNombreFinal,
        ...(mostrarDocumento && numDoc ? { mostrar_documento: true } : {}),
      };

      filasInsertar.push({
        codigo_verificacion: codigoVerificacion,
        profile_id: null,
        estudiante_nombre: nombreLimpio,
        tipo_documento: tipoDoc,
        numero_documento: numDoc || null,
        tipo: String(modelo.tipo || 'CURSO').toUpperCase(),
        programa_titulo: progFila,
        modulo_titulo: modulo_titulo ? String(modulo_titulo).trim() : null,
        horas_lectivas: horasFila,
        creditos: creditosNum,
        nota_final: notaRaw,
        fecha_emision: fechaFila,
        estado_financiero_al_dia: true,
        plantilla_snapshot: snapshot,
      });
    }

    if (filasInsertar.length === 0) {
      return NextResponse.json({ error: 'No hay registros válidos para emitir.' }, { status: 400 });
    }

    const { data: insertados, error: insertError } = await admin
      .from('certificaciones')
      .insert(filasInsertar)
      .select('id, codigo_verificacion, estudiante_nombre, tipo_documento, numero_documento, tipo, programa_titulo, modulo_titulo, horas_lectivas, creditos, fecha_emision, plantilla_snapshot');

    if (insertError) {
      return NextResponse.json({ error: `Error guardando en Supabase: ${insertError.message}` }, { status: 500 });
    }

    try {
      await admin.from('audit_logs').insert({
        usuario_email: 'admin@edumin.pe',
        accion: 'EMITIR_LOTE_EXTERNO',
        detalles: {
          lote_id: loteId,
          lote_nombre: loteNombreFinal,
          modelo_id: modelo.id,
          cantidad: insertados?.length || filasInsertar.length,
        },
      });
    } catch {
      // No bloquear la emisión por log de auditoría
    }

    return NextResponse.json({
      success: true,
      lote_id: loteId,
      lote_nombre: loteNombreFinal,
      emitidos: insertados?.length || 0,
      certificados: insertados || [],
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Error al emitir lote externo.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await requireAdminSession();
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await request.json();
    const loteId = String(body?.lote_id || '').trim();
    if (!loteId) {
      return NextResponse.json({ error: 'Falta el identificador del lote.' }, { status: 400 });
    }

    const admin = createAdminClient();
    const { data: eliminados, error } = await admin
      .from('certificaciones')
      .delete()
      .contains('plantilla_snapshot', { es_externo: true, lote_id: loteId })
      .select('id');

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    try {
      await admin.from('audit_logs').insert({
        usuario_email: 'admin@edumin.pe',
        accion: 'ELIMINAR_LOTE_EXTERNO',
        detalles: { lote_id: loteId, cantidad: eliminados?.length || 0 },
      });
    } catch {
      // No bloquear
    }

    return NextResponse.json({
      success: true,
      eliminados: eliminados?.length || 0,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Error al eliminar el lote.' }, { status: 500 });
  }
}

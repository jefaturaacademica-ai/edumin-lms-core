import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { validarApiKey } from '@/lib/auth/apiKeyValidator';
import { obtenerSiguienteCorrelativo } from '@/lib/utils/reciboCorrelativo';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const auth = validarApiKey(request);
  if (!auth.valid) {
    return NextResponse.json({ success: false, error: auth.error }, { status: 401 });
  }

  try {
    const body = await request.json();
    const {
      numero_documento,
      monto,
      metodo = 'Yape / Plin',
      nro_operacion = null,
      nro_recibo,
      desbloquear = true,
    } = body;

    const numDoc = String(numero_documento || '').trim();
    const montoPago = Number(monto) || 0;

    if (!numDoc || montoPago <= 0) {
      return NextResponse.json(
        { success: false, error: 'Campos requeridos: numero_documento y monto (> 0)' },
        { status: 400 }
      );
    }

    const admin = createAdminClient();

    const { data: pago, error: pagoErr } = await admin
      .from('pagos')
      .select('id, profile_id, monto, detalle_financiero, estado')
      .eq('numero_documento', numDoc)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (pagoErr) throw pagoErr;
    if (!pago) {
      return NextResponse.json(
        { success: false, error: `No se encontró contrato de pago para el documento ${numDoc}` },
        { status: 404 }
      );
    }

    let nroReciboFinal = nro_recibo;
    if (!nroReciboFinal) {
      const { data: pagosExistentes } = await admin
        .from('pagos')
        .select('nro_pagare, detalle_financiero');
      nroReciboFinal = obtenerSiguienteCorrelativo(pagosExistentes || [], []);
    }

    const det: Record<string, any> =
      pago.detalle_financiero && typeof pago.detalle_financiero === 'object'
        ? { ...(pago.detalle_financiero as Record<string, any>) }
        : { tipo: 'PAGARE', cuotas: ['0', '0', '0'], total_pagado: 0, total_deuda: Number(pago.monto) || 0, cuotas_recibos: {} };

    const cuotas: string[] = Array.isArray(det.cuotas) ? [...det.cuotas] : ['0', '0', '0'];
    const cuotasRecibos: Record<string, any> =
      det.cuotas_recibos && typeof det.cuotas_recibos === 'object' ? { ...det.cuotas_recibos } : {};

    // Buscar primera cuota pendiente ('0')
    let idxCuota = cuotas.findIndex((c) => c === '0');
    if (idxCuota === -1) {
      idxCuota = cuotas.filter((c) => c !== 'no corresponde').length;
      cuotas[idxCuota] = String(montoPago);
    } else {
      cuotas[idxCuota] = String(montoPago);
    }

    cuotasRecibos[String(idxCuota)] = {
      fecha: new Date().toISOString(),
      metodo,
      nro_recibo: nroReciboFinal,
      nro_operacion,
    };

    const nuevoPagado = (Number(det.total_pagado) || 0) + montoPago;
    const nuevaDeuda = Math.max(0, (Number(pago.monto) || 0) - nuevoPagado);
    const nuevoEstado = nuevaDeuda === 0 ? 'Pagado' : 'Pendiente';

    const nuevoDetalle = {
      ...det,
      cuotas,
      cuotas_recibos: cuotasRecibos,
      total_pagado: nuevoPagado,
      total_deuda: nuevaDeuda,
    };

    const { error: updErr } = await admin
      .from('pagos')
      .update({ detalle_financiero: nuevoDetalle, estado: nuevoEstado })
      .eq('id', pago.id);

    if (updErr) throw updErr;

    if (desbloquear && pago.profile_id) {
      await admin.from('profiles').update({ bloqueado: false }).eq('id', pago.profile_id);
    }

    return NextResponse.json({
      success: true,
      message: 'Pago registrado exitosamente',
      numero_documento: numDoc,
      nro_recibo: nroReciboFinal,
      total_pagado: nuevoPagado,
      total_deuda: nuevaDeuda,
      estado: nuevoEstado,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

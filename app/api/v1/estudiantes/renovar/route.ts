import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { validarApiKey } from '@/lib/auth/apiKeyValidator';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const auth = validarApiKey(request);
  if (!auth.valid) {
    return NextResponse.json({ success: false, error: auth.error }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { numero_documento, meses = 12, desbloquear = true } = body;

    const numDoc = String(numero_documento || '').trim();
    const mesesAgregar = Math.max(1, Number(meses) || 12);

    if (!numDoc) {
      return NextResponse.json(
        { success: false, error: 'El campo numero_documento es requerido' },
        { status: 400 }
      );
    }

    const admin = createAdminClient();
    const { data: pago, error: pagoErr } = await admin
      .from('pagos')
      .select('id, profile_id, fecha_vencimiento')
      .eq('numero_documento', numDoc)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (pagoErr) throw pagoErr;
    if (!pago) {
      return NextResponse.json(
        { success: false, error: `No se encontró contrato para el documento ${numDoc}` },
        { status: 404 }
      );
    }

    const baseDate = pago.fecha_vencimiento ? new Date(pago.fecha_vencimiento) : new Date();
    const hoy = new Date();
    const start = baseDate > hoy ? baseDate : hoy;
    start.setMonth(start.getMonth() + mesesAgregar);
    const nuevaFecha = start.toISOString().split('T')[0];

    const { error: updErr } = await admin
      .from('pagos')
      .update({ fecha_vencimiento: nuevaFecha })
      .eq('id', pago.id);

    if (updErr) throw updErr;

    if (desbloquear && pago.profile_id) {
      await admin.from('profiles').update({ bloqueado: false }).eq('id', pago.profile_id);
    }

    return NextResponse.json({
      success: true,
      message: `Vigencia renovada por ${mesesAgregar} mes(es)`,
      numero_documento: numDoc,
      fecha_vencimiento: nuevaFecha,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

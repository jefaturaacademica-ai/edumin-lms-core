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
    const { numero_documento, cursos = 0, diplomados = 0, diplomados_renovables } = body;

    const numDoc = String(numero_documento || '').trim();
    if (!numDoc) {
      return NextResponse.json(
        { success: false, error: 'El campo numero_documento es requerido' },
        { status: 400 }
      );
    }

    const addCursos = Number(cursos) || 0;
    const addDiplomados = Number(diplomados) || 0;

    if (addCursos === 0 && addDiplomados === 0 && diplomados_renovables === undefined) {
      return NextResponse.json(
        { success: false, error: 'Debes enviar al menos cursos, diplomados o diplomados_renovables' },
        { status: 400 }
      );
    }

    const admin = createAdminClient();

    const { data: pago, error: pagoErr } = await admin
      .from('pagos')
      .select('id, profile_id, creditos')
      .eq('numero_documento', numDoc)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (pagoErr) throw pagoErr;
    if (!pago) {
      return NextResponse.json(
        { success: false, error: `No se encontró registro de pago/contrato para el documento ${numDoc}` },
        { status: 404 }
      );
    }

    const actuales = (pago.creditos as Record<string, any>) || {};
    const nuevosCreditos = {
      cursos: Math.max(0, (Number(actuales.cursos) || 0) + addCursos),
      diplomados: Math.max(0, (Number(actuales.diplomados) || 0) + addDiplomados),
      diplomados_renovables:
        diplomados_renovables !== undefined
          ? Boolean(diplomados_renovables)
          : Boolean(actuales.diplomados_renovables),
    };

    const { error: updErr } = await admin
      .from('pagos')
      .update({ creditos: nuevosCreditos })
      .eq('id', pago.id);

    if (updErr) throw updErr;

    return NextResponse.json({
      success: true,
      message: 'Créditos actualizados exitosamente',
      numero_documento: numDoc,
      creditos: nuevosCreditos,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

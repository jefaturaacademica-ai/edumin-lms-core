import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { validarApiKey } from '@/lib/auth/apiKeyValidator';
import { buildDiplomadoEntry, parseJsonList } from '@/lib/api/enrollment-helpers';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const auth = validarApiKey(request);
  if (!auth.valid) {
    return NextResponse.json({ success: false, error: auth.error }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { numero_documento, diplomado, diplomados } = body;

    const numDoc = String(numero_documento || '').trim();
    const listaInput = Array.isArray(diplomados)
      ? diplomados
      : typeof diplomados === 'string'
        ? diplomados.split(',')
        : diplomado
          ? [diplomado]
          : [];

    const dipsLimpios = listaInput.map((d: unknown) => String(d || '').trim()).filter(Boolean);

    if (!numDoc || dipsLimpios.length === 0) {
      return NextResponse.json(
        { success: false, error: 'Campos requeridos: numero_documento y diplomado (o diplomados)' },
        { status: 400 }
      );
    }

    const admin = createAdminClient();
    const { data: profile, error: profErr } = await admin
      .from('profiles')
      .select('id, diplomados')
      .eq('numero_documento', numDoc)
      .maybeSingle();

    if (profErr) throw profErr;
    if (!profile) {
      return NextResponse.json(
        { success: false, error: `No se encontró estudiante con documento ${numDoc}` },
        { status: 404 }
      );
    }

    const fechaHoy = new Date().toISOString().split('T')[0];
    const dipActuales = parseJsonList(profile.diplomados, 'DIPLOMADOS_LIST|');
    const agregados: string[] = [];

    for (const item of dipsLimpios) {
      const entry = await buildDiplomadoEntry(admin, item, fechaHoy);
      const yaExiste = dipActuales.some(
        (d) => String(d?.titulo || '').trim().toUpperCase() === entry.titulo.toUpperCase()
      );
      if (!yaExiste) {
        dipActuales.push(entry);
        agregados.push(entry.titulo);
      }
    }

    if (agregados.length === 0) {
      return NextResponse.json(
        { success: false, error: 'El estudiante ya está matriculado en todos los diplomados indicados' },
        { status: 409 }
      );
    }

    const { error: updErr } = await admin
      .from('profiles')
      .update({ diplomados: dipActuales })
      .eq('id', profile.id);

    if (updErr) throw updErr;

    return NextResponse.json({
      success: true,
      message: `Se matricularon ${agregados.length} diplomado(s) exitosamente`,
      numero_documento: numDoc,
      diplomados_agregados: agregados,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

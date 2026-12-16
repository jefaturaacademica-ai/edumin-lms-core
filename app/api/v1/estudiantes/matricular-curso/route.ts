import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { validarApiKey } from '@/lib/auth/apiKeyValidator';
import { buildCursoEntry, parseJsonList } from '@/lib/api/enrollment-helpers';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const auth = validarApiKey(request);
  if (!auth.valid) {
    return NextResponse.json({ success: false, error: auth.error }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { numero_documento, cursos, curso, es_regalo = false } = body;

    const numDoc = String(numero_documento || '').trim();
    const listaInput = Array.isArray(cursos)
      ? cursos
      : typeof cursos === 'string'
        ? cursos.split(',')
        : curso
          ? [curso]
          : [];

    const cursosLimpios = listaInput.map((c: unknown) => String(c || '').trim()).filter(Boolean);

    if (!numDoc || cursosLimpios.length === 0) {
      return NextResponse.json(
        { success: false, error: 'Campos requeridos: numero_documento y curso (o cursos)' },
        { status: 400 }
      );
    }

    const admin = createAdminClient();
    const { data: profile, error: profErr } = await admin
      .from('profiles')
      .select('id, cursos')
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
    const cursosActuales = parseJsonList(profile.cursos, 'CURSOS_LIST|');
    const agregados: string[] = [];

    for (const item of cursosLimpios) {
      const entry = await buildCursoEntry(admin, item, fechaHoy, Boolean(es_regalo));
      const yaExiste = cursosActuales.some(
        (c) => String(c?.titulo || '').trim().toUpperCase() === entry.titulo.toUpperCase()
      );
      if (!yaExiste) {
        cursosActuales.push(entry);
        agregados.push(entry.titulo);
      }
    }

    if (agregados.length === 0) {
      return NextResponse.json(
        { success: false, error: 'El estudiante ya está matriculado en todos los cursos indicados' },
        { status: 409 }
      );
    }

    const { error: updErr } = await admin
      .from('profiles')
      .update({ cursos: cursosActuales })
      .eq('id', profile.id);

    if (updErr) throw updErr;

    return NextResponse.json({
      success: true,
      message: `Se matricularon ${agregados.length} curso(s) exitosamente`,
      numero_documento: numDoc,
      cursos_agregados: agregados,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

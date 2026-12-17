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
    const { documentos, bloqueado } = body;

    if (!Array.isArray(documentos) || documentos.length === 0 || typeof bloqueado !== 'boolean') {
      return NextResponse.json(
        {
          success: false,
          error: 'Campos requeridos: documentos (array de DNIs) y bloqueado (boolean)',
        },
        { status: 400 }
      );
    }

    const docsLimpios = documentos.map((d: unknown) => String(d || '').trim()).filter(Boolean);
    if (docsLimpios.length === 0) {
      return NextResponse.json({ success: false, error: 'Lista de documentos vacía' }, { status: 400 });
    }

    const admin = createAdminClient();
    const { data, error } = await admin
      .from('profiles')
      .update({ bloqueado })
      .in('numero_documento', docsLimpios)
      .select('id, numero_documento, bloqueado');

    if (error) throw error;

    return NextResponse.json({
      success: true,
      message: `Se ${bloqueado ? 'bloquearon' : 'desbloquearon'} ${data?.length || 0} estudiante(s)`,
      actualizados: data?.length || 0,
      estudiantes: data || [],
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

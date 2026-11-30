import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  mapModeloToDbRow,
  obtenerModelosCertificados,
  requireAdminSession,
} from '@/lib/utils/modelosCertificados';

export const runtime = 'nodejs';

export async function GET() {
  try {
    const admin = createAdminClient();
    const { modelos, fuente, tablaExiste } = await obtenerModelosCertificados(admin);

    if (modelos.length === 0) {
      return NextResponse.json(
        {
          error: 'No hay modelos de certificados configurados en Supabase.',
          modelos: [],
          fuente,
          tablaExiste,
        },
        { status: 404 }
      );
    }

    return NextResponse.json(
      { modelos, fuente, tablaExiste },
      {
        headers: {
          'Cache-Control': 'private, max-age=10, stale-while-revalidate=30',
        },
      }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || 'Error al obtener modelos de certificados' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireAdminSession();
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await request.json();
    const { modelos, usuarioEmail } = body;

    if (!Array.isArray(modelos)) {
      return NextResponse.json({ error: 'La lista de modelos es inválida.' }, { status: 400 });
    }

    const { admin } = auth;
    const rows = modelos.map(mapModeloToDbRow);

    let sincronizadoEnTabla = false;
    let tablaErrMsg: string | null = null;

    if (rows.length > 0) {
      const { error: upsertErr } = await admin
        .from('modelos_certificados')
        .upsert(rows, { onConflict: 'id' });

      if (!upsertErr) {
        sincronizadoEnTabla = true;
        // Eliminar de la tabla los modelos que ya no están en la lista enviada
        const { data: existentes } = await admin.from('modelos_certificados').select('id');
        const idsVigentes = new Set(rows.map((r) => r.id));
        const idsAEliminar = (existentes || [])
          .map((e: any) => String(e.id))
          .filter((id: string) => !idsVigentes.has(id));
        if (idsAEliminar.length > 0) {
          await admin.from('modelos_certificados').delete().in('id', idsAEliminar);
        }
      } else {
        tablaErrMsg = upsertErr.message;
        if (upsertErr.code !== 'PGRST205' && upsertErr.code !== '42P01') {
          console.error('Error guardando modelos en modelos_certificados:', upsertErr);
          return NextResponse.json({ error: upsertErr.message }, { status: 500 });
        }
      }
    }

    // Registrar en audit_logs: si la tabla dedicada ya existe, guardar solo metadata de auditoría;
    // si aún no existe (transición), mantener el respaldo completo en detalles.modelos.
    const detallesAudit = sincronizadoEnTabla
      ? {
          tabla: 'modelos_certificados',
          ids: rows.map((r) => r.id),
          total: rows.length,
          timestamp: new Date().toISOString(),
        }
      : {
          modelos,
          total: modelos.length,
          nota: tablaErrMsg || 'Tabla modelos_certificados pendiente de creación',
          timestamp: new Date().toISOString(),
        };

    const { error: logErr } = await admin.from('audit_logs').insert({
      usuario_email: usuarioEmail || auth.email,
      accion: 'CONFIG_MODELOS_CERTIFICADOS',
      detalles: detallesAudit,
    });

    if (logErr) {
      console.error('Error guardando auditoría de modelos en audit_logs:', logErr);
      if (!sincronizadoEnTabla) {
        return NextResponse.json({ error: logErr.message }, { status: 500 });
      }
    }

    return NextResponse.json({
      success: true,
      message: sincronizadoEnTabla
        ? 'Modelos de certificados guardados en modelos_certificados.'
        : 'Modelos guardados en audit_logs (pendiente crear tabla modelos_certificados).',
      total: modelos.length,
      sincronizadoEnTabla,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Error guardando modelos' }, { status: 500 });
  }
}

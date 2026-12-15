import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

export async function GET() {
  try {
    const admin = createAdminClient();
    
    const { data: rawProfiles, error } = await admin
      .from('profiles')
      .select('*')
      .order('nombres', { ascending: true });

    if (error) {
      return NextResponse.json({ estudiantes: [], error: error.message }, { status: 500 });
    }

    const profiles = (rawProfiles || []).filter((p: any) => p.roles?.academico === 'ESTUDIANTE');

    return NextResponse.json({ estudiantes: profiles });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Error al obtener alumnos en riesgo' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const { studentId, action, bloqueado, prorroga_hasta } = body;

    if (!studentId) {
      return NextResponse.json({ error: 'ID de estudiante es requerido' }, { status: 400 });
    }

    const admin = createAdminClient();

    let updateData: any = {};
    let auditAction = 'ACTUALIZAR_ALUMNO_RIESGO';

    if (action === 'bloqueo') {
      updateData.bloqueado = Boolean(bloqueado);
      auditAction = bloqueado ? 'BLOQUEAR_ALUMNO_SISTEMA' : 'DESBLOQUEAR_ALUMNO_SISTEMA';
    } else if (action === 'prorroga') {
      updateData.bloqueado = false;
      auditAction = 'OTORGAR_PRORROGA_TEMPORAL';
    }

    const { data: updated, error } = await admin
      .from('profiles')
      .update(updateData)
      .eq('id', studentId)
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: `Error al actualizar perfil: ${error.message}` }, { status: 500 });
    }

    // Sincronizar `fecha_vencimiento` en el contrato más reciente del alumno en `pagos`
    if (action === 'prorroga' && prorroga_hasta) {
      try {
        const { data: pagosAlumno } = await admin
          .from('pagos')
          .select('id, detalle_financiero')
          .eq('profile_id', studentId)
          .order('created_at', { ascending: false });

        const ultimoPago = (pagosAlumno || []).find((p: any) => {
          const det = p.detalle_financiero;
          if (det && typeof det === 'object') return String(det.tipo || '').toUpperCase() !== 'CARGO_EXTRA';
          return !String(det || '').startsWith('CARGO_EXTRA|');
        });

        if (ultimoPago?.id) {
          await admin
            .from('pagos')
            .update({ fecha_vencimiento: String(prorroga_hasta).split('T')[0] })
            .eq('id', ultimoPago.id);
        }
      } catch {
        // Ignorar si la columna aún no fue migrada
      }
    }

    // Registrar auditoría
    try {
      await admin.from('audit_logs').insert({
        usuario_email: 'admin@edumin.pe',
        accion: auditAction,
        detalles: {
          studentId,
          numero_documento: updated.numero_documento,
          estudiante: `${updated.nombres} ${updated.apellidos}`,
          bloqueado: updated.bloqueado,
          prorroga_hasta: updated.prorroga_hasta
        }
      });
    } catch (e: any) {
      console.error(e);
    }

    return NextResponse.json({ success: true, estudiante: updated });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Error inesperado' }, { status: 500 });
  }
}

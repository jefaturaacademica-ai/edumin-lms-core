import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { validarApiKey } from '@/lib/auth/apiKeyValidator';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = validarApiKey(request);
  if (!auth.valid) {
    return NextResponse.json({ success: false, error: auth.error }, { status: 401 });
  }

  try {
    const admin = createAdminClient();

    const [{ data: profiles, error: profErr }, { data: pagos, error: pagosErr }] = await Promise.all([
      admin
        .from('profiles')
        .select(
          'id, numero_documento, tipo_documento, nombres, apellidos, email, telefono, fecha_nacimiento, residencia, bloqueado, roles, diplomados, cursos, created_at, ultima_conexion'
        )
        .order('created_at', { ascending: false }),
      admin
        .from('pagos')
        .select(
          'id, profile_id, numero_documento, monto, estado, nro_pagare, paquete_id, creditos, fecha_vencimiento, detalle_financiero, created_at'
        )
        .order('created_at', { ascending: false }),
    ]);

    if (profErr) throw profErr;
    if (pagosErr) throw pagosErr;

    const pagosPorDoc = new Map<string, any[]>();
    for (const p of pagos || []) {
      const key = String(p.numero_documento || '').trim();
      if (!key) continue;
      if (!pagosPorDoc.has(key)) pagosPorDoc.set(key, []);
      pagosPorDoc.get(key)!.push(p);
    }

    let totalFacturado = 0;
    let totalRecaudado = 0;
    let totalDeuda = 0;
    let activos = 0;
    let bloqueados = 0;

    const estudiantes = (profiles || []).map((prof) => {
      const doc = String(prof.numero_documento || '').trim();
      const contratos = pagosPorDoc.get(doc) || [];
      const ultimoContrato = contratos[0] || null;
      const det = (ultimoContrato?.detalle_financiero as Record<string, any>) || {};

      const facturado = contratos.reduce((acc, c) => acc + (Number(c.monto) || 0), 0);
      const pagado = Number(det.total_pagado) || 0;
      const deuda = Number(det.total_deuda) || 0;

      totalFacturado += facturado;
      totalRecaudado += pagado;
      totalDeuda += deuda;
      if (prof.bloqueado) bloqueados++;
      else activos++;

      return {
        ...prof,
        paquete_id: ultimoContrato?.paquete_id || null,
        creditos: ultimoContrato?.creditos || null,
        fecha_vencimiento: ultimoContrato?.fecha_vencimiento || null,
        nro_pagare: ultimoContrato?.nro_pagare || null,
        estado_pago: ultimoContrato?.estado || null,
        total_facturado: facturado,
        total_pagado: pagado,
        total_deuda: deuda,
        contratos,
      };
    });

    return NextResponse.json({
      success: true,
      generado_en: new Date().toISOString(),
      resumen: {
        total_estudiantes: estudiantes.length,
        activos,
        bloqueados,
        total_facturado: totalFacturado,
        total_recaudado: totalRecaudado,
        total_deuda: totalDeuda,
      },
      estudiantes,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

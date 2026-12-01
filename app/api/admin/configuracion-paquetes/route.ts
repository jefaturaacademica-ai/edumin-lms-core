import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  obtenerConfiguracionPaquetes,
  guardarConfiguracionPaquetes,
} from '@/lib/services/paquetesService';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const paquetes = await obtenerConfiguracionPaquetes();

    return NextResponse.json(
      { success: true, paquetes },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
        },
      }
    );
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { paquetes } = body;

    if (!paquetes || typeof paquetes !== 'object') {
      return NextResponse.json({ success: false, error: 'Formato de paquetes no válido' }, { status: 400 });
    }

    // Verificar si se está intentando eliminar algún paquete que tiene estudiantes asignados
    const admin = createAdminClient();
    const { data: existentes } = await admin.from('paquetes').select('id');
    const idsNuevos = new Set(Object.keys(paquetes));
    const idsABorrar = (existentes || [])
      .map((r: any) => String(r.id))
      .filter((id: string) => !idsNuevos.has(id));

    if (idsABorrar.length > 0) {
      const { data: enUso, error: usoErr } = await admin
        .from('profiles')
        .select('paquete_adquirido')
        .in('paquete_adquirido', idsABorrar);

      if (!usoErr && Array.isArray(enUso) && enUso.length > 0) {
        const conteo: Record<string, number> = {};
        for (const r of enUso) {
          const k = String(r.paquete_adquirido);
          conteo[k] = (conteo[k] || 0) + 1;
        }
        const detalle = Object.entries(conteo)
          .map(([k, n]) => `${k} (${n} estudiante${n === 1 ? '' : 's'})`)
          .join(', ');
        return NextResponse.json(
          {
            success: false,
            error: `No se puede eliminar el paquete porque ya tiene estudiantes asignados: ${detalle}.`,
            enUso: conteo,
          },
          { status: 409 }
        );
      }
    }

    await guardarConfiguracionPaquetes(paquetes);
    return NextResponse.json(
      { success: true, paquetes },
      {
        headers: {
          'Cache-Control': 'no-store, max-age=0',
        },
      }
    );
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

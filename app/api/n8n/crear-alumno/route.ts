import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

export async function POST(request: Request) {
  try {
    // 1. Validar Token de Seguridad (si está configurado N8N_API_SECRET_KEY)
    const authHeader = request.headers.get('authorization');
    const expectedSecret = process.env.N8N_API_SECRET_KEY;
    
    if (expectedSecret && authHeader !== `Bearer ${expectedSecret}`) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    // 2. Extraer datos enviados por n8n
    const body = await request.json();
    const { numero_documento, tipo_documento, email, nombres, apellidos, telefono, paquete_adquirido, programa } = body;
    const numDoc = String(numero_documento || '').trim();
    let tipoDoc = String(tipo_documento || '').toUpperCase().trim();
    if (!['DNI', 'CE', 'PASAPORTE', 'OTRO'].includes(tipoDoc)) {
      tipoDoc = (numDoc.length === 8 && /^\d+$/.test(numDoc)) ? 'DNI' : 'OTRO';
    }

    if (!numDoc || !email || !nombres || !apellidos || !paquete_adquirido) {
      return NextResponse.json({ error: 'Faltan campos requeridos (documento, email, nombres, apellidos, paquete_adquirido)' }, { status: 400 });
    }

    const admin = createAdminClient();

    // 3. Crear el usuario en Auth de Supabase (Contraseña por defecto: El Documento)
    const { data: authData, error: authError } = await admin.auth.admin.createUser({
      email: email.trim().toLowerCase(),
      password: numDoc,
      email_confirm: true
    });

    if (authError) throw authError;

    const studentId = authData.user.id;
    const paqueteUpper = (paquete_adquirido || 'PRO').toUpperCase();

    const cuposDipBase = paqueteUpper === 'ILIMITADO' ? 3 : 1;
    const cuposCurBase = paqueteUpper === 'ILIMITADO' ? 15 : (paqueteUpper === 'FULL' || paqueteUpper === 'PREMIUM' ? 5 : 3);

    // 4. Crear el perfil en la tabla profiles
    const { error: profileError } = await admin
      .from('profiles')
      .insert({
        id: studentId,
        roles: { administrativo: null, academico: 'ESTUDIANTE' },
        numero_documento: numDoc,
        tipo_documento: tipoDoc,
        email: email.trim().toLowerCase(),
        nombres: nombres.trim(),
        apellidos: apellidos.trim(),
        telefono: telefono ? telefono.trim() : '',
        diplomado_1: programa || 'Diplomado en Seguridad y Salud Ocupacional en Minería',
        cuotas_pagadas: 1, // Entra con la 1ra cuota pagada
        created_at: new Date().toISOString(),
        debe_cambiar_password: true
      });

    if (profileError) {
      // Rollback Auth user if profile insertion fails
      await admin.auth.admin.deleteUser(studentId);
      throw profileError;
    }

    // 5. Crear el registro de crédito inicial en public.pagos
    const montoTotal = paqueteUpper === 'ILIMITADO' ? 1500 : (paqueteUpper === 'FULL' || paqueteUpper === 'PREMIUM' ? 900 : 540);
    const montoCuota1 = paqueteUpper === 'ILIMITADO' ? 300 : 180;
    
    const initialMetodo = `PAGARE_1|${JSON.stringify({
      num_credito: 1,
      cuotas: [String(montoCuota1), '0', '0', 'no corresponde', 'no corresponde', 'no corresponde'],
      total_pagado: montoCuota1,
      total_deuda: Math.max(0, montoTotal - montoCuota1)
    })}`;

    try {
      await admin.from('pagos').insert({
        profile_id: studentId,
        numero_documento: numero_documento.trim(),
        monto: montoTotal,
        detalle_financiero: initialMetodo,
        paquete_id: paqueteUpper,
        creditos: { diplomados: cuposDipBase, cursos: cuposCurBase, diplomados_renovables: paqueteUpper === 'ILIMITADO' },
        fecha_vencimiento: (() => { const d = new Date(); d.setMonth(d.getMonth() + (paqueteUpper === 'ILIMITADO' ? 24 : 12)); return d.toISOString().split('T')[0]; })(),
        estado: 'Pendiente'
      });
    } catch (pagErr) {
      console.error('Advertencia al insertar pago inicial:', pagErr);
    }

    // 6. Auditoría
    try {
      await admin.from('audit_logs').insert({
        usuario_email: 'sistema@n8n.io',
        accion: 'ALUMNO_MATRICULADO_N8N',
        detalles: {
          alumnoId: studentId,
          numero_documento: numero_documento.trim(),
          nombres: nombres.trim(),
          apellidos: apellidos.trim(),
          email: email.trim(),
          paquete: paqueteUpper
        }
      });
    } catch (e) {
      console.error(e);
    }

    return NextResponse.json({ 
      exito: true, 
      mensaje: `Alumno ${nombres} ${apellidos} matriculado exitosamente en Supabase.`,
      alumnoId: studentId 
    });

  } catch (error: any) {
    console.error('Error en creación automática de alumno:', error);
    return NextResponse.json({ error: error.message || 'Error interno en n8n webhook' }, { status: 500 });
  }
}
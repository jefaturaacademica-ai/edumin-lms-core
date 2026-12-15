import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { validarApiKey } from '@/lib/auth/apiKeyValidator';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  // Validación de API Key
  const auth = validarApiKey(request);
  if (!auth.valid) {
    return NextResponse.json({ success: false, error: auth.error }, { status: 401 });
  }

  try {
    const body = await request.json();
    const {
      numero_documento,
      tipo_documento,
      nombres,
      apellidos,
      email,
      telefono,
      paquete,
      diplomado_inicial,
      cursos,
      numero_cuotas,
      monto_total,
      cuota_inicial_pagada
    } = body;

    const numDoc = String(numero_documento || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanNombres = String(nombres || '').trim();
    const cleanApellidos = String(apellidos || '').trim();
    const cleanPaquete = String(paquete || 'COMPLETO').trim().toUpperCase();

    if (!numDoc || !cleanEmail || !cleanNombres || !cleanApellidos) {
      return NextResponse.json({
        success: false,
        error: 'Campos requeridos faltantes: numero_documento, nombres, apellidos, email'
      }, { status: 400 });
    }

    const admin = createAdminClient();

    const dipTitulo = diplomado_inicial ? String(diplomado_inicial).trim().toUpperCase() : 'DERECHO MINERO';
    const dipSlug = dipTitulo.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const fechaInscripcionHoy = new Date().toISOString().split('T')[0];

    const cursosArr = Array.isArray(cursos)
      ? cursos.map((c: unknown) => String(c || '').trim()).filter(Boolean)
      : typeof cursos === 'string'
        ? cursos.split(',').map((c) => c.trim()).filter(Boolean)
        : [];

    // 1. Verificar si ya existe en profiles
    const { data: existente } = await admin
      .from('profiles')
      .select('id, numero_documento, diplomados, cursos')
      .eq('numero_documento', numDoc)
      .maybeSingle();

    const totalContrato = Number(monto_total) || 540;
    const pagoInicial = Number(cuota_inicial_pagada) || 0;
    const saldoPendiente = Math.max(0, totalContrato - pagoInicial);
    const numCuotas = Math.min(6, Math.max(1, Number(numero_cuotas) || 3));
    const cuotasArray = Array.from({ length: 6 }, (_, i) => {
      if (i === 0) return String(pagoInicial);
      if (i < numCuotas) return '0';
      return 'no corresponde';
    });

    if (existente) {
      const parseList = (raw: unknown, prefix: string) => {
        if (typeof raw !== 'string' || !raw.startsWith(prefix)) return [];
        try { return JSON.parse(raw.slice(prefix.length)); } catch { return []; }
      };

      const dipActuales: any[] = parseList(existente.diplomados, 'DIPLOMADOS_LIST|');
      const yaTieneDip = dipActuales.some((d) => String(d?.titulo || '').trim().toUpperCase() === dipTitulo);

      const cursosActuales: any[] = parseList(existente.cursos, 'CURSOS_LIST|');
      let cursosAgregados = 0;
      for (const titulo of cursosArr) {
        const tUpper = titulo.toUpperCase();
        if (!cursosActuales.some((c) => String(c?.titulo || '').trim().toUpperCase() === tUpper)) {
          cursosActuales.push({
            id: titulo.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
            slug: titulo.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
            titulo: tUpper,
            avance: 0,
            fecha_inscripcion: fechaInscripcionHoy,
          });
          cursosAgregados++;
        }
      }

      if (yaTieneDip) {
        if (cursosAgregados === 0) {
          return NextResponse.json({
            success: false,
            error: `El estudiante con documento ${numDoc} ya está matriculado en "${dipTitulo}" (ID: ${existente.id})`
          }, { status: 409 });
        }

        const { error: updCursosErr } = await admin
          .from('profiles')
          .update({ cursos: `CURSOS_LIST|${JSON.stringify(cursosActuales)}` })
          .eq('id', existente.id);

        if (updCursosErr) throw updCursosErr;

        return NextResponse.json({
          success: true,
          message: `Se agregaron ${cursosAgregados} curso(s) faltante(s) al estudiante existente`,
          estudiante: { id: existente.id, numero_documento: numDoc, cursos_agregados: cursosAgregados }
        });
      }

      dipActuales.push({
        id: dipSlug,
        slug: dipSlug,
        titulo: dipTitulo,
        avance: 0,
        fecha_inscripcion: fechaInscripcionHoy,
        modulos: []
      });

      const { error: updErr } = await admin
        .from('profiles')
        .update({
          diplomados: `DIPLOMADOS_LIST|${JSON.stringify(dipActuales)}`,
          ...(cursosActuales.length > 0 ? { cursos: `CURSOS_LIST|${JSON.stringify(cursosActuales)}` } : {}),
        })
        .eq('id', existente.id);

      if (updErr) throw updErr;

      const { count: pagosCount } = await admin
        .from('pagos')
        .select('id', { count: 'exact', head: true })
        .eq('profile_id', existente.id);
      const numCredito = (pagosCount || 0) + 1;

      await admin.from('pagos').insert({
        profile_id: existente.id,
        numero_documento: numDoc,
        monto: totalContrato,
        detalle_financiero: `PAGARE_${numCredito}|${JSON.stringify({
          num_credito: numCredito,
          cuotas: cuotasArray,
          total_pagado: pagoInicial,
          total_deuda: saldoPendiente
        })}`,
        estado: saldoPendiente === 0 ? 'Pagado' : 'Pendiente'
      });

      return NextResponse.json({
        success: true,
        message: `Nuevo programa "${dipTitulo}" agregado al estudiante existente vía API`,
        estudiante: {
          id: existente.id,
          numero_documento: numDoc,
          nombres: cleanNombres,
          apellidos: cleanApellidos,
          email: cleanEmail,
          paquete_adquirido: cleanPaquete,
          diplomado_inicial: dipTitulo,
          total_facturado: totalContrato,
          cuota_inicial_pagada: pagoInicial,
          saldo_pendiente: saldoPendiente
        }
      });
    }

    // 2. Crear usuario en Supabase Auth (contraseña provisional = número de documento)
    let userId: string;
    const { data: authUser, error: authError } = await admin.auth.admin.createUser({
      email: cleanEmail,
      password: numDoc,
      email_confirm: true
    });

    if (authError) {
      // Si el email ya existía en auth pero no en profiles, buscar el usuario
      if (authError.message.toLowerCase().includes('already')) {
        const { data: listUsers } = await admin.auth.admin.listUsers();
        const found = listUsers?.users?.find(u => u.email === cleanEmail);
        if (!found) throw authError;
        userId = found.id;
      } else {
        throw authError;
      }
    } else {
      userId = authUser.user.id;
    }

    const diplomadosStr = `DIPLOMADOS_LIST|[{"id":"${dipSlug}","slug":"${dipSlug}","titulo":"${dipTitulo}","avance":0,"fecha_inscripcion":"${fechaInscripcionHoy}","modulos":[]}]`;

    const cursosSerialized = cursosArr.length > 0
      ? `CURSOS_LIST|${JSON.stringify(cursosArr.map((titulo) => ({
          id: titulo.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
          slug: titulo.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
          titulo: titulo.toUpperCase(),
          avance: 0,
          fecha_inscripcion: fechaInscripcionHoy,
        })))}`
      : null;

    // 3. Crear el registro en profiles
    const { error: profileError } = await admin
      .from('profiles')
      .insert({
        id: userId,
        roles: { administrativo: null, academico: 'ESTUDIANTE' },
        numero_documento: numDoc,
        tipo_documento: tipo_documento || (numDoc.length === 8 ? 'DNI' : 'OTRO'),
        nombres: cleanNombres,
        apellidos: cleanApellidos,
        email: cleanEmail,
        telefono: telefono ? String(telefono).trim() : '',
        diplomados: diplomadosStr,
        ...(cursosSerialized ? { cursos: cursosSerialized } : {}),
        cuotas_pagadas: cuota_inicial_pagada ? 1 : 0,
        bloqueado: false,
        created_at: new Date().toISOString()
      });

    if (profileError) throw profileError;

    // 4. Crear contrato inicial de crédito en tabla pagos
    const metodoJson = `PAGARE_1|${JSON.stringify({
      num_credito: 1,
      cuotas: cuotasArray,
      total_pagado: pagoInicial,
      total_deuda: saldoPendiente
    })}`;

    await admin.from('pagos').insert({
      profile_id: userId,
      numero_documento: numDoc,
      monto: totalContrato,
      detalle_financiero: metodoJson,
      paquete_id: cleanPaquete,
      estado: saldoPendiente === 0 ? 'Completado' : 'Pendiente',
      created_at: new Date().toISOString()
    });

    // 5. Auditoría
    try {
      await admin.from('audit_logs').insert({
        usuario_email: 'api_v1_integration',
        accion: 'MATRICULA_EXTERNA_API',
        detalles: {
          numero_documento: numDoc,
          alumno: `${cleanNombres} ${cleanApellidos}`,
          paquete: cleanPaquete,
          monto_total: totalContrato
        }
      });
    } catch {}

    return NextResponse.json({
      success: true,
      message: 'Estudiante matriculado y activado exitosamente vía API',
      estudiante: {
        id: userId,
        numero_documento: numDoc,
        nombres: cleanNombres,
        apellidos: cleanApellidos,
        email: cleanEmail,
        paquete_adquirido: cleanPaquete,
        diplomado_inicial: dipTitulo,
        total_facturado: totalContrato,
        cuota_inicial_pagada: pagoInicial,
        saldo_pendiente: saldoPendiente
      }
    }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

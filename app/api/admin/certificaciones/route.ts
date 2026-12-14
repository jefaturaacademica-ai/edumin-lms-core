import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { parseDiplomadosFromProfile, parseCursosFromProfile } from '@/lib/utils/profileParser';
import { generarCodigoUnicoCertificado, formatearNombreCertificado, normalizarCodigoCertificado, capitalizarPalabras, formatearHorasModulo, calcularFechasCip } from '@/lib/utils/certificateUtils';
import { obtenerModelosCertificados } from '@/lib/utils/modelosCertificados';
import { normalizarTipoDocumento } from '@/lib/utils/documento';

async function obtenerModulosEnDiplomado(admin: any, programaTitulo?: string | null): Promise<string[]> {
  if (!programaTitulo) return [];
  try {
    const { data: dips } = await admin
      .from('diplomados_y_cursos')
      .select('titulo, modulos')
      .eq('tipo', 'diplomado');
    if (!Array.isArray(dips) || dips.length === 0) return [];
    const target = programaTitulo.trim().toUpperCase();
    const match = dips.find((d: any) => String(d.titulo || '').trim().toUpperCase() === target) ||
      dips.find((d: any) => target.includes(String(d.titulo || '').trim().toUpperCase()) || String(d.titulo || '').trim().toUpperCase().includes(target));
    const mods = Array.isArray(match?.modulos) ? match.modulos : [];
    return mods
      .slice(0, 3)
      .map((m: any) => String(m?.nombre_en || m?.nombre || '').trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

function normalizarTextoCip(val?: string | null): string {
  return String(val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^DIPLOMADO\s+(DE\s+ALTA\s+ESPECIALIZACION\s+)?EN\s+/i, '')
    .toLowerCase()
    .trim();
}

function extraerFechaCortaIso(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const m = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
}

function separarHorasCreditos(horasRaw: unknown, creditosRaw?: unknown) {
  const horasTexto = String(horasRaw || '').trim();
  const creditosIncluidos = horasTexto.match(/\s+y\s+(\d+(?:[.,]\d+)?\s+cr[eé]ditos?\b.*)$/i)?.[1] || '';
  const horas = horasTexto.replace(/\s+y\s+\d+(?:[.,]\d+)?\s+cr[eé]ditos?\b.*$/i, '').trim();
  return { horas: horas || horasTexto, creditos: String(creditosRaw || creditosIncluidos).trim() || null };
}

function resolverDatosFechasCipDesdeRegistros(
  profAlumno: any,
  programaTitulo: string,
  notasRows: any[]
): { fechaInicioBase: string | null; fechaFinExamen: string | null; tieneExamenRegistrado: boolean } {
  const targetNorm = normalizarTextoCip(programaTitulo);
  const dips = profAlumno ? parseDiplomadosFromProfile(profAlumno) : [];
  const dipMatch = dips.find((d: any) => {
    const tNorm = normalizarTextoCip(d.titulo);
    return tNorm === targetNorm || (targetNorm && (tNorm.includes(targetNorm) || targetNorm.includes(tNorm)));
  });

  const fechaInicioBase =
    extraerFechaCortaIso(dipMatch?.fecha_inicio_clases) ||
    extraerFechaCortaIso(dipMatch?.fecha_inscripcion) ||
    extraerFechaCortaIso(dipMatch?.fecha) ||
    extraerFechaCortaIso(profAlumno?.created_at) ||
    null;

  const notasDiplomado = (Array.isArray(notasRows) ? notasRows : []).filter((n: any) => {
    const nomNorm = normalizarTextoCip(n.diplomado_nombre);
    if (!targetNorm) return true;
    return nomNorm === targetNorm || nomNorm.includes(targetNorm) || targetNorm.includes(nomNorm);
  });

  const poolNotas = notasDiplomado.length > 0 ? notasDiplomado : [];
  let maxFechaMs = -1;
  let fechaFinExamen: string | null = null;

  for (const row of poolNotas) {
    const metaTiempo =
      row?.respuestas && typeof row.respuestas === 'object' && !Array.isArray(row.respuestas)
        ? (row.respuestas as any).__meta_tiempo
        : null;
    const rawFecha = row.fecha_fin || metaTiempo?.fecha_fin || row.updated_at || row.created_at || null;
    if (!rawFecha) continue;
    const ms = Date.parse(String(rawFecha));
    if (!Number.isNaN(ms) && ms > maxFechaMs) {
      maxFechaMs = ms;
      fechaFinExamen = extraerFechaCortaIso(String(rawFecha));
    }
  }

  return {
    fechaInicioBase,
    fechaFinExamen,
    tieneExamenRegistrado: Boolean(fechaFinExamen)
  };
}

async function resolverDatosFechasCip(
  admin: any,
  docAlumno: string,
  programaTitulo: string,
  profAlumnoOptional?: any
): Promise<{ fechaInicioBase: string | null; fechaFinExamen: string | null; tieneExamenRegistrado: boolean }> {
  let profAlumno = profAlumnoOptional;
  if (!profAlumno && docAlumno) {
    const { data } = await admin
      .from('profiles')
      .select('id, numero_documento, diplomados, created_at')
      .eq('numero_documento', docAlumno)
      .limit(1)
      .maybeSingle();
    profAlumno = data || null;
  }

  let notasRows: any[] = [];
  if (docAlumno) {
    const { data: notasData } = await admin
      .from('notas_modulos')
      .select('diplomado_nombre, diplomado_numero, fecha_fin, updated_at, respuestas')
      .eq('numero_documento', docAlumno);
    if (Array.isArray(notasData)) notasRows = notasData;
  }

  return resolverDatosFechasCipDesdeRegistros(profAlumno, programaTitulo, notasRows);
}

export async function GET(request?: Request) {
  try {
    const admin = createAdminClient();
    const dniParam = request?.url ? new URL(request.url).searchParams.get('dni')?.trim() : null;

    if (dniParam) {
      const { data: certsDni } = await admin
        .from('certificaciones')
        .select('*')
        .eq('numero_documento', dniParam)
        .order('created_at', { ascending: false });
      const { data: profileDni } = await admin
        .from('profiles')
        .select('tipo_documento')
        .eq('numero_documento', dniParam)
        .limit(1)
        .maybeSingle();

      return NextResponse.json({
        certificaciones: Array.isArray(certsDni) ? certsDni.map((cert: any) => {
          const carga = separarHorasCreditos(cert.horas_lectivas, cert.creditos);
          return {
            ...cert,
            horas_lectivas: carga.horas,
            creditos: carga.creditos,
            tipo_documento: normalizarTipoDocumento(profileDni?.tipo_documento || cert.tipo_documento)
          };
        }) : []
      });
    }

    const { data: profiles } = await admin
      .from('profiles')
      .select('*')
      .order('nombres', { ascending: true });

    // Solo devolver certificaciones externas reales (CIP / MIAMI / EXTERNA) registradas en la tabla certificaciones,
    // sin generar registros ficticios desde profiles.
    const solicitudes: any[] = [];

    // 1. Consultar tabla certificaciones en Supabase
    let realEmitidos: any[] = [];
    const codigosExistentes = new Set<string>();

    try {
      const { data: cData } = await admin
        .from('certificaciones')
        .select('*')
        .order('created_at', { ascending: false });
      if (cData && cData.length > 0) {
        const dnisCip = Array.from(
          new Set(
            cData
              .filter((c: any) => String(c.tipo || '').toUpperCase() === 'CIP' && c.numero_documento)
              .map((c: any) => String(c.numero_documento).trim())
          )
        );
        const notasPorDni = new Map<string, any[]>();
        if (dnisCip.length > 0) {
          const { data: notasCipData } = await admin
            .from('notas_modulos')
            .select('numero_documento, diplomado_nombre, diplomado_numero, fecha_fin, updated_at, respuestas')
            .in('numero_documento', dnisCip);
          (notasCipData || []).forEach((n: any) => {
            const k = String(n.numero_documento || '').trim();
            if (!notasPorDni.has(k)) notasPorDni.set(k, []);
            notasPorDni.get(k)!.push(n);
          });
        }
        const profilePorDni = new Map<string, any>();
        (profiles || []).forEach((p: any) => {
          if (p.numero_documento) profilePorDni.set(String(p.numero_documento).trim(), p);
        });

        cData.forEach(c => {
          const tipoUpper = String(c.tipo || '').toUpperCase();
          const snapshot = c.plantilla_snapshot || {};
          let esPendiente = false;
          if (tipoUpper === 'CIP' || tipoUpper === 'MIAMI' || tipoUpper === 'EXTERNA') {
            esPendiente = snapshot.estado_tramite === 'PENDIENTE' || c.estado === 'PENDIENTE';
            const docKey = String(c.numero_documento || '').trim();
            const datosCip = tipoUpper === 'CIP'
              ? resolverDatosFechasCipDesdeRegistros(
                  profilePorDni.get(docKey),
                  c.programa_titulo || '',
                  notasPorDni.get(docKey) || []
                )
              : null;

            solicitudes.push({
              id: c.id,
              estudiante: c.estudiante_nombre || c.nombre_estudiante || 'Estudiante',
              dni: c.numero_documento,
              email: c.email || '',
              programa: c.programa_titulo || '',
              tipo: tipoUpper === 'CIP' ? 'CIP (Nacional)' : (tipoUpper === 'MIAMI' ? 'MIAMI (Internacional)' : 'Externa'),
              tipoRaw: tipoUpper,
              fecha: c.fecha_emision || (c.created_at ? String(c.created_at).split('T')[0] : ''),
              estado: esPendiente ? 'Pendiente' : 'Emitido',
              codigo: c.codigo_verificacion,
              archivo_pdf_url: snapshot.archivo_pdf_url || null,
              ...(datosCip ? {
                fechaInicioBase: datosCip.fechaInicioBase,
                fechaFinExamen: datosCip.fechaFinExamen,
                tieneExamenRegistrado: datosCip.tieneExamenRegistrado
              } : {})
            });
          }

          const cod = c.codigo_verificacion || String(c.id);
          codigosExistentes.add(cod);
          codigosExistentes.add(`${c.numero_documento}-${c.tipo}-${c.programa_titulo}-${c.modulo_titulo || 'GENERAL'}`);

          // Las solicitudes CIP/MIAMI/EXTERNA pendientes solo aparecen en Certificaciones Externas hasta ser asignadas
          if (esPendiente) return;

          const defaultModeloId = c.tipo === 'MODULAR' ? 'mod-avanza-mod' : (c.tipo === 'DIPLOMA' ? 'mod-avanza-dip' : 'mod-03');

          realEmitidos.push({
            id: c.id,
            codigo: c.codigo_verificacion,
            tipo: c.tipo,
            estudiante: c.estudiante_nombre,
            dni: c.numero_documento,
            numero_documento: c.numero_documento,
            tipo_documento: normalizarTipoDocumento(profilePorDni.get(String(c.numero_documento || '').trim())?.tipo_documento || c.tipo_documento),
            email: `${c.numero_documento}@edumin.pe`,
            programa: c.programa_titulo,
            modulo: c.modulo_titulo,
            nota: c.nota_final !== null && c.nota_final !== undefined && Number(c.nota_final) > 0
              ? Math.round(Number(c.nota_final))
              : null,
            horas: separarHorasCreditos(c.horas_lectivas || (c.tipo === 'MODULAR' ? '108 horas académicas' : (c.tipo === 'CURSO' ? '40 horas académicas' : (c.tipo === 'TALLER' ? '20 horas académicas' : '325 horas académicas'))), c.creditos).horas,
            creditos: separarHorasCreditos(c.horas_lectivas, c.creditos || snapshot.creditos).creditos,
            fecha: c.fecha_emision ? String(c.fecha_emision) : new Date().toISOString().split('T')[0],
            estadoFinanciero: c.estado_financiero_al_dia ? 'AL_DIA' : 'DEUDA_PENDIENTE',
            habilitado: c.estado_financiero_al_dia !== false,
            modelo_id: snapshot.modelo_id || defaultModeloId,
            plantilla_snapshot: snapshot,
            categoria: c.tipo === 'DIPLOMA' || c.tipo === 'MODULAR' ? 'Diplomados Oficiales' : (c.tipo === 'TALLER' ? 'Talleres' : 'Cursos de Alta Especialización')
          });
        });
      }

      // 2. Sincronización automática de cursos/talleres/modulares completados desde profiles que falten en certificaciones
      try {
        let modelosConfig: any[] = [];
        try {
          const { modelos } = await obtenerModelosCertificados(admin);
          modelosConfig = modelos;
        } catch {
          // Ignorar fallback de modelos
        }

        const resolverModeloVigente = (tipo: string, productoTitulo?: string, productoId?: string) => {
          const tipoUpper = tipo.toUpperCase();
          const limpiar = (s: string) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
          const titNorm = limpiar(productoTitulo || '');
          const idNorm = (productoId || '').trim().toUpperCase();

          if (productoTitulo || productoId) {
            const porProducto = modelosConfig.find((m: any) => {
              if (String(m.tipo).toUpperCase() !== tipoUpper || m.asignacionAlcance !== 'PRODUCTO_ESPECIFICO') return false;
              if (idNorm && (
                m.recursoAsignadoCodigo?.toUpperCase() === idNorm ||
                m.recursoAsignadoId?.toUpperCase() === idNorm ||
                m.recursoAsignadoId === productoId
              )) return true;
              if (m.recursoAsignadoNombre) {
                const nomNorm = limpiar(m.recursoAsignadoNombre);
                if (nomNorm && titNorm && (titNorm.includes(nomNorm) || nomNorm.includes(titNorm))) return true;
              }
              if (m.nombre) {
                const modNomNorm = limpiar(m.nombre);
                if (modNomNorm && titNorm && (titNorm.includes(modNomNorm) || modNomNorm.includes(titNorm))) return true;
              }
              return false;
            });
            if (porProducto) return porProducto;
          }
          const superplantilla = modelosConfig.find((m: any) =>
            String(m.tipo).toUpperCase() === tipoUpper &&
            (m.asignacionAlcance === 'SUPERPLANTILLA_GLOBAL' || m.esPredeterminado)
          );
          if (superplantilla) return superplantilla;
          if (tipoUpper === 'TALLER') {
            const cursoGlobal = modelosConfig.find((m: any) =>
              String(m.tipo).toUpperCase() === 'CURSO' &&
              (m.asignacionAlcance === 'SUPERPLANTILLA_GLOBAL' || m.esPredeterminado)
            );
            if (cursoGlobal) return cursoGlobal;
          }
          return modelosConfig.find((m: any) => String(m.tipo).toUpperCase() === tipoUpper) || null;
        };

        const resolverCreditosModelo = (modelo: any, tipo: string): string | null => {
          const dis = modelo?.disenoCoordenadas;
          if (dis?.creditos?.visible !== true) return null;
          const val = String(dis?.creditos?.creditosValor || modelo?.creditos || '').trim();
          const num = val.match(/\d+/)?.[0] || (tipo === 'DIPLOMA' ? '13' : '4');
          const sufijo = String(dis?.creditos?.sufijo ?? dis?.creditos?.sufijoCreditos ?? '').trim() || 'créditos académicos';
          return `${num} ${sufijo}`;
        };

        const construirSnapshot = (
          modelo: any,
          fallbackId: string,
          fallbackOrientacion: 'horizontal' | 'vertical',
          horasVal: string,
          fechaVal: string,
          creditosVal?: string | null
        ) => ({
          ...(modelo ? {
            modelo_id: modelo.id,
            nombre: modelo.nombre,
            orientacion: modelo.orientacion || fallbackOrientacion,
            imagenFondoUrl: modelo.imagenFondoUrl,
            disenoCoordenadas: modelo.disenoCoordenadas,
            incluyeQr: modelo.incluyeQr !== false,
          } : {
            modelo_id: fallbackId,
            orientacion: fallbackOrientacion,
            incluyeQr: true,
          }),
          horas: horasVal,
          ...(creditosVal ? { creditos: creditosVal } : {}),
          fechaEmision: fechaVal,
        });

        // Cargar catálogo de diplomados y cursos desde Supabase para leer la duración y créditos reales configurados por producto
        const { data: catalogoBd } = await admin
          .from('diplomados_y_cursos')
          .select('id, codigo, titulo, tipo, horas, creditos');

        const normalizarStr = (s: string) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

        const buscarProductoEnCatalogo = (id?: string, codigo?: string, titulo?: string) => {
          if (!catalogoBd || catalogoBd.length === 0) return null;
          const idNorm = normalizarStr(id || '');
          const codNorm = normalizarStr(codigo || '');
          const titNorm = normalizarStr(titulo || '');
          return catalogoBd.find((p: any) => {
            if (idNorm && normalizarStr(p.id) === idNorm) return true;
            if (codNorm && normalizarStr(p.codigo) === codNorm) return true;
            if (titNorm && normalizarStr(p.titulo) === titNorm) return true;
            if (titNorm && normalizarStr(p.titulo).includes(titNorm)) return true;
            if (titNorm && titNorm.includes(normalizarStr(p.titulo))) return true;
            return false;
          }) || null;
        };

        const { data: profiles } = await admin
          .from('profiles')
          .select('id, numero_documento, tipo_documento, nombres, apellidos, bloqueado, diplomados, cursos');

        if (profiles && profiles.length > 0) {
          for (const p of profiles) {
            const dni = p.numero_documento;
            if (!dni) continue;
            const docTipo = p.tipo_documento || 'DNI';
            const estudianteNombre = `${p.nombres || ''} ${p.apellidos || ''}`.trim() || 'Estudiante EDUMIN';

            // Sincronizar modulares
            const dips = parseDiplomadosFromProfile(p);
            for (const d of dips) {
              const modsList = d.modulos || [];
              for (let mIdx = 0; mIdx < modsList.length; mIdx++) {
                const m = modsList[mIdx];
                const estaAprobado = Boolean(m.completado) || Boolean(m.codigo_cert) || (Number(m.nota) >= 12 && (m as any).rendido);
                if (estaAprobado) {
                  const modNombre = m.nombre || m.codigo || 'Módulo';
                  const cod = m.codigo_cert || normalizarCodigoCertificado(generarCodigoUnicoCertificado());
                  const key1 = cod;
                  const key2 = `${dni}-MODULAR-${d.titulo}-${modNombre}`;
                  if (!codigosExistentes.has(key1) && !codigosExistentes.has(key2)) {
                    codigosExistentes.add(key1);
                    codigosExistentes.add(key2);
                    const modeloVigenteMod = resolverModeloVigente('MODULAR', d.titulo, d.id);
                    const horasMod = m.horas || formatearHorasModulo(mIdx, modsList.length, (d as any).horas || 325);
                    const creditosMod = resolverCreditosModelo(modeloVigenteMod, 'MODULAR');
                    const fechaMod = m.fecha || new Date().toISOString().split('T')[0];
                    const snapshotMod = construirSnapshot(modeloVigenteMod, 'mod-avanza-mod', 'horizontal', horasMod, fechaMod, creditosMod);

                    const nuevoCert = {
                      codigo_verificacion: cod,
                      profile_id: p.id,
                      numero_documento: dni,
                      tipo_documento: docTipo,
                      estudiante_nombre: estudianteNombre,
                      tipo: 'MODULAR',
                      programa_titulo: d.titulo,
                      modulo_titulo: modNombre,
                      horas_lectivas: horasMod,
                      creditos: creditosMod,
                      nota_final: typeof m.nota === 'number' && m.nota > 0 ? Math.round(m.nota) : 16,
                      fecha_emision: fechaMod,
                      estado_financiero_al_dia: !p.bloqueado,
                      plantilla_snapshot: snapshotMod
                    };
                    const { error: errInsMod } = await admin.from('certificaciones').insert(nuevoCert);
                    if (errInsMod && /creditos/i.test(errInsMod.message || '')) {
                      const { creditos: _omit, ...sinCreditos } = nuevoCert;
                      await admin.from('certificaciones').insert(sinCreditos);
                    }
                    realEmitidos.push({
                      id: `sync-${cod}`,
                      codigo: cod,
                      tipo: 'MODULAR',
                      estudiante: estudianteNombre,
                      dni: dni,
                      numero_documento: dni,
                      tipo_documento: docTipo,
                      email: `${dni}@edumin.pe`,
                      programa: d.titulo,
                      modulo: modNombre,
                      nota: typeof m.nota === 'number' && m.nota > 0 ? Math.round(m.nota) : 16,
                      horas: horasMod,
                      fecha: fechaMod,
                      estadoFinanciero: !p.bloqueado ? 'AL_DIA' : 'DEUDA_PENDIENTE',
                      habilitado: !p.bloqueado,
                      modelo_id: snapshotMod.modelo_id,
                      plantilla_snapshot: snapshotMod,
                      categoria: 'Diplomados Oficiales'
                    });
                  }
                }
              }
            }

            // Sincronizar cursos y talleres
            const cursos = parseCursosFromProfile(p);
            for (const c of cursos) {
              const completado = Boolean(c.completado) || Number(c.avance) >= 100 || Boolean((c as any).codigo_cert);
              if (completado) {
                const esTaller = (c as any).tipo === 'TALLER' || c.id?.toLowerCase().startsWith('tal-') || c.codigo?.toLowerCase().startsWith('tal-') || c.titulo?.toUpperCase().includes('TALLER');
                const tipoCert = esTaller ? 'TALLER' : 'CURSO';
                const cod = (c as any).codigo_cert || normalizarCodigoCertificado(generarCodigoUnicoCertificado());
                const key1 = cod;
                const key2 = `${dni}-${tipoCert}-${c.titulo}-GENERAL`;
                if (!codigosExistentes.has(key1) && !codigosExistentes.has(key2)) {
                  codigosExistentes.add(key1);
                  codigosExistentes.add(key2);
                  const modeloVigenteCur = resolverModeloVigente(tipoCert, c.titulo, c.id);
                  const prodCatCur = buscarProductoEnCatalogo(c.id, c.codigo, c.titulo);
                  const horasCatalogoCur = prodCatCur?.horas ? (String(prodCatCur.horas).toLowerCase().includes('hora') ? String(prodCatCur.horas) : `${prodCatCur.horas} horas académicas`) : '';
                  const duracionRawCur = c.horas || c.duracion || horasCatalogoCur;
                  const horasCur = duracionRawCur
                    ? (String(duracionRawCur).toLowerCase().includes('hora') ? String(duracionRawCur) : `${duracionRawCur} horas académicas`)
                    : (modeloVigenteCur?.horas && !modeloVigenteCur.horas.includes('325') ? modeloVigenteCur.horas : (esTaller ? '10 horas académicas' : '30 horas académicas'));
                  const creditosCur = resolverCreditosModelo(modeloVigenteCur, tipoCert);
                  const fechaCur = c.fecha || new Date().toISOString().split('T')[0];
                  const snapshotCur = construirSnapshot(modeloVigenteCur, 'mod-226455', 'vertical', horasCur, fechaCur, creditosCur);

                  const nuevoCert = {
                    codigo_verificacion: cod,
                    profile_id: p.id,
                    numero_documento: dni,
                    tipo_documento: docTipo,
                    estudiante_nombre: estudianteNombre,
                    tipo: tipoCert,
                    programa_titulo: c.titulo,
                    modulo_titulo: null,
                    horas_lectivas: horasCur,
                    creditos: creditosCur,
                    nota_final: typeof c.nota === 'number' && c.nota > 0 ? Math.round(c.nota) : null,
                    fecha_emision: fechaCur,
                    estado_financiero_al_dia: !p.bloqueado,
                    plantilla_snapshot: snapshotCur
                  };
                  const { error: errInsCur } = await admin.from('certificaciones').insert(nuevoCert);
                  if (errInsCur && /creditos/i.test(errInsCur.message || '')) {
                    const { creditos: _omit, ...sinCreditos } = nuevoCert;
                    await admin.from('certificaciones').insert(sinCreditos);
                  }
                  realEmitidos.push({
                    id: `sync-${cod}`,
                    codigo: cod,
                    tipo: tipoCert,
                    estudiante: estudianteNombre,
                    dni: dni,
                    numero_documento: dni,
                    tipo_documento: docTipo,
                    email: `${dni}@edumin.pe`,
                    programa: c.titulo,
                    modulo: null,
                    nota: typeof c.nota === 'number' && c.nota > 0 ? Math.round(c.nota) : null,
                    horas: horasCur,
                    fecha: fechaCur,
                    estadoFinanciero: !p.bloqueado ? 'AL_DIA' : 'DEUDA_PENDIENTE',
                    habilitado: !p.bloqueado,
                    modelo_id: snapshotCur.modelo_id,
                    plantilla_snapshot: snapshotCur,
                    categoria: esTaller ? 'Talleres' : 'Cursos de Alta Especialización'
                  });
                }
              }
            }
          }
        }
      } catch (errSync) {
        console.warn('Advertencia en sincronización de perfiles con certificaciones:', errSync);
      }
    } catch (err) {
      console.error('Error al consultar tabla certificaciones:', err);
    }

    return NextResponse.json({
      solicitudes,
      emitidos: realEmitidos,
      resumen: {
        totalEmitidos: realEmitidos.length,
        diplomasGenerales: realEmitidos.filter(c => c.tipo === 'DIPLOMA').length,
        modulares: realEmitidos.filter(c => c.tipo === 'MODULAR').length,
        cursosTalleres: realEmitidos.filter(c => c.tipo === 'CURSO' || c.tipo === 'TALLER').length,
        habilitados: realEmitidos.filter(c => c.habilitado).length,
        retenidosDeuda: realEmitidos.filter(c => !c.habilitado).length
      }
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Error al obtener certificaciones' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const admin = createAdminClient();

    // Emisión manual directa de certificado (sin requerir examen previo del estudiante)
    if (body.accion === 'EMITIR_MANUAL') {
      const {
        estudiante,
        dni,
        programa,
        modulo,
        tipo,
        horas,
        nota,
        fecha,
        modelo_id,
        habilitado,
        plantilla_snapshot
      } = body;

      const codigoGenerado = normalizarCodigoCertificado(
        body.codigo || generarCodigoUnicoCertificado()
      );

      const fechaEmision = fecha || new Date().toISOString().split('T')[0];
      const cargaAcademica = separarHorasCreditos(horas || (tipo === 'MODULAR' ? '108 horas académicas' : (tipo === 'DIPLOMA' ? '325 horas académicas' : '24 horas cronológicas')), body.creditos);
      const horasLectivas = cargaAcademica.horas;
      const notaFinal = nota !== undefined && nota !== null && nota !== '' && Number(nota) > 0
        ? Math.round(Number(nota))
        : null;
      const estadoHabilitado = habilitado !== false;
      let tipoDocumentoEmitido = normalizarTipoDocumento(body.tipo_documento || (String(dni || '').length === 8 && /^\d+$/.test(String(dni)) ? 'DNI' : 'OTRO'));

      // 1. Guardar en tabla certificaciones
      let certId = `cert-man-${Date.now()}`;
      try {
        let snapshotFinal = plantilla_snapshot || {};
        if (!snapshotFinal.imagenFondoUrl || !snapshotFinal.disenoCoordenadas) {
          try {
            const { data: logData } = await admin
              .from('audit_logs')
              .select('detalles')
              .eq('accion', 'CONFIG_MODELOS_CERTIFICADOS')
              .order('created_at', { ascending: false })
              .limit(1)
              .maybeSingle();
            const modelos = logData?.detalles?.modelos || [];
            const mMatch = (modelo_id ? modelos.find((m: any) => m.id === modelo_id) : null) ||
              modelos.find((m: any) => String(m.tipo).toUpperCase() === String(tipo || 'DIPLOMA').toUpperCase() && (m.asignacionAlcance === 'SUPERPLANTILLA_GLOBAL' || m.esPredeterminado)) ||
              modelos.find((m: any) => String(m.tipo).toUpperCase() === String(tipo || 'DIPLOMA').toUpperCase());
            if (mMatch) {
              snapshotFinal = {
                modelo_id: mMatch.id,
                nombrePlantilla: mMatch.nombre,
                horas: horasLectivas,
                ciudad: 'Arequipa',
                orientacion: mMatch.orientacion || (tipo === 'CURSO' ? 'vertical' : 'horizontal'),
                imagenFondoUrl: mMatch.imagenFondoUrl,
                disenoCoordenadas: mMatch.disenoCoordenadas,
                incluyeQr: mMatch.incluyeQr !== false,
                fechaEmision: fechaEmision
              };
            }
          } catch {
            // Ignorar fallback
          }
        }

        const { data: profDoc } = await admin
          .from('profiles')
          .select('id, tipo_documento, numero_documento, diplomados, created_at')
          .eq('numero_documento', dni)
          .limit(1)
          .maybeSingle();

        tipoDocumentoEmitido = normalizarTipoDocumento(body.tipo_documento || profDoc?.tipo_documento || tipoDocumentoEmitido);

        let modulosEnFinal = Array.isArray(snapshotFinal.modulos_en) ? snapshotFinal.modulos_en : undefined;
        if (String(tipo || '').toUpperCase() === 'MIAMI' && (!modulosEnFinal || modulosEnFinal.length === 0)) {
          modulosEnFinal = await obtenerModulosEnDiplomado(admin, programa);
        }

        let fechasCipManual: { fechaInicio: string; fechaFin: string } | null = null;
        if (String(tipo || '').toUpperCase() === 'CIP') {
          const datosCip = await resolverDatosFechasCip(admin, profDoc?.numero_documento || dni, programa, profDoc);
          const fechaFinBase = body.fechaFinCip || datosCip.fechaFinExamen || fechaEmision;
          const calc = calcularFechasCip(datosCip.fechaInicioBase, fechaFinBase);
          fechasCipManual = { fechaInicio: calc.fechaInicio, fechaFin: calc.fechaFin };
        }

        const { data: certInsertado, error: errInsert } = await admin
          .from('certificaciones')
          .insert({
            codigo_verificacion: codigoGenerado,
            estudiante_nombre: capitalizarPalabras(estudiante || ''),
            numero_documento: profDoc?.numero_documento || dni,
            tipo_documento: tipoDocumentoEmitido,
            tipo: tipo || 'DIPLOMA',
            programa_titulo: programa,
            modulo_titulo: modulo || (modulosEnFinal?.[0] ?? null),
            horas_lectivas: horasLectivas,
            ...(cargaAcademica.creditos ? { creditos: cargaAcademica.creditos } : {}),
            nota_final: notaFinal,
            fecha_emision: fechaEmision,
            estado_financiero_al_dia: estadoHabilitado,
            plantilla_snapshot: {
              ...snapshotFinal,
              ...(modulosEnFinal && modulosEnFinal.length > 0 ? { modulos_en: modulosEnFinal } : {}),
              ...(fechasCipManual ? fechasCipManual : {}),
              modelo_id: modelo_id || snapshotFinal.modelo_id || 'mod-avanza-dip',
              horas: [horasLectivas, cargaAcademica.creditos].filter(Boolean).join(' y '),
              estado_tramite: 'EMITIDO'
            }
          })
          .select()
          .maybeSingle();

        if (certInsertado) {
          certId = certInsertado.id;
        } else if (errInsert) {
          console.warn('Advertencia insertando en tabla certificaciones:', errInsert.message);
        }
      } catch (errDb) {
        console.error('Error insertando en certificaciones:', errDb);
      }

      // 2. Si el estudiante existe en profiles, sincronizar su aula virtual
      try {
        const { data: profile } = await admin
          .from('profiles')
          .select('id, diplomados, cursos')
          .eq('numero_documento', dni)
          .maybeSingle();

        if (profile) {
          if (tipo === 'DIPLOMA' || tipo === 'MODULAR') {
            const dList = parseDiplomadosFromProfile(profile);
            let dipTarget = dList.find(d => (d.titulo || '').toLowerCase() === (programa || '').toLowerCase());
            if (!dipTarget && dList.length > 0) {
              dipTarget = dList[0];
            }
            if (dipTarget) {
              if (tipo === 'DIPLOMA') {
                dipTarget.completado = true;
                dipTarget.avance = 100;
                dipTarget.codigo = codigoGenerado;
                dipTarget.fecha = fechaEmision;
                dipTarget.horas = horasLectivas;
                (dipTarget as any).modelo_id = modelo_id;
              } else if (tipo === 'MODULAR') {
                const targetMod = (dipTarget.modulos || []).find((m: any) => 
                  (m.nombre || m.titulo || '').toLowerCase().includes((modulo || '').toLowerCase())
                );
                if (targetMod) {
                  targetMod.completado = true;
                  if (notaFinal !== null) targetMod.nota = notaFinal;
                  targetMod.codigo_cert = codigoGenerado;
                  (targetMod as any).fecha_emision = fechaEmision;
                  (targetMod as any).modelo_id = modelo_id;
                }
              }
              await admin.from('profiles').update({
                diplomados: `DIPLOMADOS_LIST|${JSON.stringify(dList)}`
              }).eq('id', profile.id);
            }
          } else if (tipo === 'CURSO' || tipo === 'TALLER') {
            const cList = parseCursosFromProfile(profile);
            let curTarget = cList.find(c => (c.titulo || '').toLowerCase() === (programa || '').toLowerCase());
            if (curTarget) {
              curTarget.completado = true;
              curTarget.codigo = codigoGenerado;
              curTarget.fecha = fechaEmision;
              if (notaFinal !== null) curTarget.nota = notaFinal;
              curTarget.horas = horasLectivas;
              (curTarget as any).modelo_id = modelo_id;
              await admin.from('profiles').update({
                cursos: `CURSOS_LIST|${JSON.stringify(cList)}`
              }).eq('id', profile.id);
            }
          }
        }
      } catch (eProf) {
        console.warn('Error sincronizando con profile del estudiante:', eProf);
      }

      // 3. Auditoría de emisión manual
      try {
        await admin.from('audit_logs').insert({
          usuario_email: 'admin@edumin.pe',
          accion: 'EMISION_MANUAL_CERTIFICADO',
          detalles: {
            estudiante,
            numero_documento: dni,
            programa,
            modulo,
            tipo,
            codigo: codigoGenerado,
            horas: horasLectivas,
            nota: notaFinal
          }
        });
      } catch (e) {
        console.error(e);
      }

      return NextResponse.json({
        success: true,
        message: `¡Certificado emitido y habilitado con éxito! Código oficial: ${codigoGenerado}`,
        certificado: {
          id: certId,
          codigo: codigoGenerado,
          tipo,
          tipo_documento: tipoDocumentoEmitido,
          estudiante,
          dni,
          email: `${dni}@edumin.pe`,
          programa,
          modulo: modulo || null,
          nota: notaFinal,
          horas: horasLectivas,
          fecha: fechaEmision,
          estadoFinanciero: estadoHabilitado ? 'AL_DIA' : 'DEUDA_PENDIENTE',
          habilitado: estadoHabilitado,
          modelo_id: modelo_id || 'mod-avanza-dip',
          plantilla_snapshot: {
            ...(plantilla_snapshot || {}),
            modelo_id: modelo_id || 'mod-avanza-dip',
            horas: horasLectivas
          },
          categoria: tipo === 'DIPLOMA' || tipo === 'MODULAR' ? 'Diplomados Oficiales' : (tipo === 'TALLER' ? 'Talleres' : 'Cursos de Alta Especialización')
        }
      });
    }

    // Aprobar solicitud pendiente de CIP / MIAMI (asignando PDF subido o plantilla del LMS)
    if (body.accion === 'APROBAR_CONVENIO') {
      const { id, dni, codigoQr, modo, archivo_pdf_url, modelo_id } = body;
      const codigoFinal = normalizarCodigoCertificado(codigoQr || generarCodigoUnicoCertificado());
      const fechaHoy = new Date().toISOString().split('T')[0];

      const { data: rowActual } = await admin
        .from('certificaciones')
        .select('*')
        .eq('id', id)
        .maybeSingle();

      const tipoCert = String(rowActual?.tipo || body.tipo || 'CIP').toUpperCase();
      const programaTitulo = rowActual?.programa_titulo || body.programa || 'DIPLOMADO';
      const docAlumno = String(rowActual?.numero_documento || dni || '').trim();

      // Resolver datos reales del diplomado (duración, créditos) y nota final del estudiante
      let notaFinalDip: number | null = rowActual?.nota_final ?? null;
      let estudianteNombreReal = rowActual?.estudiante_nombre || '';
      let horasDipFinal = '';
      let creditosDipFinal = '';

      const [{ data: profAlumno }, { data: catDips }] = await Promise.all([
        docAlumno
          ? admin.from('profiles').select('id, nombres, apellidos, diplomados, created_at').eq('numero_documento', docAlumno).limit(1).maybeSingle()
          : Promise.resolve({ data: null }),
        admin.from('diplomados_y_cursos').select('id, codigo, titulo, horas, creditos')
      ]);

      if (profAlumno) {
        const nomReal = `${profAlumno.nombres || ''} ${profAlumno.apellidos || ''}`.trim();
        if (nomReal) estudianteNombreReal = nomReal;
        const dips = parseDiplomadosFromProfile(profAlumno);
        const norm = (s: string) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
        const dipMatch = dips.find((d: any) => norm(d.titulo) === norm(programaTitulo)) || dips[0];
        if (dipMatch) {
          const notasMods = (dipMatch.modulos || [])
            .map((m: any) => Number(m.nota || 0))
            .filter((n: number) => n > 0);
          if (notasMods.length > 0) {
            notaFinalDip = Math.round(notasMods.reduce((a: number, b: number) => a + b, 0) / notasMods.length);
          } else if (Number((dipMatch as any).promedio || (dipMatch as any).nota || 0) > 0) {
            notaFinalDip = Math.round(Number((dipMatch as any).promedio || (dipMatch as any).nota));
          }
        }
      }

      if (Array.isArray(catDips) && catDips.length > 0) {
        const norm = (s: string) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
        const catMatch = catDips.find((c: any) => norm(c.titulo) === norm(programaTitulo));
        if (catMatch) {
          if (Number(catMatch.horas) > 0) horasDipFinal = `${catMatch.horas} horas académicas`;
          if (Number(catMatch.creditos) > 0) creditosDipFinal = `${catMatch.creditos} créditos académicos`;
        }
      }

      if (!horasDipFinal) horasDipFinal = '325 horas académicas';
      if (!creditosDipFinal) creditosDipFinal = '13 créditos académicos';

      let snapshotNuevo: any = {
        ...(rowActual?.plantilla_snapshot || {}),
        estado_tramite: 'EMITIDO',
        modo_emision: modo === 'PDF' ? 'PDF' : 'PLANTILLA',
        horas: horasDipFinal,
        creditos: creditosDipFinal
      };

      let moduloTituloFinal = rowActual?.modulo_titulo || null;

      if (modo === 'PDF' && archivo_pdf_url) {
        snapshotNuevo.archivo_pdf_url = archivo_pdf_url;
      } else {
        const { modelos } = await obtenerModelosCertificados();
        const mMatch = (modelo_id ? modelos.find((m: any) => m.id === modelo_id) : null) ||
          modelos.find((m: any) => String(m.tipo).toUpperCase() === tipoCert && (m.asignacionAlcance === 'SUPERPLANTILLA_GLOBAL' || m.esPredeterminado)) ||
          modelos.find((m: any) => String(m.tipo).toUpperCase() === tipoCert);

        if (mMatch) {
          snapshotNuevo = {
            ...snapshotNuevo,
            modelo_id: mMatch.id,
            nombrePlantilla: mMatch.nombre,
            orientacion: mMatch.orientacion || 'horizontal',
            imagenFondoUrl: mMatch.imagenFondoUrl,
            disenoCoordenadas: mMatch.disenoCoordenadas,
            incluyeQr: mMatch.incluyeQr !== false,
            fechaEmision: fechaHoy
          };
        }

        if (tipoCert === 'MIAMI') {
          const modulosEn = await obtenerModulosEnDiplomado(admin, programaTitulo);
          if (modulosEn.length > 0) {
            snapshotNuevo.modulos_en = modulosEn;
            moduloTituloFinal = modulosEn[0];
          }
        }
      }

      if (tipoCert === 'CIP') {
        const datosCip = await resolverDatosFechasCip(admin, docAlumno, programaTitulo, profAlumno);
        const fechaFinBase = body.fechaFinCip || datosCip.fechaFinExamen || fechaHoy;
        const calcCip = calcularFechasCip(datosCip.fechaInicioBase, fechaFinBase);
        snapshotNuevo.fechaInicio = calcCip.fechaInicio;
        snapshotNuevo.fechaFin = calcCip.fechaFin;
      }

      await admin
        .from('certificaciones')
        .update({
          codigo_verificacion: codigoFinal,
          fecha_emision: fechaHoy,
          modulo_titulo: moduloTituloFinal,
          nota_final: notaFinalDip,
          horas_lectivas: horasDipFinal,
          creditos: creditosDipFinal,
          ...(estudianteNombreReal ? { estudiante_nombre: estudianteNombreReal } : {}),
          plantilla_snapshot: snapshotNuevo
        })
        .eq('id', id);

      return NextResponse.json({
        success: true,
        codigo: codigoFinal,
        message: `Certificación ${tipoCert} emitida y habilitada exitosamente.`
      });
    }

    // Solicitud de certificación CIP / MIAMI desde la vista del estudiante
    const { id, dni, codigoQr, tipo: tipoSolicitado, programa: programaSolicitado } = body;

    if (tipoSolicitado === 'CIP' || tipoSolicitado === 'MIAMI') {
      const { data: prof } = await admin
        .from('profiles')
        .select('id, nombres, apellidos, tipo_documento, numero_documento, solicitud_rectificacion')
        .eq('numero_documento', dni)
        .limit(1)
        .maybeSingle();

      if (prof?.solicitud_rectificacion?.estado === 'Pendiente') {
        return NextResponse.json(
          { error: 'Tienes una solicitud de rectificación de datos pendiente. Espera a que administración la resuelva antes de solicitar este certificado.' },
          { status: 400 }
        );
      }

      const nombreEst = prof
        ? `${prof.nombres || ''} ${prof.apellidos || ''}`.trim() || 'Estudiante EDUMIN'
        : 'Estudiante EDUMIN';

      const { data: yaExiste } = await admin
        .from('certificaciones')
        .select('id')
        .eq('numero_documento', dni)
        .eq('tipo', tipoSolicitado)
        .eq('programa_titulo', programaSolicitado || 'DIPLOMADO')
        .limit(1)
        .maybeSingle();

      if (!yaExiste) {
        const codigoTemp = generarCodigoUnicoCertificado();
        await admin.from('certificaciones').insert({
          codigo_verificacion: codigoTemp,
          profile_id: prof?.id || null,
          estudiante_nombre: nombreEst,
          tipo_documento: prof?.tipo_documento || 'DNI',
          numero_documento: dni,
          tipo: tipoSolicitado,
          programa_titulo: programaSolicitado || 'DIPLOMADO',
          modulo_titulo: null,
          horas_lectivas: '325 horas académicas',
          creditos: '13 créditos académicos',
          fecha_emision: new Date().toISOString().split('T')[0],
          estado_financiero_al_dia: true,
          plantilla_snapshot: {
            estado_tramite: 'PENDIENTE',
            tipo_convenio: tipoSolicitado
          }
        });
      }
    }

    // Registrar en auditoría
    try {
      await admin.from('audit_logs').insert({
        usuario_email: 'admin@edumin.pe',
        accion: 'EMITIR_CERTIFICADO_CIP_MIAMI',
        detalles: {
          solicitudId: id,
          numero_documento: dni,
          tipo: tipoSolicitado || 'CIP',
          programa: programaSolicitado || null,
          codigoQr: codigoQr || `EDM-CIP-2026-${Math.floor(1000 + Math.random() * 9000)}`
        }
      });
    } catch (e) {
      console.error(e);
    }

    return NextResponse.json({ success: true, message: 'Solicitud registrada exitosamente.' });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Error al emitir certificado' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const { id, codigo, action, horas, modelo_id, fecha, plantilla_snapshot } = body;
    const admin = createAdminClient();

    let updateFields: any = {};
    const cargaActualizada = horas !== undefined ? separarHorasCreditos(horas, body.creditos) : null;
    if (horas !== undefined) updateFields.horas_lectivas = cargaActualizada?.horas;
    if (cargaActualizada?.creditos) updateFields.creditos = cargaActualizada.creditos;
    if (fecha !== undefined) updateFields.fecha_emision = fecha;
    if (modelo_id !== undefined || plantilla_snapshot !== undefined) {
      updateFields.plantilla_snapshot = {
        ...(plantilla_snapshot || {}),
        modelo_id: modelo_id || plantilla_snapshot?.modelo_id,
        horas: horas !== undefined
          ? [cargaActualizada?.horas, cargaActualizada?.creditos].filter(Boolean).join(' y ')
          : plantilla_snapshot?.horas
      };
    }

    const isUuid = id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

    // 1. Actualizar o insertar en la tabla certificaciones
    if (Object.keys(updateFields).length > 0) {
      let updatedRows = 0;
      if (isUuid) {
        const { data } = await admin.from('certificaciones').update(updateFields).eq('id', id).select();
        updatedRows = (data || []).length;
      }
      if (updatedRows === 0 && codigo) {
        const { data } = await admin.from('certificaciones').update(updateFields).eq('codigo_verificacion', codigo).select();
        updatedRows = (data || []).length;
      }

      // Si no existía aún en la tabla certificaciones, registrarlo
      if (updatedRows === 0 && (codigo || isUuid)) {
        try {
          await admin.from('certificaciones').insert({
            codigo_verificacion: normalizarCodigoCertificado(codigo || `EDM-CERT-${Date.now()}`),
            tipo: body.tipo || (body.modulo ? 'MODULAR' : 'DIPLOMA'),
            estudiante_nombre: capitalizarPalabras(body.estudiante || 'Estudiante EDUMIN'),
            numero_documento: body.dni || '71234567',
            programa_titulo: body.programa || 'DIPLOMADO',
            modulo_titulo: body.modulo || null,
            horas_lectivas: cargaActualizada?.horas || '108 horas académicas',
            ...(cargaActualizada?.creditos ? { creditos: cargaActualizada.creditos } : {}),
            nota_final: body.nota || 18,
            fecha_emision: fecha || new Date().toISOString().split('T')[0],
            estado_financiero_al_dia: true,
            plantilla_snapshot: updateFields.plantilla_snapshot || { modelo_id: modelo_id || 'mod-avanza-mod' }
          });
        } catch (e) {
          console.error('Error insertando certificación en PATCH:', e);
        }
      }
    }

    // 2. Sincronizar en profiles (profiles.diplomados y profiles.cursos) para persistencia total
    if (codigo || id) {
      try {
        const { data: allProfiles } = await admin.from('profiles').select('id, diplomados, cursos');
        if (allProfiles) {
          for (const p of allProfiles) {
            let modified = false;
            let dList = parseDiplomadosFromProfile(p);
            let cList = parseCursosFromProfile(p);

            dList.forEach(d => {
              if (d.codigo === codigo) {
                if (modelo_id) (d as any).modelo_id = modelo_id;
                if (horas) d.horas = horas;
                if (fecha) d.fecha = fecha;
                modified = true;
              }
              (d.modulos || []).forEach(m => {
                if (m.codigo_cert === codigo) {
                  if (modelo_id) (m as any).modelo_id = modelo_id;
                  if (horas) m.horas = horas;
                  if (fecha) m.fecha = fecha;
                  modified = true;
                }
              });
            });

            cList.forEach(c => {
              if (c.codigo === codigo) {
                if (modelo_id) (c as any).modelo_id = modelo_id;
                if (horas) c.horas = horas;
                if (fecha) c.fecha = fecha;
                modified = true;
              }
            });

            if (modified) {
              await admin.from('profiles').update({
                diplomados: `DIPLOMADOS_LIST|${JSON.stringify(dList)}`,
                cursos: `CURSOS_LIST|${JSON.stringify(cList)}`
              }).eq('id', p.id);
            }
          }
        }
      } catch (errProfile) {
        console.error('Error sincronizando modelo en profiles:', errProfile);
      }
    }

    return NextResponse.json({ success: true, message: 'Certificación actualizada exitosamente en Supabase.' });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Error al actualizar certificación' }, { status: 500 });
  }
}

'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  GraduationCap,
  LayoutTemplate,
  Loader2,
  UserCheck,
  X,
} from 'lucide-react';
import { formatearHorasModulo } from '@/lib/utils/certificateUtils';
import { esCursoTaller } from '@/lib/utils/profileParser';

export type TipoCertificadoManual = 'DIPLOMA' | 'MODULAR' | 'CURSO' | 'TALLER' | 'CIP' | 'MIAMI';

interface HabilitarCertificadoModalProps {
  abierto: boolean;
  onClose: () => void;
  /** Cuando se abre desde Ficha 360, fija al estudiante y filtra programas a su matrícula */
  estudianteFijo?: any;
  /** Opcional: catálogos ya cargados (si no se pasan, se cargan de /api/admin/catalogo y /api/admin/certificaciones/modelos) */
  catalogoDiplomados?: any[];
  catalogoCursos?: any[];
  catalogoTalleres?: any[];
  modelosCertificados?: any[];
  onEmitido?: (certificado: any, message?: string) => void;
}

function normalizarHorasAcademicas(valor: unknown): string {
  const texto = String(valor ?? '').trim();
  if (!texto) return '';
  if (/horas/i.test(texto)) return texto;
  const numero = texto.match(/\d+(?:[.,]\d+)?/)?.[0];
  return numero ? `${numero} horas académicas` : texto;
}

function formatearHorasDiploma(diploma: any): string {
  const horas = normalizarHorasAcademicas(diploma?.horas || diploma?.duracion || 325);
  return `${horas} y ${Number(diploma?.creditos || 13)} créditos académicos`;
}

function normStr(v: unknown): string {
  return String(v || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function HabilitarCertificadoModal({
  abierto,
  onClose,
  estudianteFijo,
  catalogoDiplomados: propDiplomados,
  catalogoCursos: propCursos,
  catalogoTalleres: propTalleres,
  modelosCertificados: propModelos,
  onEmitido,
}: HabilitarCertificadoModalProps) {
  const [catDiplomados, setCatDiplomados] = useState<any[]>(propDiplomados || []);
  const [catCursos, setCatCursos] = useState<any[]>(propCursos || []);
  const [catTalleres, setCatTalleres] = useState<any[]>(propTalleres || []);
  const [modelos, setModelos] = useState<any[]>(propModelos || []);
  const [cargandoRecursos, setCargandoRecursos] = useState(false);

  const [nombreInput, setNombreInput] = useState('');
  const [tipoDoc, setTipoDoc] = useState('DNI');
  const [dniInput, setDniInput] = useState('');

  const [tipo, setTipo] = useState<TipoCertificadoManual>('DIPLOMA');
  const [programa, setPrograma] = useState('');
  const [modulo, setModulo] = useState('');
  const [modeloId, setModeloId] = useState('');
  const [horas, setHoras] = useState('325 horas académicas y 13 créditos académicos');
  const [nota, setNota] = useState('18');
  const [fecha, setFecha] = useState(() => new Date().toISOString().split('T')[0]);
  const [guardando, setGuardando] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Cargar catálogo y modelos oficiales si no fueron provistos
  useEffect(() => {
    if (!abierto) return;
    let cancelado = false;

    const faltaCatalogo = !propDiplomados?.length || !propCursos?.length || !propTalleres?.length;
    const faltanModelos = !propModelos?.length;

    if (!faltaCatalogo && !faltanModelos) {
      setCatDiplomados(propDiplomados || []);
      setCatCursos(propCursos || []);
      setCatTalleres(propTalleres || []);
      setModelos(propModelos || []);
      return;
    }

    setCargandoRecursos(true);
    Promise.allSettled([
      faltaCatalogo ? fetch('/api/admin/catalogo') : Promise.resolve(null),
      faltanModelos ? fetch('/api/admin/certificaciones/modelos') : Promise.resolve(null),
    ])
      .then(async ([resCat, resMod]) => {
        if (cancelado) return;
        if (resCat.status === 'fulfilled' && resCat.value && resCat.value.ok) {
          const dataCat = await resCat.value.json();
          setCatDiplomados(dataCat.diplomados || []);
          setCatCursos(dataCat.cursosEspecializacion || []);
          setCatTalleres(dataCat.talleres || []);
        }
        if (resMod.status === 'fulfilled' && resMod.value && resMod.value.ok) {
          const dataMod = await resMod.value.json();
          setModelos(dataMod.modelos || []);
        }
      })
      .finally(() => {
        if (!cancelado) setCargandoRecursos(false);
      });

    return () => {
      cancelado = true;
    };
  }, [abierto, propDiplomados, propCursos, propTalleres, propModelos]);

  // Programas matriculados del estudiante (si estudianteFijo está definido)
  const programasEstudiante = useMemo(() => {
    if (!estudianteFijo) {
      return {
        diplomados: catDiplomados,
        cursos: catCursos,
        talleres: catTalleres,
      };
    }

    const rawDips = Array.isArray(estudianteFijo.diplomados_json) ? estudianteFijo.diplomados_json : [];
    const diplomados = rawDips.map((d: any) => {
      const titulo = d.titulo || d.nombre || '';
      const catMatch = catDiplomados.find(
        (c) => normStr(c.titulo || c.nombre) === normStr(titulo) || (d.codigo && normStr(c.codigo) === normStr(d.codigo))
      );
      return {
        ...(catMatch || {}),
        ...d,
        titulo: catMatch?.titulo || titulo,
        modulos: catMatch?.modulos?.length ? catMatch.modulos : d.modulos || [],
      };
    });

    const rawCursos = Array.isArray(estudianteFijo.cursos_json) ? estudianteFijo.cursos_json : [];
    const cursos: any[] = [];
    const talleres: any[] = [];

    rawCursos.forEach((c: any) => {
      const titulo = c.titulo || c.nombre || '';
      if (esCursoTaller(c)) {
        const catMatch = catTalleres.find((t) => normStr(t.titulo || t.nombre) === normStr(titulo));
        talleres.push({ ...(catMatch || {}), ...c, titulo: catMatch?.titulo || titulo });
      } else {
        const catMatch = catCursos.find((cu) => normStr(cu.titulo || cu.nombre) === normStr(titulo));
        cursos.push({ ...(catMatch || {}), ...c, titulo: catMatch?.titulo || titulo });
      }
    });

    return { diplomados, cursos, talleres };
  }, [estudianteFijo, catDiplomados, catCursos, catTalleres]);

  const listaProgramasActual = useMemo(() => {
    if (tipo === 'CURSO') return programasEstudiante.cursos;
    if (tipo === 'TALLER') return programasEstudiante.talleres;
    return programasEstudiante.diplomados;
  }, [tipo, programasEstudiante]);

  const resolverModeloPorDefecto = (t: TipoCertificadoManual, progNombre: string) => {
    const tipoEsperado = t === 'TALLER' ? 'CURSO' : t;
    const progNorm = normStr(progNombre);
    const especifico = modelos.find(
      (m) =>
        String(m.tipo).toUpperCase() === tipoEsperado &&
        m.asignacionAlcance === 'PRODUCTO_ESPECIFICO' &&
        progNorm &&
        (normStr(m.recursoAsignadoNombre).includes(progNorm) || progNorm.includes(normStr(m.recursoAsignadoNombre)))
    );
    if (especifico) return especifico.id;
    const superGlobal =
      modelos.find((m) => String(m.tipo).toUpperCase() === tipoEsperado && m.esPredeterminado) ||
      modelos.find((m) => String(m.tipo).toUpperCase() === tipoEsperado && m.asignacionAlcance === 'SUPERPLANTILLA_GLOBAL') ||
      modelos.find((m) => String(m.tipo).toUpperCase() === tipoEsperado) ||
      modelos[0];
    return superGlobal?.id || '';
  };

  const aplicarValoresPrograma = (t: TipoCertificadoManual, progItem: any, modNombreOpt?: string) => {
    if (!progItem) {
      setPrograma('');
      setModulo('');
      setHoras('');
      return;
    }
    const progTitulo = progItem.titulo || progItem.nombre || '';
    setPrograma(progTitulo);
    if (t === 'MODULAR') {
      const modNom = modNombreOpt || progItem?.modulos?.[0]?.nombre || progItem?.modulos?.[0]?.titulo || 'Módulo 01';
      setModulo(modNom);
      const idxMod = (progItem?.modulos || []).findIndex(
        (m: any, i: number) => (m.nombre || m.titulo || `MÓDULO ${String(i + 1).padStart(2, '0')}`) === modNom
      );
      const modObj = idxMod >= 0 ? progItem.modulos[idxMod] : progItem?.modulos?.[0];
      setHoras(normalizarHorasAcademicas(modObj?.horas || formatearHorasModulo(idxMod >= 0 ? idxMod : 0, progItem?.modulos?.length || 3, progItem?.horas || 325)));
    } else if (t === 'CURSO' || t === 'TALLER') {
      const h = normalizarHorasAcademicas(progItem?.horas || progItem?.duracion || (t === 'TALLER' ? 20 : 40));
      const c = progItem?.creditos ? ` y ${progItem.creditos} créditos académicos` : '';
      setHoras(`${h}${c}`);
      setModulo('');
    } else {
      setHoras(formatearHorasDiploma(progItem));
      setModulo('');
    }
  };

  // Inicializar al abrir
  useEffect(() => {
    if (!abierto) return;
    setErrorMsg(null);
    setFecha(new Date().toISOString().split('T')[0]);
    setNota('18');

    if (estudianteFijo) {
      const nom =
        estudianteFijo.nombre ||
        `${estudianteFijo.nombres || ''} ${estudianteFijo.apellidos || ''}`.trim();
      setNombreInput(nom);
      setTipoDoc(estudianteFijo.tipo_documento || 'DNI');
      setDniInput(estudianteFijo.numero_documento || '');
    }

    const tipoInit: TipoCertificadoManual =
      programasEstudiante.diplomados.length > 0
        ? 'DIPLOMA'
        : programasEstudiante.cursos.length > 0
          ? 'CURSO'
          : programasEstudiante.talleres.length > 0
            ? 'TALLER'
            : 'DIPLOMA';
    setTipo(tipoInit);

    const listaInit =
      tipoInit === 'CURSO'
        ? programasEstudiante.cursos
        : tipoInit === 'TALLER'
          ? programasEstudiante.talleres
          : programasEstudiante.diplomados;
    const primero = listaInit[0] || null;
    aplicarValoresPrograma(tipoInit, primero);
    setModeloId(resolverModeloPorDefecto(tipoInit, primero?.titulo || primero?.nombre || ''));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto, estudianteFijo?.numero_documento, modelos.length, catDiplomados.length, catCursos.length, catTalleres.length]);

  const handleCambioTipo = (nuevoTipo: TipoCertificadoManual) => {
    setTipo(nuevoTipo);
    const lista =
      nuevoTipo === 'CURSO'
        ? programasEstudiante.cursos
        : nuevoTipo === 'TALLER'
          ? programasEstudiante.talleres
          : programasEstudiante.diplomados;
    const primero = lista[0] || null;
    aplicarValoresPrograma(nuevoTipo, primero);
    setModeloId(resolverModeloPorDefecto(nuevoTipo, primero?.titulo || primero?.nombre || ''));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nombreInput.trim() || !dniInput.trim() || !programa.trim()) {
      setErrorMsg('Completa el nombre, documento y programa académico.');
      return;
    }

    setGuardando(true);
    setErrorMsg(null);
    const modeloElegido = modelos.find((m) => m.id === modeloId) || modelos[0] || { id: 'mod-avanza-dip' };

    try {
      const res = await fetch('/api/admin/certificaciones', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accion: 'EMITIR_MANUAL',
          estudiante: nombreInput.trim(),
          dni: dniInput.trim(),
          numero_documento: dniInput.trim(),
          tipo_documento: tipoDoc,
          programa: programa.trim(),
          modulo: tipo === 'MODULAR' ? modulo.trim() : null,
          tipo,
          horas: horas.trim(),
          nota: Number(nota) || 18,
          fecha,
          modelo_id: modeloElegido.id,
          habilitado: true,
          plantilla_snapshot: {
            ...modeloElegido,
            horas: horas.trim(),
          },
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || 'Error al emitir el certificado.');
        return;
      }
      onEmitido?.(data.certificado, data.message);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error de conexión al emitir certificado.');
    } finally {
      setGuardando(false);
    }
  };

  if (!abierto) return null;

  const programaActualObj = listaProgramasActual.find((p: any) => (p.titulo || p.nombre) === programa);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm animate-in fade-in"
      onClick={() => !guardando && onClose()}
    >
      <div
        className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header del Modal (idéntico al de /admin/certificaciones) */}
        <div className="p-6 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-gradient-to-r from-indigo-500/10 via-purple-500/5 to-transparent">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-md shadow-indigo-600/30">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-black text-slate-900 dark:text-white">
                Habilitar certificado al estudiante
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Emite y habilita de forma inmediata el certificado oficial con código de validación QR sin requerir examen previo
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={guardando}
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 text-xs">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-semibold">
              {errorMsg}
            </div>
          )}

          {/* Sección 1: Datos del estudiante */}
          <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-3">
            <label className="text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5 text-indigo-600" />
              1. Datos del estudiante
            </label>

            <div className="space-y-3">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">
                  Nombre completo del estudiante *
                </label>
                <input
                  type="text"
                  required
                  readOnly={Boolean(estudianteFijo)}
                  value={nombreInput}
                  onChange={(e) => setNombreInput(e.target.value)}
                  className={`w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl font-bold uppercase text-xs ${
                    estudianteFijo
                      ? 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-not-allowed'
                      : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-600'
                  }`}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-5">
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">
                    Tipo de documento *
                  </label>
                  <select
                    disabled={Boolean(estudianteFijo)}
                    value={tipoDoc}
                    onChange={(e) => setTipoDoc(e.target.value)}
                    className={`w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl font-bold text-xs ${
                      estudianteFijo
                        ? 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-not-allowed'
                        : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-600 cursor-pointer'
                    }`}
                  >
                    <option value="DNI">DNI</option>
                    <option value="CE">Carné de extranjería</option>
                    <option value="PASAPORTE">Pasaporte</option>
                    <option value="OTRO">Otro</option>
                  </select>
                </div>

                <div className="sm:col-span-7">
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">
                    Número de documento ({tipoDoc}) *
                  </label>
                  <input
                    type="text"
                    required
                    readOnly={Boolean(estudianteFijo)}
                    value={dniInput}
                    onChange={(e) => setDniInput(e.target.value)}
                    className={`w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl tabular-nums font-bold font-mono text-xs ${
                      estudianteFijo
                        ? 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-not-allowed'
                        : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-600'
                    }`}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Sección 2: Tipo de Certificado y Programa */}
          <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-3">
            <label className="text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <GraduationCap className="w-3.5 h-3.5 text-indigo-600" />
              2. Certificación y programa académico
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">
                  Tipo de certificado
                </label>
                <select
                  value={tipo}
                  onChange={(e) => handleCambioTipo(e.target.value as TipoCertificadoManual)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl font-bold text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-600 cursor-pointer"
                >
                  <option value="DIPLOMA">Diploma general</option>
                  <option value="MODULAR">Certificado modular</option>
                  <option value="CURSO">Curso</option>
                  <option value="TALLER">Taller</option>
                  <option value="CIP">Certificado CIP</option>
                  <option value="MIAMI">Certificado Miami</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">
                  Programa académico * {estudianteFijo ? '(matriculados)' : ''}
                </label>
                {listaProgramasActual.length > 0 ? (
                  <select
                    value={programa}
                    onChange={(e) => {
                      const sel = listaProgramasActual.find((p: any) => (p.titulo || p.nombre) === e.target.value);
                      aplicarValoresPrograma(tipo, sel);
                      setModeloId(resolverModeloPorDefecto(tipo, e.target.value));
                    }}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl font-medium text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-600 cursor-pointer truncate"
                  >
                    {listaProgramasActual.map((p: any, i: number) => (
                      <option key={p.id || i} value={p.titulo || p.nombre}>
                        {p.titulo || p.nombre}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="px-3 py-2 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                    {tipo === 'CURSO'
                      ? 'El estudiante no tiene cursos matriculados.'
                      : tipo === 'TALLER'
                        ? 'El estudiante no tiene talleres matriculados.'
                        : 'El estudiante no tiene diplomados matriculados.'}
                  </div>
                )}
              </div>
            </div>

            {tipo === 'MODULAR' && listaProgramasActual.length > 0 && (
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">
                  Módulo específico *
                </label>
                {programaActualObj?.modulos?.length > 0 ? (
                  <select
                    value={modulo}
                    onChange={(e) => aplicarValoresPrograma('MODULAR', programaActualObj, e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl font-bold text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-600 cursor-pointer"
                  >
                    {programaActualObj.modulos.map((m: any, idx: number) => {
                      const mNom = m.nombre || m.titulo || `Módulo ${String(idx + 1).padStart(2, '0')}`;
                      return (
                        <option key={idx} value={mNom}>
                          {mNom}
                        </option>
                      );
                    })}
                  </select>
                ) : (
                  <input
                    type="text"
                    required
                    placeholder="Ej. Módulo 01: Marco Legal y Fundamentos"
                    value={modulo}
                    onChange={(e) => setModulo(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl font-medium text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                )}
              </div>
            )}
          </div>

          {/* Sección 3: Plantilla, Horas, Nota y Fecha */}
          <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-3">
            <label className="text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <LayoutTemplate className="w-3.5 h-3.5 text-indigo-600" />
              3. Modelo de diseño y parámetros oficiales
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">
                  Modelo / plantilla A4 {cargandoRecursos ? '(cargando...)' : ''}
                </label>
                <select
                  value={modeloId}
                  onChange={(e) => setModeloId(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl font-medium text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-600 cursor-pointer truncate"
                >
                  {modelos.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nombre} {m.esPredeterminado ? '(oficial activa)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">
                  Horas lectivas / académicas
                </label>
                <input
                  type="text"
                  value={horas}
                  readOnly
                  className="w-full px-3 py-2 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-medium text-slate-600 dark:text-slate-300 cursor-not-allowed"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">
                  Calificación (nota aprobatoria)
                </label>
                <input
                  type="number"
                  min={12}
                  max={20}
                  required
                  value={nota}
                  onChange={(e) => setNota(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl font-bold text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">
                  Fecha de emisión
                </label>
                <input
                  type="date"
                  min="2020-01-01"
                  max="9999-12-31"
                  required
                  value={fecha}
                  onChange={(e) => setFecha(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl font-medium text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>
            </div>

            <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl p-3 flex items-center gap-2.5 text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="text-[11px] font-semibold">
                El certificado se emitirá con <strong>código QR oficial único</strong>, quedará <strong>habilitado para descarga inmediata</strong> y disponible en el validador público.
              </span>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              disabled={guardando}
              onClick={onClose}
              className="px-4 py-2.5 text-slate-600 dark:text-slate-400 font-bold hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={guardando || cargandoRecursos || listaProgramasActual.length === 0}
              className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-black rounded-xl shadow-lg shadow-indigo-600/20 flex items-center gap-2 transition cursor-pointer disabled:opacity-50"
            >
              {guardando ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              <span>Emitir y habilitar</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

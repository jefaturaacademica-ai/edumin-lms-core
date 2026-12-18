'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  FolderArchive,
  Loader2,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { generarCertificadoPdfBlob } from '@/lib/utils/certificatePdf';
import { normalizarTipoDocumento } from '@/lib/utils/documento';
import type { DisenoCoordenadas } from '@/components/certificates/AvanzaCertificateRenderer';

export interface ModeloCertificadoLite {
  id: string;
  nombre: string;
  tipo: string;
  orientacion?: string;
  horas?: string | null;
  creditos?: string | null;
  incluyeQr?: boolean;
  esPredeterminado?: boolean;
  imagenFondoUrl?: string | null;
  asignacionAlcance?: string;
  recursoAsignadoNombre?: string | null;
  recursoAsignadoId?: string | null;
  recursoAsignadoCodigo?: string | null;
  disenoCoordenadas?: Partial<DisenoCoordenadas>;
}

export interface CatalogoItemLite {
  id?: string;
  codigo?: string;
  titulo?: string;
  nombre?: string;
  horas?: string | number | null;
  creditos?: string | number | null;
}

interface FilaExterna {
  nombre: string;
  tipo_documento?: string;
  numero_documento?: string;
  nota?: string;
  error?: string;
}

interface CertificadoLote {
  id: string;
  codigo: string;
  estudiante: string;
  tipo_documento?: string | null;
  numero_documento?: string | null;
  tipo: string;
  programa: string;
  modulo?: string | null;
  horas?: string | null;
  creditos?: string | number | null;
  fecha?: string | null;
  plantilla_snapshot?: any;
}

interface LoteExterno {
  lote_id: string;
  lote_nombre: string;
  modelo_id: string | null;
  modelo_nombre: string;
  tipo: string;
  programa: string;
  horas?: string | null;
  creditos?: string | number | null;
  fecha_emision?: string | null;
  created_at?: string | null;
  certificados: CertificadoLote[];
}

interface EmisionExternaLotesProps {
  modelos: ModeloCertificadoLite[];
  catalogoDiplomados: CatalogoItemLite[];
  catalogoCursos: CatalogoItemLite[];
  catalogoTalleres: CatalogoItemLite[];
  onNotificar?: (mensaje: string) => void;
}

function limpiarNombreArchivo(valor: string): string {
  return String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
}

function normalizarCabecera(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export default function EmisionExternaLotes({
  modelos,
  catalogoDiplomados,
  catalogoCursos,
  catalogoTalleres,
  onNotificar,
}: EmisionExternaLotesProps) {
  const [modeloId, setModeloId] = useState<string>('');
  const [loteNombre, setLoteNombre] = useState<string>('');
  const [programaSeleccionado, setProgramaSeleccionado] = useState<string>('');
  const [horasLote, setHorasLote] = useState<string>('');
  const [creditosLote, setCreditosLote] = useState<string>('');
  const [fechaEmision, setFechaEmision] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [modoCarga, setModoCarga] = useState<'excel' | 'pegar'>('excel');
  const [columnaNombres, setColumnaNombres] = useState<string>('');
  const [columnaTipoDoc, setColumnaTipoDoc] = useState<string>('');
  const [columnaNumDoc, setColumnaNumDoc] = useState<string>('');
  const [columnaNotas, setColumnaNotas] = useState<string>('');
  const [filas, setFilas] = useState<FilaExterna[]>([]);
  const [errorLocal, setErrorLocal] = useState<string | null>(null);
  const [emitiendo, setEmitiendo] = useState(false);

  const [lotes, setLotes] = useState<LoteExterno[]>([]);
  const [cargandoLotes, setCargandoLotes] = useState(false);
  const [loteExpandido, setLoteExpandido] = useState<string | null>(null);
  const [descargandoLoteId, setDescargandoLoteId] = useState<string | null>(null);
  const [progresoDescarga, setProgresoDescarga] = useState<string>('');
  const [eliminandoLoteId, setEliminandoLoteId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const modeloActivo = useMemo(
    () => modelos.find((m) => String(m.id) === String(modeloId)) || null,
    [modelos, modeloId]
  );

  const esProductoEspecifico = modeloActivo?.asignacionAlcance === 'PRODUCTO_ESPECIFICO' && Boolean(modeloActivo?.recursoAsignadoNombre);
  const pideDocumento = Boolean(modeloActivo?.disenoCoordenadas?.documento?.visible);
  const pideHoras = modeloActivo?.disenoCoordenadas?.horas?.visible !== false;
  const pideCreditos = Boolean(modeloActivo?.disenoCoordenadas?.creditos?.visible);
  const mostrarTipoDoc = Boolean(modeloActivo?.disenoCoordenadas?.documento?.mostrarTipoDocumento);

  const catalogoPorTipo = useMemo(() => {
    const tipo = String(modeloActivo?.tipo || '').toUpperCase();
    if (tipo === 'DIPLOMA' || tipo === 'MODULAR' || tipo === 'CIP' || tipo === 'MIAMI') return catalogoDiplomados;
    if (tipo === 'TALLER') return catalogoTalleres;
    return catalogoCursos;
  }, [modeloActivo, catalogoDiplomados, catalogoCursos, catalogoTalleres]);

  useEffect(() => {
    if (!modeloId && modelos.length > 0) {
      setModeloId(String(modelos[0].id));
    }
  }, [modelos, modeloId]);

  useEffect(() => {
    if (!modeloActivo) return;
    if (esProductoEspecifico && modeloActivo.recursoAsignadoNombre) {
      const nombreProg = modeloActivo.recursoAsignadoNombre;
      setProgramaSeleccionado(nombreProg);
      const match = [...catalogoDiplomados, ...catalogoCursos, ...catalogoTalleres].find(
        (item) => String(item.titulo || item.nombre || '').trim().toUpperCase() === nombreProg.trim().toUpperCase()
      );
      setHorasLote(String(modeloActivo.horas || (match?.horas ? String(match.horas) : '')).trim());
      setCreditosLote(
        modeloActivo.creditos !== undefined && modeloActivo.creditos !== null
          ? String(modeloActivo.creditos)
          : (match?.creditos !== undefined && match?.creditos !== null ? String(match.creditos) : '')
      );
    } else {
      setProgramaSeleccionado('');
      setHorasLote(String(modeloActivo.horas || '').trim());
      setCreditosLote(
        modeloActivo.creditos !== undefined && modeloActivo.creditos !== null
          ? String(modeloActivo.creditos)
          : ''
      );
    }
  }, [modeloActivo, esProductoEspecifico, catalogoDiplomados, catalogoCursos, catalogoTalleres]);

  const cargarLotes = useCallback(async () => {
    setCargandoLotes(true);
    try {
      const res = await fetch('/api/admin/certificaciones/lotes-externos', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && Array.isArray(data.lotes)) {
        setLotes(data.lotes);
      }
    } catch (err) {
      console.error('Error cargando lotes externos:', err);
    } finally {
      setCargandoLotes(false);
    }
  }, []);

  useEffect(() => {
    cargarLotes();
  }, [cargarLotes]);

  const validarFilas = useCallback(
    (lista: FilaExterna[]): FilaExterna[] => {
      const docsVistos = new Set<string>();
      return lista.map((f) => {
        const nombre = String(f.nombre || '').trim();
        const numDoc = String(f.numero_documento || '').trim();
        const notaStr = String(f.nota ?? '').trim();
        const notaNum = notaStr === '' ? NaN : Number(notaStr.replace(',', '.'));
        if (!nombre) {
          return { ...f, nombre, numero_documento: numDoc, nota: notaStr, error: 'Nombre obligatorio' };
        }
        if (pideDocumento && !numDoc) {
          return { ...f, nombre, numero_documento: numDoc, nota: notaStr, error: 'Falta número de documento' };
        }
        if (Number.isNaN(notaNum) || notaNum < 0 || notaNum > 20) {
          return { ...f, nombre, numero_documento: numDoc, nota: notaStr, error: 'Nota inválida (0 a 20)' };
        }
        if (numDoc) {
          const clave = numDoc.toUpperCase();
          if (docsVistos.has(clave)) {
            return { ...f, nombre, numero_documento: numDoc, nota: notaStr, error: 'Documento duplicado en la lista' };
          }
          docsVistos.add(clave);
        }
        return { ...f, nombre, numero_documento: numDoc, nota: notaStr, error: undefined };
      });
    },
    [pideDocumento]
  );

  useEffect(() => {
    setFilas((prev) => (prev.length > 0 ? validarFilas(prev) : prev));
  }, [pideDocumento, validarFilas]);

  const handleDescargarPlantillaExcel = () => {
    if (!modeloActivo) return;
    const headers: string[] = ['Nombre completo'];
    if (pideDocumento) {
      if (mostrarTipoDoc) headers.push('Tipo de documento');
      headers.push('Número de documento');
    }
    headers.push('Nota');

    const ejemplo: string[] = ['Mendoza Ramos, Juan Carlos'];
    if (pideDocumento) {
      if (mostrarTipoDoc) ejemplo.push('DNI');
      ejemplo.push('12345678');
    }
    ejemplo.push('18');

    const ws = XLSX.utils.aoa_to_sheet([headers, ejemplo]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Estudiantes');
    const nombre = limpiarNombreArchivo(modeloActivo.nombre || 'plantilla');
    XLSX.writeFile(wb, `Plantilla_lote_${nombre}.xlsx`);
  };

  const parsearMatriz = useCallback(
    (rows: string[][]) => {
      const noVacias = rows.filter((r) => r.some((cell) => String(cell ?? '').trim() !== ''));
      if (noVacias.length === 0) {
        setFilas([]);
        return;
      }

      const primera = noVacias[0].map((c) => normalizarCabecera(String(c ?? '')));
      const tieneCabecera = primera.some((c) =>
        ['nombre', 'nombre completo', 'estudiante', 'alumno', 'apellidos y nombres', 'documento', 'numero de documento', 'nro documento', 'dni', 'tipo de documento', 'tipo documento', 'nota', 'nota final', 'calificacion'].includes(c)
      );

      const dataRows = tieneCabecera ? noVacias.slice(1) : noVacias;

      let idxNombre = 0;
      let idxTipoDoc = -1;
      let idxNumDoc = -1;
      let idxNota = -1;

      if (tieneCabecera) {
        idxNombre = primera.findIndex((c) => c.includes('nombre') || c.includes('estudiante') || c.includes('alumno'));
        if (idxNombre === -1) idxNombre = 0;
        idxTipoDoc = primera.findIndex((c) => c.includes('tipo'));
        idxNumDoc = primera.findIndex((c) => c.includes('numero') || c.includes('nro') || c === 'dni' || (c.includes('documento') && !c.includes('tipo')));
        idxNota = primera.findIndex((c) => c.includes('nota') || c.includes('calificacion'));
      } else if (pideDocumento) {
        if (mostrarTipoDoc && noVacias[0].length >= 4) {
          idxTipoDoc = 1;
          idxNumDoc = 2;
          idxNota = 3;
        } else if (noVacias[0].length >= 3) {
          idxNumDoc = 1;
          idxNota = 2;
        } else if (noVacias[0].length >= 2) {
          idxNumDoc = 1;
        }
      } else if (noVacias[0].length >= 2) {
        idxNota = 1;
      }

      const parsed: FilaExterna[] = dataRows.map((cols) => {
        const nombre = String(cols[idxNombre] ?? '').trim();
        const numDoc = idxNumDoc >= 0 ? String(cols[idxNumDoc] ?? '').trim() : '';
        const rawTipo = idxTipoDoc >= 0 ? String(cols[idxTipoDoc] ?? '').trim() : '';
        const nota = idxNota >= 0 ? String(cols[idxNota] ?? '').trim() : '';
        const tipoDoc = numDoc
          ? normalizarTipoDocumento(rawTipo || (numDoc.length === 8 && /^\d+$/.test(numDoc) ? 'DNI' : 'OTRO'))
          : (rawTipo ? normalizarTipoDocumento(rawTipo) : undefined);

        return {
          nombre,
          tipo_documento: tipoDoc,
          numero_documento: numDoc,
          nota,
        };
      });

      setFilas(validarFilas(parsed));
      setErrorLocal(null);
    },
    [pideDocumento, mostrarTipoDoc, validarFilas]
  );

  const handleArchivoExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array' });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1, defval: '' });
      parsearMatriz(rows);
    } catch (err: any) {
      setErrorLocal(`No se pudo leer el archivo: ${err?.message || 'formato inválido'}`);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleParsearPegado = () => {
    const nombresArr = columnaNombres.split(/\r?\n/).map((l) => l.trim());
    const tiposArr = columnaTipoDoc.split(/\r?\n/).map((l) => l.trim());
    const numsArr = columnaNumDoc.split(/\r?\n/).map((l) => l.trim());
    const notasArr = columnaNotas.split(/\r?\n/).map((l) => l.trim());

    // Limpiar líneas vacías solo al final de cada columna
    const recortarFinal = (arr: string[]) => {
      const copy = [...arr];
      while (copy.length > 0 && copy[copy.length - 1] === '') copy.pop();
      return copy;
    };

    const nClean = recortarFinal(nombresArr);
    const tClean = pideDocumento && mostrarTipoDoc ? recortarFinal(tiposArr) : [];
    const dClean = pideDocumento ? recortarFinal(numsArr) : [];
    const gClean = recortarFinal(notasArr);

    const maxLen = Math.max(nClean.length, tClean.length, dClean.length, gClean.length);
    if (maxLen === 0) {
      setFilas([]);
      return;
    }

    const parsed: FilaExterna[] = [];
    for (let i = 0; i < maxLen; i++) {
      const nombre = nClean[i] || '';
      const numDoc = pideDocumento ? (dClean[i] || '') : '';
      const rawTipo = pideDocumento && mostrarTipoDoc ? (tClean[i] || '') : '';
      const nota = gClean[i] || '';
      if (!nombre && !numDoc && !rawTipo && !nota) continue;

      const tipoDoc = numDoc
        ? normalizarTipoDocumento(rawTipo || (numDoc.length === 8 && /^\d+$/.test(numDoc) ? 'DNI' : 'OTRO'))
        : (rawTipo ? normalizarTipoDocumento(rawTipo) : undefined);

      parsed.push({
        nombre,
        tipo_documento: tipoDoc,
        numero_documento: numDoc,
        nota,
      });
    }

    setFilas(validarFilas(parsed));
    setErrorLocal(null);
  };

  const filasValidas = filas.filter((f) => !f.error);
  const filasConError = filas.filter((f) => Boolean(f.error));

  const handleEmitirLote = async () => {
    if (!modeloActivo) {
      setErrorLocal('Selecciona una plantilla de certificado.');
      return;
    }
    if (!programaSeleccionado.trim()) {
      setErrorLocal('Selecciona o indica el programa del certificado.');
      return;
    }
    if (filasValidas.length === 0) {
      setErrorLocal('No hay registros válidos para emitir.');
      return;
    }

    setEmitiendo(true);
    setErrorLocal(null);
    try {
      const res = await fetch('/api/admin/certificaciones/lotes-externos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          modelo_id: modeloActivo.id,
          lote_nombre: loteNombre.trim() || `${programaSeleccionado.trim()} (${fechaEmision})`,
          programa_titulo: programaSeleccionado.trim(),
          horas_lectivas: horasLote.trim() || null,
          creditos: creditosLote.trim() || null,
          fecha_emision: fechaEmision,
          estudiantes: filasValidas.map((f) => ({
            nombre: f.nombre,
            tipo_documento: f.tipo_documento,
            numero_documento: f.numero_documento,
            nota: Number(String(f.nota || '').replace(',', '.')),
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorLocal(data.error || 'No se pudo emitir el lote.');
        return;
      }

      onNotificar?.(`Se emitieron ${data.emitidos} certificados en el lote "${data.lote_nombre}".`);
      setFilas([]);
      setColumnaNombres('');
      setColumnaTipoDoc('');
      setColumnaNumDoc('');
      setColumnaNotas('');
      setLoteNombre('');
      await cargarLotes();
    } catch (err: any) {
      setErrorLocal(err?.message || 'Error inesperado al emitir el lote.');
    } finally {
      setEmitiendo(false);
    }
  };

  const handleDescargarZipLote = async (lote: LoteExterno) => {
    if (lote.certificados.length === 0) return;
    setDescargandoLoteId(lote.lote_id);
    setProgresoDescarga(`0/${lote.certificados.length}`);
    try {
      const zip = new JSZip();
      for (let i = 0; i < lote.certificados.length; i++) {
        const cert = lote.certificados[i];
        setProgresoDescarga(`${i + 1}/${lote.certificados.length}`);
        const snap = cert.plantilla_snapshot || {};
        const modeloMatch = modelos.find((m) => String(m.id) === String(snap.modelo_id));
        const { blob } = await generarCertificadoPdfBlob({
          tipo: cert.tipo,
          orientacion: snap.orientacion || modeloMatch?.orientacion || 'horizontal',
          estudiante: cert.estudiante,
          tipoDocumento: cert.tipo_documento || undefined,
          numeroDocumento: cert.numero_documento || undefined,
          dni: cert.numero_documento || undefined,
          programa: cert.programa,
          modulo: cert.modulo || undefined,
          horas: cert.horas || snap.horas || undefined,
          creditos: cert.creditos ?? snap.creditos ?? undefined,
          fecha: cert.fecha || snap.fechaEmision || lote.fecha_emision || undefined,
          codigo: cert.codigo,
          imagenFondoUrl: snap.imagenFondoUrl || modeloMatch?.imagenFondoUrl || null,
          incluyeQr: snap.incluyeQr !== undefined ? Boolean(snap.incluyeQr) : (modeloMatch?.incluyeQr !== false),
          diseno: snap.disenoCoordenadas || modeloMatch?.disenoCoordenadas || undefined,
        });

        const baseNombre = limpiarNombreArchivo(cert.estudiante) || cert.codigo;
        const sufijoDoc = cert.numero_documento ? `_${limpiarNombreArchivo(cert.numero_documento)}` : '';
        zip.file(`${cert.codigo}_${baseNombre}${sufijoDoc}.pdf`, blob);
      }

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Lote_${limpiarNombreArchivo(lote.lote_nombre || lote.lote_id)}.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      onNotificar?.(`ZIP descargado con ${lote.certificados.length} PDFs individuales.`);
    } catch (err: any) {
      alert(`Error generando el archivo ZIP: ${err?.message || 'intenta nuevamente'}`);
    } finally {
      setDescargandoLoteId(null);
      setProgresoDescarga('');
    }
  };

  const handleEliminarLote = async (lote: LoteExterno) => {
    const confirmado = window.confirm(
      `¿Eliminar el lote "${lote.lote_nombre}" y sus ${lote.certificados.length} certificados emitidos? Esta acción no se puede deshacer y dejarán de validarse por QR.`
    );
    if (!confirmado) return;

    setEliminandoLoteId(lote.lote_id);
    try {
      const res = await fetch('/api/admin/certificaciones/lotes-externos', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lote_id: lote.lote_id }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || 'No se pudo eliminar el lote.');
        return;
      }
      onNotificar?.(`Lote "${lote.lote_nombre}" eliminado (${data.eliminados} certificados).`);
      if (loteExpandido === lote.lote_id) setLoteExpandido(null);
      await cargarLotes();
    } catch (err: any) {
      alert(`Error al eliminar el lote: ${err?.message || 'intenta nuevamente'}`);
    } finally {
      setEliminandoLoteId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Formulario de emisión masiva para estudiantes externos */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-8 shadow-sm border border-slate-200 dark:border-slate-800 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Users className="w-5 h-5 text-emerald-600" />
              Emisión masiva para estudiantes externos
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Emite certificados por lote para alumnos sin cuenta en el LMS (por ejemplo, cursos presenciales). Se guardan en `certificaciones` y quedan listos para validar por QR o código.
            </p>
          </div>
          {modeloActivo && (
            <button
              type="button"
              onClick={handleDescargarPlantillaExcel}
              className="shrink-0 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition cursor-pointer"
            >
              <Download className="w-4 h-4" />
              Descargar plantilla Excel
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2">
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              Plantilla de certificado
            </label>
            <select
              value={modeloId}
              onChange={(e) => setModeloId(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-emerald-600"
            >
              {modelos.map((m) => (
                <option key={m.id} value={m.id}>
                  [{m.tipo}] {m.nombre} {m.asignacionAlcance === 'PRODUCTO_ESPECIFICO' ? '— Específica' : '— Global'}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              Fecha de emisión
            </label>
            <input
              type="date"
              value={fechaEmision}
              onChange={(e) => setFechaEmision(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              Nombre del lote
            </label>
            <input
              type="text"
              value={loteNombre}
              onChange={(e) => setLoteNombre(e.target.value)}
              placeholder="Ej.: Curso presencial Lima - dic 2026"
              className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <div className={pideHoras || pideCreditos ? '' : 'md:col-span-2'}>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              Programa {esProductoEspecifico ? '(tomado de la plantilla)' : ''}
            </label>
            {esProductoEspecifico ? (
              <div
                aria-disabled="true"
                className="w-full px-3.5 py-2.5 bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 cursor-not-allowed select-none truncate"
                title="Este programa viene asignado desde la plantilla seleccionada"
              >
                {programaSeleccionado}
              </div>
            ) : (
              <select
                value={programaSeleccionado}
                onChange={(e) => {
                  const val = e.target.value;
                  setProgramaSeleccionado(val);
                  const item = catalogoPorTipo.find((c) => String(c.titulo || c.nombre) === val);
                  if (item?.horas !== undefined && item?.horas !== null) setHorasLote(String(item.horas));
                  if (item?.creditos !== undefined && item?.creditos !== null) setCreditosLote(String(item.creditos));
                }}
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-emerald-600"
              >
                <option value="">Selecciona un producto del catálogo...</option>
                {catalogoPorTipo.map((c, idx) => {
                  const titulo = String(c.titulo || c.nombre || '').trim();
                  return (
                    <option key={c.id || idx} value={titulo}>
                      {c.codigo ? `${c.codigo} — ` : ''}{titulo}
                    </option>
                  );
                })}
              </select>
            )}
          </div>

          {(pideHoras || pideCreditos) && (
            <div className="grid grid-cols-2 gap-3">
              {pideHoras && (
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Horas
                  </label>
                  <input
                    type="text"
                    value={horasLote}
                    onChange={(e) => setHorasLote(e.target.value)}
                    placeholder="Ej.: 24"
                    className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              )}
              {pideCreditos && (
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Créditos
                  </label>
                  <input
                    type="text"
                    value={creditosLote}
                    onChange={(e) => setCreditosLote(e.target.value)}
                    placeholder="Ej.: 2"
                    className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Resumen de columnas requeridas según la plantilla */}
        {modeloActivo && (
          <div className="p-3.5 bg-slate-50 dark:bg-slate-800/50 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 flex flex-wrap items-center gap-2 text-[11px]">
            <span className="font-bold text-slate-600 dark:text-slate-300">Columnas detectadas para esta plantilla:</span>
            <span className="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 font-bold">
              Nombre completo
            </span>
            {pideDocumento && mostrarTipoDoc && (
              <span className="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 font-bold">
                Tipo de documento
              </span>
            )}
            {pideDocumento && (
              <span className="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 font-bold">
                Número de documento
              </span>
            )}
            <span className="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 font-bold">
              Nota (0 a 20)
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-semibold">
              Código y QR automáticos
            </span>
          </div>
        )}

        {/* Selector de modo de carga */}
        <div className="space-y-3">
          <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setModoCarga('excel')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                modoCarga === 'excel'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Subir archivo Excel o CSV
            </button>
            <button
              type="button"
              onClick={() => setModoCarga('pegar')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                modoCarga === 'pegar'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              Pegar desde Excel o Google Sheets
            </button>
          </div>

          {modoCarga === 'excel' ? (
            <div className="border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-6 text-center bg-slate-50/70 dark:bg-slate-800/30">
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleArchivoExcel}
                className="hidden"
                id="input-excel-externo"
              />
              <label
                htmlFor="input-excel-externo"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold cursor-pointer hover:opacity-90 transition"
              >
                <Upload className="w-4 h-4" />
                Seleccionar archivo (.xlsx, .csv)
              </label>
              <p className="text-[11px] text-slate-500 mt-2">
                Puedes descargar primero la plantilla Excel dinámica arriba para evitar errores de columnas.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-[11px] text-slate-500">
                Pega cada columna por separado (una fila por línea) respetando el mismo orden. Ideal cuando tus columnas no están juntas en Excel o Google Sheets.
              </p>
              <div
                className={`grid grid-cols-1 gap-3 ${
                  pideDocumento && mostrarTipoDoc
                    ? 'md:grid-cols-4'
                    : pideDocumento
                    ? 'md:grid-cols-3'
                    : 'md:grid-cols-2'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      Nombre completo
                    </label>
                    <span className="text-[10px] font-semibold text-slate-400">
                      {columnaNombres.split(/\r?\n/).filter((l) => l.trim() !== '').length} filas
                    </span>
                  </div>
                  <textarea
                    rows={6}
                    value={columnaNombres}
                    onChange={(e) => setColumnaNombres(e.target.value)}
                    placeholder={'Mendoza Ramos, Juan Carlos\nPérez Soto, Ana María'}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-emerald-600 resize-y"
                  />
                </div>

                {pideDocumento && mostrarTipoDoc && (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        Tipo de documento
                      </label>
                      <span className="text-[10px] font-semibold text-slate-400">
                        {columnaTipoDoc.split(/\r?\n/).filter((l) => l.trim() !== '').length} filas
                      </span>
                    </div>
                    <textarea
                      rows={6}
                      value={columnaTipoDoc}
                      onChange={(e) => setColumnaTipoDoc(e.target.value)}
                      placeholder={'DNI\nCE'}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-emerald-600 resize-y"
                    />
                  </div>
                )}

                {pideDocumento && (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        Número de documento
                      </label>
                      <span className="text-[10px] font-semibold text-slate-400">
                        {columnaNumDoc.split(/\r?\n/).filter((l) => l.trim() !== '').length} filas
                      </span>
                    </div>
                    <textarea
                      rows={6}
                      value={columnaNumDoc}
                      onChange={(e) => setColumnaNumDoc(e.target.value)}
                      placeholder={'12345678\n001234567'}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-emerald-600 resize-y"
                    />
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      Nota (0 a 20)
                    </label>
                    <span className="text-[10px] font-semibold text-slate-400">
                      {columnaNotas.split(/\r?\n/).filter((l) => l.trim() !== '').length} filas
                    </span>
                  </div>
                  <textarea
                    rows={6}
                    value={columnaNotas}
                    onChange={(e) => setColumnaNotas(e.target.value)}
                    placeholder={'18\n16'}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-emerald-600 resize-y"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                {(columnaNombres || columnaTipoDoc || columnaNumDoc || columnaNotas) && (
                  <button
                    type="button"
                    onClick={() => {
                      setColumnaNombres('');
                      setColumnaTipoDoc('');
                      setColumnaNumDoc('');
                      setColumnaNotas('');
                      setFilas([]);
                    }}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 transition cursor-pointer"
                  >
                    Limpiar columnas
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleParsearPegado}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90 transition cursor-pointer"
                >
                  Cargar vista previa
                </button>
              </div>
            </div>
          )}
        </div>

        {errorLocal && (
          <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs font-semibold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorLocal}</span>
          </div>
        )}

        {/* Vista previa de registros cargados */}
        {filas.length > 0 && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-bold text-slate-800 dark:text-slate-200">
                  Vista previa de registros ({filas.length})
                </span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-bold text-[11px]">
                  {filasValidas.length} válidos
                </span>
                {filasConError.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300 font-bold text-[11px]">
                    {filasConError.length} con observación
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setFilas([])}
                className="text-[11px] font-bold text-slate-500 hover:text-red-600 transition cursor-pointer"
              >
                Limpiar lista
              </button>
            </div>

            <div className="max-h-64 overflow-auto rounded-2xl border border-slate-200 dark:border-slate-700">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 sticky top-0">
                  <tr>
                    <th className="px-3 py-2 font-bold">#</th>
                    <th className="px-3 py-2 font-bold">Nombre completo</th>
                    {pideDocumento && mostrarTipoDoc && <th className="px-3 py-2 font-bold">Tipo doc.</th>}
                    {pideDocumento && <th className="px-3 py-2 font-bold">Número de documento</th>}
                    <th className="px-3 py-2 font-bold">Nota</th>
                    <th className="px-3 py-2 font-bold">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filas.map((f, idx) => (
                    <tr key={idx} className={f.error ? 'bg-red-50/50 dark:bg-red-950/20' : ''}>
                      <td className="px-3 py-2 text-slate-400">{idx + 1}</td>
                      <td className="px-3 py-2 font-semibold text-slate-800 dark:text-slate-200">{f.nombre || '—'}</td>
                      {pideDocumento && mostrarTipoDoc && <td className="px-3 py-2 text-slate-600 dark:text-slate-300">{f.tipo_documento || 'DNI'}</td>}
                      {pideDocumento && <td className="px-3 py-2 font-mono text-slate-700 dark:text-slate-300">{f.numero_documento || '—'}</td>}
                      <td className="px-3 py-2 font-mono font-bold text-slate-700 dark:text-slate-300">{f.nota || '—'}</td>
                      <td className="px-3 py-2">
                        {f.error ? (
                          <span className="text-red-600 dark:text-red-400 font-bold">{f.error}</span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-bold">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Listo
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
              <span className="text-[11px] text-slate-500">
                Se emitirán únicamente los registros válidos ({filasValidas.length}) con código único y QR verificable.
              </span>
              <button
                type="button"
                disabled={emitiendo || filasValidas.length === 0}
                onClick={handleEmitirLote}
                className="px-6 py-3 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-md transition inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {emitiendo ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                {emitiendo ? 'Emitiendo lote...' : `Emitir lote (${filasValidas.length})`}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Historial de lotes externos emitidos */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-8 shadow-sm border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
              <FolderArchive className="w-5 h-5 text-indigo-600" />
              Lotes externos emitidos
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Descarga los PDFs individuales en ZIP o elimina un lote completo si necesitas volver a emitirlo.
            </p>
          </div>
          <button
            type="button"
            onClick={cargarLotes}
            className="text-xs font-bold text-indigo-600 hover:text-indigo-700 cursor-pointer"
          >
            Actualizar
          </button>
        </div>

        {cargandoLotes ? (
          <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin" />
            Cargando lotes...
          </div>
        ) : lotes.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700">
            Aún no hay lotes externos emitidos.
          </div>
        ) : (
          <div className="space-y-3">
            {lotes.map((lote) => {
              const expandido = loteExpandido === lote.lote_id;
              const descargando = descargandoLoteId === lote.lote_id;
              const eliminando = eliminandoLoteId === lote.lote_id;
              return (
                <div
                  key={lote.lote_id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50/60 dark:bg-slate-800/30"
                >
                  <div className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-black text-slate-900 dark:text-white truncate">
                          {lote.lote_nombre}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300">
                          {lote.certificados.length} certificados
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300">
                          {lote.tipo}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1 truncate">
                        {lote.programa} · Plantilla: {lote.modelo_nombre} · Fecha: {lote.fecha_emision || '—'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setLoteExpandido(expandido ? null : lote.lote_id)}
                        className="px-3 py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition inline-flex items-center gap-1 cursor-pointer"
                      >
                        {expandido ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        {expandido ? 'Ocultar lista' : 'Ver lista'}
                      </button>

                      <button
                        type="button"
                        disabled={descargando}
                        onClick={() => handleDescargarZipLote(lote)}
                        className="px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white transition inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        {descargando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FolderArchive className="w-3.5 h-3.5" />}
                        {descargando ? `Generando ZIP (${progresoDescarga})` : 'Descargar ZIP'}
                      </button>

                      <button
                        type="button"
                        disabled={eliminando}
                        onClick={() => handleEliminarLote(lote)}
                        className="px-3 py-2 rounded-xl text-xs font-bold bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-800 hover:bg-red-100 dark:hover:bg-red-900/50 transition inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        {eliminando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                        Eliminar lote
                      </button>
                    </div>
                  </div>

                  {expandido && (
                    <div className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 max-h-60 overflow-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500 sticky top-0">
                          <tr>
                            <th className="px-4 py-2 font-bold">Código</th>
                            <th className="px-4 py-2 font-bold">Estudiante</th>
                            <th className="px-4 py-2 font-bold">Documento</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {lote.certificados.map((c) => (
                            <tr key={c.id}>
                              <td className="px-4 py-2 font-mono font-bold text-indigo-600 dark:text-indigo-400">{c.codigo}</td>
                              <td className="px-4 py-2 font-semibold text-slate-800 dark:text-slate-200">{c.estudiante}</td>
                              <td className="px-4 py-2 text-slate-600 dark:text-slate-400">
                                {c.numero_documento ? `${c.tipo_documento || 'DNI'} - ${c.numero_documento}` : '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

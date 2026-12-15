'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
  Sparkles,
  BookOpen,
  CheckCircle2,
  Save,
  Upload,
  Eye,
  Image as ImageIcon,
  History,
  Trash2,
} from 'lucide-react';
import AdminSidebar from '@/components/admin/admin-sidebar';
import { LoginPersonalizacionTab } from '@/components/admin/configuracion/LoginPersonalizacionTab';
import { type BienvenidaConfig } from '@/lib/services/bienvenidaService';

const DEFAULT_MENSAJE_BIENVENIDA = '¡Hola, {nombre}, bienvenid@ a tu ruta de aprendizaje!';
const DEFAULT_FONDO_BIENVENIDA =
  'https://img.magnific.com/foto-gratis/retrato-ingenieros-horas-trabajo-sitio-trabajo_23-2151589536.jpg?semt=ais_hybrid&w=740&q=80';

export type PersonalizacionTab = 'login' | 'portada';

export default function PersonalizacionClient({
  initialTab = 'login',
  initialBienvenida,
}: {
  initialTab?: PersonalizacionTab;
  initialBienvenida?: BienvenidaConfig;
}) {
  const router = useRouter();
  const [activeTab, setActiveTabState] = useState<PersonalizacionTab>(initialTab);
  const [mensajeExito, setMensajeExito] = useState<string | null>(null);

  const [bienvenidaPlantilla, setBienvenidaPlantilla] = useState(
    initialBienvenida?.mensajePlantilla || DEFAULT_MENSAJE_BIENVENIDA
  );
  const [bienvenidaFondo, setBienvenidaFondo] = useState(
    initialBienvenida?.imagenFondo || DEFAULT_FONDO_BIENVENIDA
  );
  const [editandoTextoNuevo, setEditandoTextoNuevo] = useState(false);
  const [editandoUrlNueva, setEditandoUrlNueva] = useState(false);
  const [guardandoBienvenida, setGuardandoBienvenida] = useState(false);
  const [archivoPortadaPendiente, setArchivoPortadaPendiente] = useState<File | null>(null);
  const [previewLocalUrl, setPreviewLocalUrl] = useState<string | null>(null);
  const [historialSaludos, setHistorialSaludos] = useState<
    Array<{ id: string; mensajePlantilla: string; imagenFondo: string; fecha: string }>
  >(initialBienvenida?.historialSaludos || []);
  const [historialImagenes, setHistorialImagenes] = useState<
    Array<{ id: string; url: string; nombre: string; fecha: string }>
  >(initialBienvenida?.historialImagenes || []);

  const setActiveTab = (tab: PersonalizacionTab) => {
    setActiveTabState(tab);
    router.replace(`/admin/personalizacion?tab=${tab}`, { scroll: false });
  };

  useEffect(() => {
    cargarConfigBienvenida();
  }, []);

  const cargarConfigBienvenida = async () => {
    try {
      const res = await fetch('/api/admin/configuracion-bienvenida', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data.config) {
          if (data.config.mensajePlantilla) setBienvenidaPlantilla(data.config.mensajePlantilla);
          if (data.config.imagenFondo) setBienvenidaFondo(data.config.imagenFondo);
          if (Array.isArray(data.config.historialSaludos)) setHistorialSaludos(data.config.historialSaludos);
          if (Array.isArray(data.config.historialImagenes)) setHistorialImagenes(data.config.historialImagenes);
        }
      }
    } catch (e) {
      console.error('Error cargando bienvenida:', e);
    }
  };

  const faltaVariableNombre = !bienvenidaPlantilla.includes('{nombre}');
  const mensajeNormalizado = bienvenidaPlantilla.trim().toLowerCase();
  const existeMensajeDuplicado =
    editandoTextoNuevo &&
    Boolean(mensajeNormalizado) &&
    (mensajeNormalizado === DEFAULT_MENSAJE_BIENVENIDA.toLowerCase() ||
      historialSaludos.some((s) => s.mensajePlantilla.trim().toLowerCase() === mensajeNormalizado));

  const urlNormalizada = bienvenidaFondo.trim();
  const existeImagenDuplicada =
    editandoUrlNueva &&
    Boolean(urlNormalizada) &&
    (urlNormalizada === DEFAULT_FONDO_BIENVENIDA ||
      historialImagenes.some((img) => img.url.trim() === urlNormalizada));

  const guardarConfigBienvenida = async () => {
    if (faltaVariableNombre || existeMensajeDuplicado || existeImagenDuplicada) return;
    setGuardandoBienvenida(true);
    try {
      let imagenFinal = bienvenidaFondo;

      if (archivoPortadaPendiente) {
        const formData = new FormData();
        formData.append('file', archivoPortadaPendiente);
        const uploadRes = await fetch('/api/admin/configuracion-bienvenida/upload-imagen', {
          method: 'POST',
          body: formData,
        });
        const uploadData = await uploadRes.json().catch(() => null);
        if (!uploadRes.ok || !uploadData?.url) {
          alert(uploadData?.error || 'No se pudo subir la imagen de portada a Supabase.');
          return;
        }
        imagenFinal = uploadData.url;
        setBienvenidaFondo(uploadData.url);
        if (Array.isArray(uploadData.historialImagenes)) {
          setHistorialImagenes(uploadData.historialImagenes);
        }
        if (previewLocalUrl) {
          URL.revokeObjectURL(previewLocalUrl);
          setPreviewLocalUrl(null);
        }
        setArchivoPortadaPendiente(null);
      }

      const res = await fetch('/api/admin/configuracion-bienvenida', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mensajePlantilla: bienvenidaPlantilla,
          imagenFondo: imagenFinal,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.config?.historialSaludos)) setHistorialSaludos(data.config.historialSaludos);
        if (Array.isArray(data.config?.historialImagenes)) setHistorialImagenes(data.config.historialImagenes);
        setMensajeExito('¡Mensaje de bienvenida y portada del estudiante actualizados con éxito!');
        setEditandoTextoNuevo(false);
        setEditandoUrlNueva(false);
        setTimeout(() => setMensajeExito(null), 4000);
      } else {
        const errData = await res.json().catch(() => null);
        alert(errData?.error || 'No se pudo guardar la configuración de bienvenida.');
      }
    } catch (e) {
      console.error(e);
      alert('Error al guardar configuración de bienvenida.');
    } finally {
      setGuardandoBienvenida(false);
    }
  };

  const handleSubirImagenPortada = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (previewLocalUrl) URL.revokeObjectURL(previewLocalUrl);
    const localUrl = URL.createObjectURL(file);
    setArchivoPortadaPendiente(file);
    setPreviewLocalUrl(localUrl);
    setMensajeExito('Imagen cargada en vista previa. Haz clic en "Guardar portada" para subirla y aplicarla.');
    setTimeout(() => setMensajeExito(null), 4000);
    e.target.value = '';
  };

  const handleEliminarHistorialBienvenida = async (tipo: 'saludo' | 'imagen', id: string) => {
    try {
      const res = await fetch(
        `/api/admin/configuracion-bienvenida?tipo=${tipo}&id=${encodeURIComponent(id)}`,
        { method: 'DELETE' }
      );
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.config?.historialSaludos)) setHistorialSaludos(data.config.historialSaludos);
        if (Array.isArray(data.config?.historialImagenes)) setHistorialImagenes(data.config.historialImagenes);
      }
    } catch {
      // silencioso
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white flex transition-colors duration-200">
      <AdminSidebar />

      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 h-20 px-8 flex items-center justify-between sticky top-0 z-30 shadow-xs">
          <div>
            <h1 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Sparkles className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
              Personalización
            </h1>
          </div>
        </header>

        <main className="p-8 space-y-6 flex-1 max-w-7xl w-full mx-auto">
          {mensajeExito && (
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-2xl flex items-center gap-3 text-sm font-bold animate-fadeIn">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              <span>{mensajeExito}</span>
            </div>
          )}

          {/* Pestañas */}
          <div className="flex border-b border-slate-200 dark:border-slate-800 gap-4 overflow-x-auto no-scrollbar">
            <button
              onClick={() => setActiveTab('login')}
              className={`pb-3 px-6 font-bold text-sm transition border-b-2 cursor-pointer flex items-center gap-2 shrink-0 ${
                activeTab === 'login'
                  ? 'border-indigo-600 text-indigo-600'
                  : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              <Sparkles className="w-4 h-4" /> Personalización de inicio de sesión
            </button>
            <button
              onClick={() => setActiveTab('portada')}
              className={`pb-3 px-6 font-bold text-sm transition border-b-2 cursor-pointer flex items-center gap-2 shrink-0 ${
                activeTab === 'portada'
                  ? 'border-indigo-600 text-indigo-600'
                  : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              <BookOpen className="w-4 h-4" /> Portada del estudiante
            </button>
          </div>

          {activeTab === 'login' ? (
            <div className="space-y-6">
              <LoginPersonalizacionTab />
            </div>
          ) : (
            <div className="space-y-6">
              {/* 1. Vista previa en vivo */}
              <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <Eye className="w-4 h-4 text-indigo-500" /> Vista previa en vivo (así lo verá el estudiante)
                  </span>
                  <button
                    onClick={guardarConfigBienvenida}
                    disabled={guardandoBienvenida || faltaVariableNombre || existeMensajeDuplicado || existeImagenDuplicada}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-2.5 rounded-xl font-bold text-xs shadow-md transition inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Save className="w-4 h-4" /> {guardandoBienvenida ? 'Guardando...' : 'Guardar portada'}
                  </button>
                </div>

                <div className="relative isolate overflow-hidden rounded-2xl px-6 py-12 sm:px-10 lg:px-14 lg:py-16 border border-slate-800 bg-slate-950 shadow-lg">
                  <div
                    className="absolute inset-0 -z-20 bg-cover bg-center bg-no-repeat"
                    style={{
                      backgroundImage: `url('${
                        previewLocalUrl ||
                        bienvenidaFondo ||
                        DEFAULT_FONDO_BIENVENIDA
                      }')`,
                    }}
                  />
                  <div className="absolute inset-0 -z-10 bg-gradient-to-b from-slate-950/85 via-slate-950/50 to-slate-950/90" />
                  <div className="max-w-2xl">
                    <h2 className="text-3xl sm:text-4xl lg:text-[42px] font-extrabold leading-tight tracking-tight text-white drop-shadow-md [text-wrap:balance]">
                      {(() => {
                        const texto = bienvenidaPlantilla || DEFAULT_MENSAJE_BIENVENIDA;
                        const partes = texto.split('{nombre}');
                        if (partes.length === 1) return texto;
                        return partes.map((parte, idx) => (
                          <span key={idx}>
                            {parte}
                            {idx < partes.length - 1 && (
                              <span className="text-blue-400 font-black">Manuel</span>
                            )}
                          </span>
                        ));
                      })()}
                    </h2>
                  </div>
                </div>
              </div>

              {/* 2. Galería de imágenes de portada guardadas (horizontal) */}
              {(() => {
                const imagenesMostrar = [
                  {
                    id: 'default-imagen-portada',
                    url: DEFAULT_FONDO_BIENVENIDA,
                    nombre: 'Portada predeterminada',
                    fecha: '',
                    esDefault: true,
                  },
                  ...historialImagenes
                    .filter((img) => img.url !== DEFAULT_FONDO_BIENVENIDA)
                    .map((img) => ({ ...img, esDefault: false })),
                ];
                return (
                  <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-3">
                    <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5 uppercase tracking-wider">
                      <ImageIcon className="w-4 h-4 text-indigo-500" /> Imágenes de portada guardadas (
                      {imagenesMostrar.length})
                    </h3>
                    <div className="flex gap-3 overflow-x-auto pb-2">
                      {imagenesMostrar.map((img) => (
                        <div
                          key={img.id}
                          className={`group relative rounded-xl overflow-hidden border transition shrink-0 w-40 h-24 ${
                            bienvenidaFondo === img.url && !previewLocalUrl
                              ? 'border-indigo-500 ring-2 ring-indigo-500/30'
                              : 'border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              if (previewLocalUrl) {
                                URL.revokeObjectURL(previewLocalUrl);
                                setPreviewLocalUrl(null);
                              }
                              setArchivoPortadaPendiente(null);
                              setEditandoUrlNueva(false);
                              setBienvenidaFondo(img.url);
                            }}
                            className="w-full h-full block cursor-pointer"
                            title={`Usar ${img.nombre}`}
                          >
                            <img src={img.url} alt={img.nombre} className="w-full h-full object-cover" />
                          </button>
                          {img.esDefault ? (
                            <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-slate-900/75 text-[9px] font-bold text-white pointer-events-none">
                              Por defecto
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleEliminarHistorialBienvenida('imagen', img.id)}
                              className="absolute top-1.5 right-1.5 p-1 rounded-md bg-slate-900/75 text-white opacity-0 group-hover:opacity-100 hover:bg-rose-600 transition cursor-pointer"
                              title="Eliminar imagen"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {/* 3. Saludos anteriores (horizontal) */}
              {(() => {
                const saludosMostrar = [
                  {
                    id: 'default-saludo-portada',
                    mensajePlantilla: DEFAULT_MENSAJE_BIENVENIDA,
                    imagenFondo: DEFAULT_FONDO_BIENVENIDA,
                    fecha: '',
                    esDefault: true,
                  },
                  ...historialSaludos
                    .filter((item) => item.mensajePlantilla !== DEFAULT_MENSAJE_BIENVENIDA)
                    .map((item) => ({ ...item, esDefault: false })),
                ];
                return (
                  <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-3">
                    <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5 uppercase tracking-wider">
                      <History className="w-4 h-4 text-indigo-500" /> Saludos anteriores (
                      {saludosMostrar.length})
                    </h3>
                    <div className="flex gap-3 overflow-x-auto pb-2">
                      {saludosMostrar.map((item) => (
                        <div
                          key={item.id}
                          className={`flex items-center justify-between gap-2 p-3.5 rounded-xl border transition shrink-0 w-72 ${
                            bienvenidaPlantilla === item.mensajePlantilla
                              ? 'border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/30 ring-1 ring-indigo-500/20'
                              : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 hover:border-indigo-300'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setEditandoTextoNuevo(false);
                              setBienvenidaPlantilla(item.mensajePlantilla);
                            }}
                            className="text-left min-w-0 flex-1 cursor-pointer"
                            title="Usar este saludo"
                          >
                            <p className="text-xs font-bold text-slate-900 dark:text-white line-clamp-2">
                              {item.mensajePlantilla}
                            </p>
                            <p className="text-[11px] text-slate-500 mt-1">
                              {item.esDefault
                                ? 'Por defecto'
                                : new Date(item.fecha).toLocaleDateString('es-PE', {
                                    day: '2-digit',
                                    month: 'short',
                                    year: 'numeric',
                                  })}
                            </p>
                          </button>
                          {!item.esDefault && (
                            <button
                              type="button"
                              onClick={() => handleEliminarHistorialBienvenida('saludo', item.id)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 transition cursor-pointer shrink-0"
                              title="Eliminar del historial"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {/* 4. Sección para agregar nuevo mensaje o nueva imagen de portada */}
              <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-4">
                <div>
                  <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5 uppercase tracking-wider">
                    <Sparkles className="w-4 h-4 text-indigo-500" /> Agregar nuevo mensaje o imagen de portada
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Usa la variable{' '}
                    <code className="text-indigo-600 dark:text-indigo-400 font-bold bg-indigo-50 dark:bg-indigo-950/60 px-1 py-0.5 rounded">
                      {'{nombre}'}
                    </code>{' '}
                    para insertar el primer nombre del estudiante.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Mensaje de bienvenida (Hero)
                    </label>
                    <input
                      type="text"
                      value={bienvenidaPlantilla}
                      onChange={(e) => {
                        setEditandoTextoNuevo(true);
                        setBienvenidaPlantilla(e.target.value);
                      }}
                      placeholder="¡Hola, {nombre}, bienvenid@ a tu ruta de aprendizaje!"
                      className={`w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 ${
                        faltaVariableNombre || existeMensajeDuplicado
                          ? 'border-rose-500 focus:ring-rose-500'
                          : 'border-slate-200 dark:border-slate-800 focus:ring-indigo-600'
                      }`}
                    />
                    {faltaVariableNombre && (
                      <p className="text-[11px] font-semibold text-rose-600 mt-1">
                        El mensaje debe incluir la variable {'{nombre}'} para poder guardar.
                      </p>
                    )}
                    {!faltaVariableNombre && existeMensajeDuplicado && (
                      <p className="text-[11px] font-semibold text-rose-600 mt-1">
                        Este mensaje ya existe en tu historial de saludos guardados.
                      </p>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                        Imagen de fondo de portada (URL o archivo)
                      </label>
                      <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[11px] font-bold cursor-pointer transition">
                        <Upload className="w-3 h-3" />
                        <span>{archivoPortadaPendiente ? 'Cambiar imagen' : 'Elegir imagen'}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleSubirImagenPortada}
                          disabled={guardandoBienvenida}
                          className="hidden"
                        />
                      </label>
                    </div>
                    <input
                      type="text"
                      value={bienvenidaFondo}
                      onChange={(e) => {
                        if (previewLocalUrl) {
                          URL.revokeObjectURL(previewLocalUrl);
                          setPreviewLocalUrl(null);
                        }
                        setArchivoPortadaPendiente(null);
                        setEditandoUrlNueva(true);
                        setBienvenidaFondo(e.target.value);
                      }}
                      placeholder="https://..."
                      className={`w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 ${
                        existeImagenDuplicada
                          ? 'border-rose-500 focus:ring-rose-500'
                          : 'border-slate-200 dark:border-slate-800 focus:ring-indigo-600'
                      }`}
                    />
                    {existeImagenDuplicada && (
                      <p className="text-[11px] font-semibold text-rose-600 mt-1">
                        Esta imagen ya está guardada en tu galería de portadas.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

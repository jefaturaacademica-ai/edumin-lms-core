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

export type PersonalizacionTab = 'login' | 'portada';

export default function PersonalizacionClient({
  initialTab = 'login',
}: {
  initialTab?: PersonalizacionTab;
}) {
  const router = useRouter();
  const [activeTab, setActiveTabState] = useState<PersonalizacionTab>(initialTab);
  const [mensajeExito, setMensajeExito] = useState<string | null>(null);

  const [bienvenidaPlantilla, setBienvenidaPlantilla] = useState(
    '¡Hola, {nombre}, bienvenido a tu portal de especialización ejecutiva!'
  );
  const [bienvenidaFondo, setBienvenidaFondo] = useState(
    'https://img.magnific.com/foto-gratis/retrato-ingenieros-horas-trabajo-sitio-trabajo_23-2151589536.jpg?semt=ais_hybrid&w=740&q=80'
  );
  const [guardandoBienvenida, setGuardandoBienvenida] = useState(false);
  const [archivoPortadaPendiente, setArchivoPortadaPendiente] = useState<File | null>(null);
  const [previewLocalUrl, setPreviewLocalUrl] = useState<string | null>(null);
  const [historialSaludos, setHistorialSaludos] = useState<
    Array<{ id: string; mensajePlantilla: string; imagenFondo: string; fecha: string }>
  >([]);
  const [historialImagenes, setHistorialImagenes] = useState<
    Array<{ id: string; url: string; nombre: string; fecha: string }>
  >([]);

  const setActiveTab = (tab: PersonalizacionTab) => {
    setActiveTabState(tab);
    router.replace(`/admin/personalizacion?tab=${tab}`, { scroll: false });
  };

  useEffect(() => {
    cargarConfigBienvenida();
  }, []);

  const cargarConfigBienvenida = async () => {
    try {
      const res = await fetch('/api/admin/configuracion-bienvenida');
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

  const guardarConfigBienvenida = async () => {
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
              <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-indigo-500" /> Mensaje de bienvenida y portada del estudiante
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Personaliza el saludo en el Hero principal del dashboard del alumno. Usa la variable{' '}
                      <code className="text-indigo-600 dark:text-indigo-400 font-bold bg-indigo-50 dark:bg-indigo-950/60 px-1 py-0.5 rounded">
                        {'{nombre}'}
                      </code>{' '}
                      para insertar dinámicamente el primer nombre del alumno.
                    </p>
                  </div>
                  <button
                    onClick={guardarConfigBienvenida}
                    disabled={guardandoBienvenida}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-2 rounded-xl font-bold text-xs shadow-md transition inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-4 h-4" /> {guardandoBienvenida ? 'Guardando...' : 'Guardar portada'}
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Mensaje de bienvenida (Hero)
                    </label>
                    <input
                      type="text"
                      value={bienvenidaPlantilla}
                      onChange={(e) => setBienvenidaPlantilla(e.target.value)}
                      placeholder="¡Hola, {nombre}, bienvenid@ a tu ruta de aprendizaje!"
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-600"
                    />
                    <p className="text-[11px] text-slate-400 mt-1">
                      Ejemplo con nombre: {bienvenidaPlantilla.replace('{nombre}', 'Manuel')}
                    </p>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                        Imagen de fondo de portada (URL o Supabase Storage)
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
                        setBienvenidaFondo(e.target.value);
                      }}
                      placeholder="https://..."
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-600"
                    />
                    <p className="text-[11px] text-slate-400 mt-1">
                      Puedes pegar una URL externa o subir una imagen directamente a Supabase Storage.
                    </p>
                  </div>
                </div>

                {/* Vista previa en vivo del Hero del estudiante */}
                <div className="pt-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <Eye className="w-3.5 h-3.5 text-indigo-500" /> Vista previa en vivo (así lo verá el estudiante)
                    </span>
                    <span className="text-[11px] text-slate-400">Simulación con nombre: Manuel</span>
                  </div>
                  <div className="relative isolate overflow-hidden rounded-2xl px-6 py-10 sm:px-10 border border-slate-800 bg-slate-950 shadow-lg">
                    <div
                      className="absolute inset-0 -z-20 bg-cover bg-center bg-no-repeat"
                      style={{
                        backgroundImage: `url('${
                          previewLocalUrl ||
                          bienvenidaFondo ||
                          'https://img.magnific.com/foto-gratis/retrato-ingenieros-horas-trabajo-sitio-trabajo_23-2151589536.jpg?semt=ais_hybrid&w=740&q=80'
                        }')`,
                      }}
                    />
                    <div className="absolute inset-0 -z-10 bg-gradient-to-b from-slate-950/85 via-slate-950/50 to-slate-950/90" />
                    <div className="max-w-3xl">
                      <h2 className="text-2xl sm:text-3xl font-extrabold leading-tight tracking-tight text-white drop-shadow-md text-balance">
                        {(() => {
                          const texto =
                            bienvenidaPlantilla ||
                            '¡Hola, {nombre}, bienvenido a tu portal de especialización ejecutiva!';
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

                {/* Galería de imágenes guardadas */}
                {historialImagenes.length > 0 && (
                  <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                    <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <ImageIcon className="w-3.5 h-3.5 text-indigo-500" /> Imágenes de portada guardadas (
                      {historialImagenes.length})
                    </h4>
                    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5">
                      {historialImagenes.map((img) => (
                        <div
                          key={img.id}
                          className={`group relative rounded-xl overflow-hidden border transition ${
                            bienvenidaFondo === img.url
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
                              setBienvenidaFondo(img.url);
                            }}
                            className="w-full h-20 block cursor-pointer"
                            title={`Usar ${img.nombre}`}
                          >
                            <img src={img.url} alt={img.nombre} className="w-full h-full object-cover" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEliminarHistorialBienvenida('imagen', img.id)}
                            className="absolute top-1 right-1 p-1 rounded-md bg-slate-900/75 text-white opacity-0 group-hover:opacity-100 hover:bg-rose-600 transition cursor-pointer"
                            title="Eliminar imagen"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Historial de saludos / portadas pasadas */}
                {historialSaludos.length > 0 && (
                  <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                    <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <History className="w-3.5 h-3.5 text-indigo-500" /> Saludos y portadas anteriores (
                      {historialSaludos.length})
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {historialSaludos.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 hover:border-indigo-300 transition"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setBienvenidaPlantilla(item.mensajePlantilla);
                              setBienvenidaFondo(item.imagenFondo);
                            }}
                            className="text-left min-w-0 flex-1 cursor-pointer"
                            title="Cargar este saludo y fondo"
                          >
                            <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {item.mensajePlantilla}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {new Date(item.fecha).toLocaleDateString('es-PE', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                              })}
                            </p>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEliminarHistorialBienvenida('saludo', item.id)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 transition cursor-pointer shrink-0"
                            title="Eliminar del historial"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

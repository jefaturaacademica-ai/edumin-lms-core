import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { 
  obtenerConfiguracionBienvenida, 
  guardarConfiguracionBienvenida,
  listarImagenesPortadaStorage,
  eliminarImagenPortadaStorage,
  type BienvenidaConfig 
} from '@/lib/services/bienvenidaService';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

function combinarHistorialImagenes(
  guardadas: BienvenidaConfig['historialImagenes'] = [],
  storage: BienvenidaConfig['historialImagenes'] = []
) {
  const porUrl = new Map<string, NonNullable<BienvenidaConfig['historialImagenes']>[number]>();
  for (const item of [...storage, ...guardadas]) {
    if (item?.url && !porUrl.has(item.url)) {
      porUrl.set(item.url, item);
    }
  }
  return Array.from(porUrl.values());
}

export async function GET() {
  try {
    const [config, storageImgs] = await Promise.all([
      obtenerConfiguracionBienvenida(),
      listarImagenesPortadaStorage(),
    ]);
    return NextResponse.json({
      success: true,
      config: {
        ...config,
        historialImagenes: combinarHistorialImagenes(config.historialImagenes, storageImgs),
      },
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    const body = await req.json();
    const { mensajePlantilla, imagenFondo, soloAgregarSaludo, soloAgregarImagen } = body;

    const actual = await obtenerConfiguracionBienvenida();

    if (typeof soloAgregarSaludo === 'string') {
      const nuevoSaludo = soloAgregarSaludo.trim();
      if (!nuevoSaludo.includes('{nombre}')) {
        return NextResponse.json(
          { error: 'El mensaje de bienvenida debe incluir la variable {nombre}.' },
          { status: 400 }
        );
      }
      const lista = Array.isArray(actual.historialSaludos) ? [...actual.historialSaludos] : [];
      if (
        nuevoSaludo.toLowerCase() === '¡hola, {nombre}, bienvenid@ a tu ruta de aprendizaje!' ||
        lista.some((s) => s.mensajePlantilla.trim().toLowerCase() === nuevoSaludo.toLowerCase())
      ) {
        return NextResponse.json(
          { error: 'Este saludo ya existe en tu historial.' },
          { status: 409 }
        );
      }
      lista.unshift({
        id: `saludo_${Date.now()}`,
        mensajePlantilla: nuevoSaludo,
        imagenFondo: actual.imagenFondo,
        fecha: new Date().toISOString(),
      });
      const cfgActualizada: BienvenidaConfig = {
        ...actual,
        historialSaludos: lista.slice(0, 20),
      };
      const ok = await guardarConfiguracionBienvenida(cfgActualizada);
      if (!ok) {
        return NextResponse.json({ success: false, error: 'No se pudo guardar el saludo.' }, { status: 500 });
      }
      return NextResponse.json({ success: true, config: cfgActualizada });
    }

    if (typeof soloAgregarImagen === 'string') {
      const nuevaUrl = soloAgregarImagen.trim();
      if (!nuevaUrl) {
        return NextResponse.json({ error: 'Ingresa una URL de imagen válida.' }, { status: 400 });
      }
      const listaImg = Array.isArray(actual.historialImagenes) ? [...actual.historialImagenes] : [];
      if (listaImg.some((i) => i.url.trim() === nuevaUrl)) {
        return NextResponse.json(
          { error: 'Esta imagen ya está guardada en tu galería.' },
          { status: 409 }
        );
      }
      listaImg.unshift({
        id: `img_${Date.now()}`,
        url: nuevaUrl,
        nombre: 'Imagen de portada',
        fecha: new Date().toISOString(),
      });
      const cfgActualizada: BienvenidaConfig = {
        ...actual,
        historialImagenes: listaImg.slice(0, 20),
      };
      const ok = await guardarConfiguracionBienvenida(cfgActualizada);
      if (!ok) {
        return NextResponse.json({ success: false, error: 'No se pudo guardar la imagen.' }, { status: 500 });
      }
      return NextResponse.json({ success: true, config: cfgActualizada });
    }
    const mensajeFinal = typeof mensajePlantilla === 'string' && mensajePlantilla.trim()
      ? mensajePlantilla.trim()
      : actual.mensajePlantilla || '¡Hola, {nombre}, bienvenid@ a tu ruta de aprendizaje!';

    if (!mensajeFinal.includes('{nombre}')) {
      return NextResponse.json(
        { error: 'El mensaje de bienvenida debe incluir la variable {nombre}.' },
        { status: 400 }
      );
    }

    const imagenFinal = typeof imagenFondo === 'string' && imagenFondo.trim()
      ? imagenFondo.trim()
      : actual.imagenFondo || 'https://img.magnific.com/foto-gratis/retrato-ingenieros-horas-trabajo-sitio-trabajo_23-2151589536.jpg?semt=ais_hybrid&w=740&q=80';
    let historialSaludos = Array.isArray(actual.historialSaludos) ? [...actual.historialSaludos] : [];
    let historialImagenes = Array.isArray(actual.historialImagenes) ? [...actual.historialImagenes] : [];

    // Guardar saludo en historial evitando duplicados por texto del mensaje
    const saludoExiste = historialSaludos.find(
      (s) => s.mensajePlantilla.trim().toLowerCase() === mensajeFinal.toLowerCase()
    );
    if (saludoExiste) {
      saludoExiste.imagenFondo = imagenFinal;
      saludoExiste.fecha = new Date().toISOString();
    } else {
      historialSaludos.unshift({
        id: `saludo_${Date.now()}`,
        mensajePlantilla: mensajeFinal,
        imagenFondo: imagenFinal,
        fecha: new Date().toISOString(),
      });
      historialSaludos = historialSaludos.slice(0, 20);
    }

    // Si es una URL nueva de imagen, guardarla también en historial de imágenes
    if (imagenFinal && !historialImagenes.some((img) => img.url === imagenFinal)) {
      historialImagenes.unshift({
        id: `img_${Date.now()}`,
        url: imagenFinal,
        nombre: 'Imagen de portada',
        fecha: new Date().toISOString(),
      });
      historialImagenes = historialImagenes.slice(0, 20);
    }

    const nuevaConfig: BienvenidaConfig = {
      mensajePlantilla: mensajeFinal,
      imagenFondo: imagenFinal,
      historialSaludos,
      historialImagenes,
    };

    const guardado = await guardarConfiguracionBienvenida(nuevaConfig);
    if (!guardado) {
      return NextResponse.json({ success: false, error: 'No se pudo guardar la configuración de bienvenida en Supabase Storage.' }, { status: 500 });
    }
    revalidatePath('/dashboard');

    return NextResponse.json({ success: true, config: nuevaConfig });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const tipo = searchParams.get('tipo'); // 'saludo' | 'imagen'
    const id = searchParams.get('id');
    if (!tipo || !id) {
      return NextResponse.json({ error: 'Faltan parámetros' }, { status: 400 });
    }

    const actual = await obtenerConfiguracionBienvenida();
    const imagenAEliminar = tipo === 'imagen'
      ? (actual.historialImagenes || []).find((i) => i.id === id) ||
        (await listarImagenesPortadaStorage()).find((i) => i.id === id)
      : null;

    if (tipo === 'imagen' && imagenAEliminar?.url) {
      await eliminarImagenPortadaStorage(imagenAEliminar.url);
    }

    const nuevaConfig: BienvenidaConfig = {
      ...actual,
      historialSaludos: tipo === 'saludo'
        ? (actual.historialSaludos || []).filter((s) => s.id !== id)
        : actual.historialSaludos,
      historialImagenes: tipo === 'imagen'
        ? (actual.historialImagenes || []).filter((i) => i.id !== id && i.url !== imagenAEliminar?.url)
        : actual.historialImagenes,
    };

    await guardarConfiguracionBienvenida(nuevaConfig);
    const storageImgs = await listarImagenesPortadaStorage();
    return NextResponse.json({
      success: true,
      config: {
        ...nuevaConfig,
        historialImagenes: combinarHistorialImagenes(nuevaConfig.historialImagenes, storageImgs),
      },
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

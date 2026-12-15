import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { 
  obtenerConfiguracionBienvenida, 
  guardarConfiguracionBienvenida,
  type BienvenidaConfig 
} from '@/lib/services/bienvenidaService';
import { createClient } from '@/lib/supabase/server';

export async function GET() {
  try {
    const config = await obtenerConfiguracionBienvenida();
    return NextResponse.json({ success: true, config });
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
    const { mensajePlantilla, imagenFondo } = body;

    const mensajeFinal = (mensajePlantilla || '').trim() || '¡Hola, {nombre}, bienvenido a tu portal de especialización ejecutiva!';
    const imagenFinal = (imagenFondo || '').trim() || 'https://img.magnific.com/foto-gratis/retrato-ingenieros-horas-trabajo-sitio-trabajo_23-2151589536.jpg?semt=ais_hybrid&w=740&q=80';

    const actual = await obtenerConfiguracionBienvenida();
    let historialSaludos = Array.isArray(actual.historialSaludos) ? [...actual.historialSaludos] : [];
    let historialImagenes = Array.isArray(actual.historialImagenes) ? [...actual.historialImagenes] : [];

    // Guardar saludo en historial evitando duplicados exactos
    const saludoExiste = historialSaludos.find(
      (s) => s.mensajePlantilla === mensajeFinal && s.imagenFondo === imagenFinal
    );
    if (saludoExiste) {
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
    const nuevaConfig: BienvenidaConfig = {
      ...actual,
      historialSaludos: tipo === 'saludo'
        ? (actual.historialSaludos || []).filter((s) => s.id !== id)
        : actual.historialSaludos,
      historialImagenes: tipo === 'imagen'
        ? (actual.historialImagenes || []).filter((i) => i.id !== id)
        : actual.historialImagenes,
    };

    await guardarConfiguracionBienvenida(nuevaConfig);
    return NextResponse.json({ success: true, config: nuevaConfig });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

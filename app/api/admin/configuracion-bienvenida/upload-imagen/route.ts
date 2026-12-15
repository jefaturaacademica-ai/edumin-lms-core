import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  obtenerConfiguracionBienvenida,
  guardarConfiguracionBienvenida,
} from '@/lib/services/bienvenidaService';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    const admin = createAdminClient();
    const bucketName = 'portadas';

    const { data: buckets } = await admin.storage.listBuckets();
    if (!buckets?.some((b) => b.name === bucketName)) {
      await admin.storage.createBucket(bucketName, {
        public: true,
        fileSizeLimit: 8388608, // 8MB
        allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
      });
    }

    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    if (!file) {
      return NextResponse.json({ error: 'No se envió ninguna imagen.' }, { status: 400 });
    }

    if (file.size > 8 * 1024 * 1024) {
      return NextResponse.json({ error: 'La imagen excede el límite máximo de 8MB.' }, { status: 400 });
    }

    const { data: existentes } = await admin.storage.from(bucketName).list('hero', { limit: 100 });
    if (Array.isArray(existentes) && existentes.some((f) => Number(f?.metadata?.size) === file.size)) {
      return NextResponse.json(
        { error: 'Esta imagen ya está guardada en tu galería de portadas (archivo duplicado).' },
        { status: 409 }
      );
    }

    let fileExt = 'jpg';
    let mimeType = 'image/jpeg';
    if (file.type.includes('png')) {
      fileExt = 'png';
      mimeType = 'image/png';
    } else if (file.type.includes('webp')) {
      fileExt = 'webp';
      mimeType = 'image/webp';
    } else if (file.type.includes('jpeg') || file.type.includes('jpg')) {
      fileExt = 'jpg';
      mimeType = 'image/jpeg';
    } else {
      return NextResponse.json({ error: 'Formato no permitido. Usa PNG, JPG o WEBP.' }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const fileName = `hero/portada_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${fileExt}`;

    const { error: uploadError } = await admin.storage
      .from(bucketName)
      .upload(fileName, buffer, {
        contentType: mimeType,
        upsert: false,
      });

    if (uploadError) {
      return NextResponse.json({ error: `Error al subir imagen: ${uploadError.message}` }, { status: 500 });
    }

    const { data: urlData } = admin.storage.from(bucketName).getPublicUrl(fileName);
    const publicUrl = urlData.publicUrl;

    // Registrar en historialImagenes
    const actual = await obtenerConfiguracionBienvenida();
    const historialImagenes = Array.isArray(actual.historialImagenes) ? [...actual.historialImagenes] : [];
    historialImagenes.unshift({
      id: `img_${Date.now()}`,
      url: publicUrl,
      nombre: file.name || 'Portada subida',
      fecha: new Date().toISOString(),
    });

    const nuevaConfig = {
      ...actual,
      historialImagenes: historialImagenes.slice(0, 20),
    };
    await guardarConfiguracionBienvenida(nuevaConfig);

    return NextResponse.json({
      success: true,
      url: publicUrl,
      historialImagenes: nuevaConfig.historialImagenes,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Error interno al subir imagen' }, { status: 500 });
  }
}

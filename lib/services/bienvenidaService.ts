import fs from 'fs';
import path from 'path';
import { unstable_noStore as noStore } from 'next/cache';
import { createAdminClient } from '@/lib/supabase/admin';

export interface BienvenidaSaludoHistorial {
  id: string;
  mensajePlantilla: string;
  imagenFondo: string;
  fecha: string;
}

export interface BienvenidaImagenHistorial {
  id: string;
  url: string;
  nombre: string;
  fecha: string;
}

export interface BienvenidaConfig {
  mensajePlantilla: string; // Ej: "¡Hola, {nombre}, bienvenido a tu portal de especialización ejecutiva!"
  imagenFondo: string;
  historialSaludos?: BienvenidaSaludoHistorial[];
  historialImagenes?: BienvenidaImagenHistorial[];
}

const FILE_PATH = path.join(process.cwd(), 'lib', 'data', 'bienvenidaConfig.json');

export const BIENVENIDA_DEFAULT: BienvenidaConfig = {
  mensajePlantilla: '¡Hola, {nombre}, bienvenid@ a tu ruta de aprendizaje!',
  imagenFondo: 'https://img.magnific.com/foto-gratis/retrato-ingenieros-horas-trabajo-sitio-trabajo_23-2151589536.jpg?semt=ais_hybrid&w=740&q=80'
};

export async function obtenerConfiguracionBienvenida(): Promise<BienvenidaConfig> {
  noStore();
  try {
    const admin = createAdminClient();
    const { data: signed } = await admin.storage
      .from('configuraciones')
      .createSignedUrl('bienvenida-config.json', 60);

    if (signed?.signedUrl) {
      const res = await fetch(`${signed.signedUrl}&cb=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) {
        const parsed = await res.json();
        if (parsed && typeof parsed === 'object') {
          return { ...BIENVENIDA_DEFAULT, ...parsed };
        }
      }
    }

    const { data, error } = await admin.storage
      .from('configuraciones')
      .download('bienvenida-config.json');

    if (!error && data) {
      const text = await data.text();
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === 'object') {
        return { ...BIENVENIDA_DEFAULT, ...parsed };
      }
    }
  } catch {
    // Fallback local si no existe aún en Storage
  }

  try {
    if (fs.existsSync(FILE_PATH)) {
      const raw = fs.readFileSync(FILE_PATH, 'utf-8');
      return { ...BIENVENIDA_DEFAULT, ...JSON.parse(raw) };
    }
  } catch (err) {
    console.error('Error leyendo bienvenidaConfig.json:', err);
  }

  return { ...BIENVENIDA_DEFAULT };
}

export async function guardarConfiguracionBienvenida(config: BienvenidaConfig): Promise<boolean> {
  try {
    const dir = path.dirname(FILE_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(FILE_PATH, JSON.stringify(config, null, 2), 'utf-8');
  } catch {
    // En Vercel el sistema de archivos es de solo lectura
  }

  const admin = createAdminClient();
  const payload = Buffer.from(JSON.stringify(config, null, 2), 'utf-8');
  let { error } = await admin.storage
    .from('configuraciones')
    .upload('bienvenida-config.json', payload, {
      contentType: 'application/json',
      upsert: true,
      cacheControl: '0',
    });

  if (error && /bucket not found/i.test(error.message || '')) {
    await admin.storage.createBucket('configuraciones', { public: false });
    const retry = await admin.storage
      .from('configuraciones')
      .upload('bienvenida-config.json', payload, {
        contentType: 'application/json',
        upsert: true,
        cacheControl: '0',
      });
    error = retry.error;
  }

  if (error) {
    console.error('Error guardando bienvenida-config.json en Storage:', error);
    return false;
  }
  return true;
}

export async function listarImagenesPortadaStorage(): Promise<BienvenidaImagenHistorial[]> {
  try {
    const admin = createAdminClient();
    const { data, error } = await admin.storage.from('portadas').list('hero', {
      limit: 100,
      sortBy: { column: 'created_at', order: 'desc' },
    });
    if (error || !Array.isArray(data)) return [];
    return data
      .filter((f) => f && f.name && /\.(png|jpe?g|webp)$/i.test(f.name))
      .map((f) => {
        const storagePath = `hero/${f.name}`;
        const { data: pub } = admin.storage.from('portadas').getPublicUrl(storagePath);
        return {
          id: `storage_${f.name}`,
          url: pub.publicUrl,
          nombre: f.name,
          fecha: f.created_at || new Date().toISOString(),
        };
      });
  } catch {
    return [];
  }
}

export async function eliminarImagenPortadaStorage(urlOrName: string): Promise<void> {
  try {
    const match = String(urlOrName || '').match(/\/portadas\/(hero\/[^?#]+)|^(hero\/[^?#]+)$/);
    const storagePath = match?.[1] || match?.[2];
    if (!storagePath) return;
    const admin = createAdminClient();
    await admin.storage.from('portadas').remove([decodeURIComponent(storagePath)]);
  } catch {
    // silencioso
  }
}
